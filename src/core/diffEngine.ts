export type DiffKind = 'added' | 'removed' | 'modified' | 'type_changed';

export type ValueType = 'null' | 'boolean' | 'number' | 'string' | 'array' | 'object' | 'undefined';

export interface DiffEntry {
  /** Human-readable canonical path, e.g. users[id="u2"].role */
  path: string;
  /** Valid JSONPath expression, e.g. $.users[1].role or $["a.b"] */
  jsonPath: string;
  kind: DiffKind;
  leftValue: unknown;
  rightValue: unknown;
  leftType: ValueType;
  rightType: ValueType;
  /** Present if parent array aligned elements semantically by a key field */
  matchedBy?: string;
}

export interface DiffOptions {
  /** Ignore common volatile fields like timestamp, request_id, uuid, etc. */
  ignoreVolatile?: boolean;
  /** Volatile field names used when ignoreVolatile is true */
  volatileFieldNames?: string[];
  /** Custom ignore path globs or exact field names, e.g. "**.meta.*", "headers.date" */
  ignorePatterns?: string[];
  /** Enable smart object array alignment by unique key field (e.g. id, name) */
  smartArrayMatch?: boolean;
  /** Candidate fields for automatic array key matching */
  preferredArrayKeyFields?: string[];
  /** Explicitly force a specific key field for arrays (overrides auto-detect when present) */
  forcedArrayKey?: string;
  /** Treat numbers/strings equal if stringified value matches (default false) */
  coercePrimitives?: boolean;
  /** Maximum depth guard against cyclic/pathological payloads (default 128) */
  maxDepth?: number;
}

export interface DiffSummary {
  identical: boolean;
  totalChanges: number;
  added: number;
  removed: number;
  modified: number;
  typeChanged: number;
  ignoredCount: number;
  elapsedMs: number;
}

export interface DiffResult {
  entries: DiffEntry[];
  summary: DiffSummary;
  canonicalLeft: string;
  canonicalRight: string;
}

export const DEFAULT_VOLATILE_FIELDS = [
  'timestamp',
  'created_at',
  'createdAt',
  'updated_at',
  'updatedAt',
  'request_id',
  'requestId',
  'trace_id',
  'traceId',
  'uuid',
  'etag',
  'duration_ms',
];

export const DEFAULT_ARRAY_KEY_FIELDS = [
  'id',
  'key',
  'name',
  'slug',
  'path',
  'code',
  '_id',
  'uuid',
  'email',
];

export function getValueType(val: unknown): ValueType {
  if (val === undefined) {
    return 'undefined';
  }
  if (val === null) {
    return 'null';
  }
  if (Array.isArray(val)) {
    return 'array';
  }
  const t = typeof val;
  if (t === 'boolean' || t === 'number' || t === 'string' || t === 'object') {
    return t;
  }
  return 'string';
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

const SIMPLE_IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function appendDisplayPath(base: string, key: string): string {
  if (SIMPLE_IDENT.test(key)) {
    return base ? `${base}.${key}` : key;
  }
  const escaped = JSON.stringify(key);
  return base ? `${base}[${escaped}]` : `[${escaped}]`;
}

export function appendJsonPath(base: string, key: string): string {
  if (SIMPLE_IDENT.test(key)) {
    return `${base}.${key}`;
  }
  return `${base}[${JSON.stringify(key)}]`;
}

function globToRegExp(glob: string): RegExp {
  // Support ** (any chars including dots/brackets), * (any chars except dot), ? (single char)
  let out = '^';
  let i = 0;
  while (i < glob.length) {
    const ch = glob[i];
    if (ch === '*' && glob[i + 1] === '*') {
      out += '.*';
      i += 2;
      if (glob[i] === '.') {
        out += '\\.?';
        i += 1;
      }
    } else if (ch === '*') {
      out += '[^.\\[\\]]*';
      i += 1;
    } else if (ch === '?') {
      out += '.';
      i += 1;
    } else if ('\\^$+()|{}[]'.includes(ch) || ch === '.') {
      out += '\\' + ch;
      i += 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  out += '$';
  return new RegExp(out);
}

interface CompiledIgnore {
  fieldNames: Set<string>;
  regexes: RegExp[];
}

function compileIgnore(opts: DiffOptions): CompiledIgnore {
  const fieldNames = new Set<string>();
  const regexes: RegExp[] = [];

  if (opts.ignoreVolatile) {
    const fields = opts.volatileFieldNames ?? DEFAULT_VOLATILE_FIELDS;
    for (const f of fields) {
      if (f.trim()) {
        fieldNames.add(f.trim());
      }
    }
  }

  for (const raw of opts.ignorePatterns ?? []) {
    const p = raw.trim();
    if (!p) {
      continue;
    }
    if (p.startsWith('/') && p.endsWith('/') && p.length > 2) {
      try {
        regexes.push(new RegExp(p.slice(1, -1)));
      } catch {
        // ignore invalid user regex gracefully
      }
    } else if (!p.includes('.') && !p.includes('*') && !p.includes('[') && !p.includes('?')) {
      fieldNames.add(p);
    } else {
      const normalized = p.startsWith('$.') ? p.slice(2) : p.startsWith('$') ? p.slice(1) : p;
      regexes.push(globToRegExp(normalized));
    }
  }

  return { fieldNames, regexes };
}

function shouldIgnore(displayPath: string, keyName: string | undefined, compiled: CompiledIgnore): boolean {
  if (keyName !== undefined && compiled.fieldNames.has(keyName)) {
    return true;
  }
  // Normalize array index/key predicates like items[id="a"].ts -> items[*].ts and items[0].ts -> items[*].ts
  const normalizedWildcard = displayPath.replace(/\[[^\]]+\]/g, '[*]');
  for (const rx of compiled.regexes) {
    if (rx.test(displayPath) || rx.test(normalizedWildcard)) {
      return true;
    }
  }
  return false;
}

function isPrimitiveKey(val: unknown): val is string | number {
  return (typeof val === 'string' && val.length > 0 && val.length <= 200) || (typeof val === 'number' && Number.isFinite(val));
}

function detectArrayKeyField(
  leftArr: unknown[],
  rightArr: unknown[],
  candidates: string[],
  forcedKey?: string
): string | undefined {
  if (leftArr.length === 0 || rightArr.length === 0) {
    return undefined;
  }
  const leftObjs = leftArr.filter(isPlainObject);
  const rightObjs = rightArr.filter(isPlainObject);
  if (leftObjs.length !== leftArr.length || rightObjs.length !== rightArr.length) {
    return undefined;
  }

  const orderedCandidates = forcedKey?.trim()
    ? [forcedKey.trim(), ...candidates.filter((c) => c !== forcedKey.trim())]
    : candidates;

  for (const field of orderedCandidates) {
    const leftKeys = new Set<string>();
    const rightKeys = new Set<string>();
    let leftValid = 0;
    let rightValid = 0;

    for (const item of leftObjs) {
      const v = item[field];
      if (isPrimitiveKey(v)) {
        leftValid++;
        leftKeys.add(String(v));
      }
    }
    for (const item of rightObjs) {
      const v = item[field];
      if (isPrimitiveKey(v)) {
        rightValid++;
        rightKeys.add(String(v));
      }
    }

    const leftUnique = leftValid === leftObjs.length && leftKeys.size === leftObjs.length;
    const rightUnique = rightValid === rightObjs.length && rightKeys.size === rightObjs.length;
    if (leftUnique && rightUnique) {
      // Ensure there is at least one overlapping key OR forcedKey explicitly requested
      let overlap = 0;
      for (const k of leftKeys) {
        if (rightKeys.has(k)) {
          overlap++;
          break;
        }
      }
      if (overlap > 0 || field === forcedKey?.trim()) {
        return field;
      }
    }
  }
  return undefined;
}

/** Deterministic deep canonical stringify for LCS matching and sorted display */
export function canonicalizeValue(val: unknown, depth = 0, maxDepth = 128): unknown {
  if (depth >= maxDepth || val === null || typeof val !== 'object') {
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => canonicalizeValue(item, depth + 1, maxDepth));
  }
  const obj = val as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  const keys = Object.keys(obj).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const k of keys) {
    sorted[k] = canonicalizeValue(obj[k], depth + 1, maxDepth);
  }
  return sorted;
}

export function canonicalStringify(val: unknown, space = 2): string {
  return JSON.stringify(canonicalizeValue(val), null, space) ?? 'null';
}

interface LcsOp {
  type: 'equal' | 'remove' | 'add';
  leftIdx?: number;
  rightIdx?: number;
}

/** Fast LCS alignment for small/medium arrays (prevents cascading false diffs on head insert/delete) */
function computeLcsOps(leftSigs: string[], rightSigs: string[]): LcsOp[] {
  const n = leftSigs.length;
  const m = rightSigs.length;

  // Trim common prefix and suffix first for huge speedups
  let start = 0;
  while (start < n && start < m && leftSigs[start] === rightSigs[start]) {
    start++;
  }
  let endL = n - 1;
  let endR = m - 1;
  while (endL >= start && endR >= start && leftSigs[endL] === rightSigs[endR]) {
    endL--;
    endR--;
  }

  const ops: LcsOp[] = [];
  for (let i = 0; i < start; i++) {
    ops.push({ type: 'equal', leftIdx: i, rightIdx: i });
  }

  const subN = endL - start + 1;
  const subM = endR - start + 1;

  if (subN === 0) {
    for (let j = start; j <= endR; j++) {
      ops.push({ type: 'add', rightIdx: j });
    }
  } else if (subM === 0) {
    for (let i = start; i <= endL; i++) {
      ops.push({ type: 'remove', leftIdx: i });
    }
  } else if (subN * subM > 250000) {
    // Guard against O(N*M) blowup on huge arrays (>500x500 differing middle) -> index fallback
    const minLen = Math.min(subN, subM);
    for (let k = 0; k < minLen; k++) {
      ops.push({ type: 'remove', leftIdx: start + k });
      ops.push({ type: 'add', rightIdx: start + k });
    }
    for (let i = start + minLen; i <= endL; i++) {
      ops.push({ type: 'remove', leftIdx: i });
    }
    for (let j = start + minLen; j <= endR; j++) {
      ops.push({ type: 'add', rightIdx: j });
    }
  } else {
    // Classic DP LCS on trimmed middle
    const dp: Int32Array[] = Array.from({ length: subN + 1 }, () => new Int32Array(subM + 1));
    for (let i = subN - 1; i >= 0; i--) {
      const row = dp[i];
      const nextRow = dp[i + 1];
      const lv = leftSigs[start + i];
      for (let j = subM - 1; j >= 0; j--) {
        if (lv === rightSigs[start + j]) {
          row[j] = nextRow[j + 1] + 1;
        } else {
          row[j] = nextRow[j] >= row[j + 1] ? nextRow[j] : row[j + 1];
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < subN && j < subM) {
      if (leftSigs[start + i] === rightSigs[start + j]) {
        ops.push({ type: 'equal', leftIdx: start + i, rightIdx: start + j });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: 'remove', leftIdx: start + i });
        i++;
      } else {
        ops.push({ type: 'add', rightIdx: start + j });
        j++;
      }
    }
    while (i < subN) {
      ops.push({ type: 'remove', leftIdx: start + i });
      i++;
    }
    while (j < subM) {
      ops.push({ type: 'add', rightIdx: start + j });
      j++;
    }
  }

  for (let k = 0; k < n - 1 - endL; k++) {
    ops.push({ type: 'equal', leftIdx: endL + 1 + k, rightIdx: endR + 1 + k });
  }
  return ops;
}

export function semanticDiff(left: unknown, right: unknown, options: DiffOptions = {}): DiffResult {
  const t0 = Date.now();
  const compiledIgnore = compileIgnore(options);
  const smartArrayMatch = options.smartArrayMatch ?? true;
  const preferredKeys = options.preferredArrayKeyFields ?? DEFAULT_ARRAY_KEY_FIELDS;
  const coercePrimitives = options.coercePrimitives ?? false;
  const maxDepth = options.maxDepth ?? 128;

  const entries: DiffEntry[] = [];
  let ignoredCount = 0;

  function walk(
    lVal: unknown,
    rVal: unknown,
    displayPath: string,
    jsonPath: string,
    depth: number,
    matchedBy?: string
  ): void {
    if (depth > maxDepth) {
      const lStr = canonicalStringify(lVal, 0);
      const rStr = canonicalStringify(rVal, 0);
      if (lStr !== rStr) {
        entries.push({
          path: displayPath || '$',
          jsonPath,
          kind: 'modified',
          leftValue: lVal,
          rightValue: rVal,
          leftType: getValueType(lVal),
          rightType: getValueType(rVal),
          matchedBy,
        });
      }
      return;
    }

    const lType = getValueType(lVal);
    const rType = getValueType(rVal);

    if (lType !== rType) {
      if (
        coercePrimitives &&
        (lType === 'number' || lType === 'string' || lType === 'boolean') &&
        (rType === 'number' || rType === 'string' || rType === 'boolean') &&
        String(lVal) === String(rVal)
      ) {
        return;
      }
      entries.push({
        path: displayPath || '$',
        jsonPath,
        kind: 'type_changed',
        leftValue: lVal,
        rightValue: rVal,
        leftType: lType,
        rightType: rType,
        matchedBy,
      });
      return;
    }

    // Primitives & null
    if (lType !== 'object' && lType !== 'array') {
      const same = lVal === rVal || (Number.isNaN(lVal) && Number.isNaN(rVal));
      if (!same) {
        entries.push({
          path: displayPath || '$',
          jsonPath,
          kind: 'modified',
          leftValue: lVal,
          rightValue: rVal,
          leftType: lType,
          rightType: rType,
          matchedBy,
        });
      }
      return;
    }

    // Plain Objects (Key-order independent!)
    if (lType === 'object') {
      const lObj = lVal as Record<string, unknown>;
      const rObj = rVal as Record<string, unknown>;
      const allKeys = Array.from(new Set([...Object.keys(lObj), ...Object.keys(rObj)])).sort();

      for (const key of allKeys) {
        const childDisplay = appendDisplayPath(displayPath, key);
        const childJson = appendJsonPath(jsonPath, key);
        if (shouldIgnore(childDisplay, key, compiledIgnore)) {
          ignoredCount++;
          continue;
        }
        const inL = Object.prototype.hasOwnProperty.call(lObj, key);
        const inR = Object.prototype.hasOwnProperty.call(rObj, key);

        if (inL && !inR) {
          entries.push({
            path: childDisplay,
            jsonPath: childJson,
            kind: 'removed',
            leftValue: lObj[key],
            rightValue: undefined,
            leftType: getValueType(lObj[key]),
            rightType: 'undefined',
            matchedBy,
          });
        } else if (!inL && inR) {
          entries.push({
            path: childDisplay,
            jsonPath: childJson,
            kind: 'added',
            leftValue: undefined,
            rightValue: rObj[key],
            leftType: 'undefined',
            rightType: getValueType(rObj[key]),
            matchedBy,
          });
        } else {
          walk(lObj[key], rObj[key], childDisplay, childJson, depth + 1, matchedBy);
        }
      }
      return;
    }

    // Arrays
    const lArr = lVal as unknown[];
    const rArr = rVal as unknown[];

    const keyField = smartArrayMatch
      ? detectArrayKeyField(lArr, rArr, preferredKeys, options.forcedArrayKey)
      : undefined;

    if (keyField) {
      const lMap = new Map<string, { item: Record<string, unknown>; idx: number }>();
      const rMap = new Map<string, { item: Record<string, unknown>; idx: number }>();
      const orderedKeys: string[] = [];

      lArr.forEach((el, idx) => {
        const obj = el as Record<string, unknown>;
        const k = String(obj[keyField]);
        lMap.set(k, { item: obj, idx });
        orderedKeys.push(k);
      });
      rArr.forEach((el, idx) => {
        const obj = el as Record<string, unknown>;
        const k = String(obj[keyField]);
        rMap.set(k, { item: obj, idx });
        if (!lMap.has(k)) {
          orderedKeys.push(k);
        }
      });

      for (const k of orderedKeys) {
        const lEntry = lMap.get(k);
        const rEntry = rMap.get(k);
        const elemDisplay = `${displayPath || '$'}[${keyField}=${JSON.stringify(k)}]`;
        const elemJson = `${jsonPath}[${rEntry ? rEntry.idx : lEntry!.idx}]`;

        if (lEntry && !rEntry) {
          entries.push({
            path: elemDisplay,
            jsonPath: elemJson,
            kind: 'removed',
            leftValue: lEntry.item,
            rightValue: undefined,
            leftType: 'object',
            rightType: 'undefined',
            matchedBy: keyField,
          });
        } else if (!lEntry && rEntry) {
          entries.push({
            path: elemDisplay,
            jsonPath: elemJson,
            kind: 'added',
            leftValue: undefined,
            rightValue: rEntry.item,
            leftType: 'undefined',
            rightType: 'object',
            matchedBy: keyField,
          });
        } else if (lEntry && rEntry) {
          walk(lEntry.item, rEntry.item, elemDisplay, elemJson, depth + 1, keyField);
        }
      }
      return;
    }

    // Keyless arrays: LCS alignment first, then pair adjacent remove+add blocks for clean field-level diffs
    const lSigs = lArr.map((x) => canonicalStringify(x, 0));
    const rSigs = rArr.map((x) => canonicalStringify(x, 0));
    const ops = computeLcsOps(lSigs, rSigs);

    let idx = 0;
    while (idx < ops.length) {
      if (ops[idx].type === 'equal') {
        idx++;
        continue;
      }
      const removes: number[] = [];
      const adds: number[] = [];
      while (idx < ops.length && ops[idx].type !== 'equal') {
        if (ops[idx].type === 'remove') {
          removes.push(ops[idx].leftIdx!);
        } else {
          adds.push(ops[idx].rightIdx!);
        }
        idx++;
      }
      const paired = Math.min(removes.length, adds.length);
      for (let p = 0; p < paired; p++) {
        const li = removes[p];
        const ri = adds[p];
        const elemDisplay = `${displayPath || '$'}[${ri}]`;
        const elemJson = `${jsonPath}[${ri}]`;
        walk(lArr[li], rArr[ri], elemDisplay, elemJson, depth + 1, matchedBy);
      }
      for (let p = paired; p < removes.length; p++) {
        const li = removes[p];
        const elemDisplay = `${displayPath || '$'}[${li}]`;
        const elemJson = `${jsonPath}[${li}]`;
        entries.push({
          path: elemDisplay,
          jsonPath: elemJson,
          kind: 'removed',
          leftValue: lArr[li],
          rightValue: undefined,
          leftType: getValueType(lArr[li]),
          rightType: 'undefined',
          matchedBy,
        });
      }
      for (let p = paired; p < adds.length; p++) {
        const ri = adds[p];
        const elemDisplay = `${displayPath || '$'}[${ri}]`;
        const elemJson = `${jsonPath}[${ri}]`;
        entries.push({
          path: elemDisplay,
          jsonPath: elemJson,
          kind: 'added',
          leftValue: undefined,
          rightValue: rArr[ri],
          leftType: 'undefined',
          rightType: getValueType(rArr[ri]),
          matchedBy,
        });
      }
    }
  }

  walk(left, right, '', '$', 0);

  let added = 0;
  let removed = 0;
  let modified = 0;
  let typeChanged = 0;
  for (const e of entries) {
    if (e.kind === 'added') {
      added++;
    } else if (e.kind === 'removed') {
      removed++;
    } else if (e.kind === 'modified') {
      modified++;
    } else {
      typeChanged++;
    }
  }

  const elapsedMs = Date.now() - t0;
  return {
    entries,
    summary: {
      identical: entries.length === 0,
      totalChanges: entries.length,
      added,
      removed,
      modified,
      typeChanged,
      ignoredCount,
      elapsedMs,
    },
    canonicalLeft: canonicalStringify(left, 2),
    canonicalRight: canonicalStringify(right, 2),
  };
}

function compactValue(val: unknown, maxLen = 120): string {
  if (val === undefined) {
    return '—';
  }
  const s = typeof val === 'string' ? JSON.stringify(val) : JSON.stringify(val);
  if (s.length <= maxLen) {
    return s;
  }
  return s.slice(0, maxLen - 1) + '…';
}

export function formatMarkdownDiff(
  result: DiffResult,
  leftLabel = 'Left',
  rightLabel = 'Right'
): string {
  const { summary, entries } = result;
  const lines: string[] = [
    `# Semantic Diff: \`${leftLabel}\` vs \`${rightLabel}\``,
    '',
    `- **Total semantic changes**: ${summary.totalChanges} (Added: ${summary.added}, Removed: ${summary.removed}, Modified: ${summary.modified}, Type Changed: ${summary.typeChanged})`,
  ];
  if (summary.ignoredCount > 0) {
    lines.push(`- **Ignored volatile/filtered paths**: ${summary.ignoredCount}`);
  }
  lines.push('');

  if (entries.length === 0) {
    lines.push('> Semantically identical (no differences after key normalization & filters).');
    return lines.join('\n');
  }

  lines.push('| Kind | Path | Left | Right |');
  lines.push('| :--- | :--- | :--- | :--- |');
  for (const e of entries) {
    const safePath = e.path.replace(/\|/g, '\\|');
    const safeLeft = compactValue(e.leftValue).replace(/\|/g, '\\|');
    const safeRight = compactValue(e.rightValue).replace(/\|/g, '\\|');
    lines.push(`| \`${e.kind}\` | \`${safePath}\` | \`${safeLeft}\` | \`${safeRight}\` |`);
  }
  return lines.join('\n');
}
