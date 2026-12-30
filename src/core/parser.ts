import * as yaml from 'js-yaml';
import { parse as parseJsonc, ParseError, printParseErrorCode } from 'jsonc-parser';

export type SupportedFormat = 'auto' | 'json' | 'jsonc' | 'yaml' | 'jsonl';

export interface ParseResult {
  ok: true;
  format: Exclude<SupportedFormat, 'auto'>;
  data: unknown;
  lineCount: number;
}

export interface ParseFailure {
  ok: false;
  format: SupportedFormat;
  error: string;
}

export type ParseOutcome = ParseResult | ParseFailure;

function offsetToLineCol(text: string, offset: number): { line: number; col: number } {
  const safeOffset = Math.max(0, Math.min(offset, text.length));
  const prefix = text.slice(0, safeOffset);
  const lines = prefix.split('\n');
  return { line: lines.length, col: lines[lines.length - 1].length + 1 };
}

export function inferFormatFromFilename(filename?: string): SupportedFormat {
  if (!filename) {
    return 'auto';
  }
  const lower = filename.toLowerCase();
  if (lower.endsWith('.jsonl') || lower.endsWith('.ndjson')) {
    return 'jsonl';
  }
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) {
    return 'yaml';
  }
  if (lower.endsWith('.jsonc')) {
    return 'jsonc';
  }
  if (lower.endsWith('.json')) {
    return 'jsonc'; // allow comments/trailing commas seamlessly for tsconfig/settings.json
  }
  return 'auto';
}

function tryParseJsonStrict(text: string): unknown | undefined {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function tryParseJsonc(text: string): { ok: true; data: unknown } | { ok: false; error: string } {
  const errors: ParseError[] = [];
  const data = parseJsonc(text, errors, { allowTrailingComma: true, disallowComments: false });
  if (errors.length > 0) {
    const first = errors[0];
    const loc = offsetToLineCol(text, first.offset);
    return {
      ok: false,
      error: `JSON/JSONC parse error at line ${loc.line}, col ${loc.col}: ${printParseErrorCode(first.error)}`,
    };
  }
  return { ok: true, data };
}

function tryParseJsonl(text: string): { ok: true; data: unknown[] } | { ok: false; error: string } {
  const rawLines = text.split(/\r?\n/);
  const items: unknown[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (!line) {
      continue;
    }
    try {
      items.push(JSON.parse(line));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `JSONL parse error at line ${i + 1}: ${msg}` };
    }
  }
  return { ok: true, data: items };
}

function tryParseYaml(text: string): { ok: true; data: unknown } | { ok: false; error: string } {
  try {
    const docs: unknown[] = [];
    yaml.loadAll(
      text,
      (doc) => {
        docs.push(doc);
      },
      { schema: yaml.JSON_SCHEMA }
    );
    if (docs.length === 0) {
      return { ok: true, data: null };
    }
    if (docs.length === 1) {
      return { ok: true, data: docs[0] ?? null };
    }
    return { ok: true, data: docs };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `YAML parse error: ${msg}` };
  }
}

export function parseStructuredText(
  rawText: string,
  hint: SupportedFormat = 'auto',
  filename?: string
): ParseOutcome {
  const text = rawText.replace(/^\uFEFF/, ''); // strip UTF-8 BOM
  const lineCount = text.length === 0 ? 0 : text.split(/\r?\n/).length;
  const trimmed = text.trim();

  if (trimmed.length === 0) {
    const fmt = hint === 'auto' ? inferFormatFromFilename(filename) : hint;
    return {
      ok: true,
      format: fmt === 'auto' ? 'json' : fmt,
      data: fmt === 'jsonl' ? [] : null,
      lineCount,
    };
  }

  const resolvedHint = hint === 'auto' ? inferFormatFromFilename(filename) : hint;

  if (resolvedHint === 'jsonl') {
    const res = tryParseJsonl(trimmed);
    return res.ok
      ? { ok: true, format: 'jsonl', data: res.data, lineCount }
      : { ok: false, format: 'jsonl', error: res.error };
  }

  if (resolvedHint === 'yaml') {
    const res = tryParseYaml(trimmed);
    return res.ok
      ? { ok: true, format: 'yaml', data: res.data, lineCount }
      : { ok: false, format: 'yaml', error: res.error };
  }

  if (resolvedHint === 'json') {
    const strict = tryParseJsonStrict(trimmed);
    if (strict !== undefined) {
      return { ok: true, format: 'json', data: strict, lineCount };
    }
    const jc = tryParseJsonc(trimmed);
    return jc.ok
      ? { ok: true, format: 'jsonc', data: jc.data, lineCount }
      : { ok: false, format: 'json', error: jc.error };
  }

  if (resolvedHint === 'jsonc') {
    const strict = tryParseJsonStrict(trimmed);
    if (strict !== undefined) {
      return { ok: true, format: 'json', data: strict, lineCount };
    }
    const jc = tryParseJsonc(trimmed);
    return jc.ok
      ? { ok: true, format: 'jsonc', data: jc.data, lineCount }
      : { ok: false, format: 'jsonc', error: jc.error };
  }

  // Auto-detection order:
  // 1) Strict JSON
  const strict = tryParseJsonStrict(trimmed);
  if (strict !== undefined) {
    return { ok: true, format: 'json', data: strict, lineCount };
  }

  // 2) JSONL (multiple non-empty lines where each line starts with '{' or '[')
  const nonEmptyLines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (
    nonEmptyLines.length >= 2 &&
    nonEmptyLines.every((l) => (l.startsWith('{') && l.endsWith('}')) || (l.startsWith('[') && l.endsWith(']')))
  ) {
    const jl = tryParseJsonl(trimmed);
    if (jl.ok) {
      return { ok: true, format: 'jsonl', data: jl.data, lineCount };
    }
  }

  // 3) JSONC (comments / trailing commas)
  if (trimmed.startsWith('{') || trimmed.startsWith('[') || trimmed.startsWith('//') || trimmed.startsWith('/*')) {
    const jc = tryParseJsonc(trimmed);
    if (jc.ok) {
      return { ok: true, format: 'jsonc', data: jc.data, lineCount };
    }
  }

  // 4) YAML fallback
  const yml = tryParseYaml(trimmed);
  if (yml.ok) {
    return { ok: true, format: 'yaml', data: yml.data, lineCount };
  }

  const jcErr = tryParseJsonc(trimmed);
  return {
    ok: false,
    format: 'auto',
    error: !jcErr.ok ? jcErr.error : yml.error,
  };
}
