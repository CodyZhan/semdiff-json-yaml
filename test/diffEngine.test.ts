import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStructuredText } from '../src/core/parser';
import {
  semanticDiff,
  formatMarkdownDiff,
  canonicalStringify,
  appendJsonPath,
} from '../src/core/diffEngine';
import { buildWebviewHtml } from '../src/webview/html';

// 1. Key-order independence
test('1. Identical JSON with completely shuffled key order yields 0 diffs', () => {
  const a = { z: 1, a: { d: true, c: [1, 2, 3], b: 'hi' }, m: null };
  const b = { m: null, a: { b: 'hi', c: [1, 2, 3], d: true }, z: 1 };
  const res = semanticDiff(a, b);
  assert.equal(res.summary.identical, true);
  assert.equal(res.summary.totalChanges, 0);
});

test('2. Detects single nested modification despite reordered sibling keys', () => {
  const a = { z: 1, config: { retries: 3, timeout: 5000, model: 'a' } };
  const b = { config: { model: 'b', timeout: 5000, retries: 3 }, z: 1 };
  const res = semanticDiff(a, b);
  assert.equal(res.summary.totalChanges, 1);
  assert.equal(res.entries[0].path, 'config.model');
  assert.equal(res.entries[0].kind, 'modified');
  assert.equal(res.entries[0].leftValue, 'a');
  assert.equal(res.entries[0].rightValue, 'b');
});

test('3. Detects added and removed keys cleanly', () => {
  const res = semanticDiff({ a: 1, oldKey: 2 }, { a: 1, newKey: 3 });
  assert.equal(res.summary.added, 1);
  assert.equal(res.summary.removed, 1);
  assert.equal(res.summary.totalChanges, 2);
});

test('4. Detects type_changed: string vs number, null vs object, array vs object, bool vs string', () => {
  const res = semanticDiff(
    { a: '123', b: null, c: [], d: true },
    { a: 123, b: {}, c: {}, d: 'true' }
  );
  assert.equal(res.summary.typeChanged, 4);
  assert.equal(res.summary.totalChanges, 4);
});

test('5. Coerce primitives option treats "123" == 123 when enabled', () => {
  const res = semanticDiff({ a: '123', b: true }, { a: 123, b: 'true' }, { coercePrimitives: true });
  assert.equal(res.summary.identical, true);
});

// 2. Smart Array Key Matching (killer feature for API/config/JSONL)
test('6. Smart array alignment by id avoids cascading false diffs on head insert', () => {
  const left = {
    users: [
      { id: 'u1', role: 'admin', active: true },
      { id: 'u2', role: 'viewer', active: true },
      { id: 'u3', role: 'editor', active: false },
    ],
  };
  const right = {
    users: [
      { id: 'u0', role: 'guest', active: true },
      { id: 'u1', role: 'admin', active: true },
      { id: 'u2', role: 'owner', active: true },
      { id: 'u3', role: 'editor', active: false },
    ],
  };
  const res = semanticDiff(left, right);
  assert.equal(res.summary.totalChanges, 2);
  const paths = res.entries.map((e) => `${e.kind}:${e.path}`).sort();
  assert.deepEqual(paths, [
    'added:users[id="u0"]',
    'modified:users[id="u2"].role',
  ]);
  assert.equal(res.entries.find((e) => e.kind === 'modified')?.matchedBy, 'id');
});

test('7. Smart array alignment handles reordered objects with 0 diffs', () => {
  const left = [{ name: 'alpha', v: 1 }, { name: 'beta', v: 2 }];
  const right = [{ name: 'beta', v: 2 }, { name: 'alpha', v: 1 }];
  const res = semanticDiff(left, right);
  assert.equal(res.summary.identical, true);
});

test('8. Smart array alignment can be disabled to compare strictly by order/LCS', () => {
  const left = [{ id: 1, v: 'a' }, { id: 2, v: 'b' }];
  const right = [{ id: 2, v: 'b' }, { id: 1, v: 'a' }];
  const res = semanticDiff(left, right, { smartArrayMatch: false });
  assert.equal(res.summary.identical, false);
});

test('9. Forced custom array key aligns by non-default field', () => {
  const left = [{ sku: 'X1', price: 10 }, { sku: 'X2', price: 20 }];
  const right = [{ sku: 'X2', price: 25 }, { sku: 'X1', price: 10 }];
  const res = semanticDiff(left, right, { forcedArrayKey: 'sku' });
  assert.equal(res.summary.totalChanges, 1);
  assert.equal(res.entries[0].path, '$[sku="X2"].price');
});

test('10. Keyless primitive array head insertion reports only 1 addition via LCS', () => {
  const res = semanticDiff(['a', 'b', 'c', 'd'], ['NEW', 'a', 'b', 'c', 'd']);
  assert.equal(res.summary.totalChanges, 1);
  assert.equal(res.entries[0].kind, 'added');
  assert.equal(res.entries[0].rightValue, 'NEW');
});

test('11. Keyless primitive array middle deletion reports only 1 removal via LCS', () => {
  const res = semanticDiff([1, 2, 3, 4, 5], [1, 2, 4, 5]);
  assert.equal(res.summary.totalChanges, 1);
  assert.equal(res.entries[0].kind, 'removed');
  assert.equal(res.entries[0].leftValue, 3);
});

test('12. Duplicate IDs in array safely fall back to LCS instead of crashing or losing items', () => {
  const left = [{ id: 'dup', v: 1 }, { id: 'dup', v: 2 }];
  const right = [{ id: 'dup', v: 1 }, { id: 'dup', v: 3 }];
  const res = semanticDiff(left, right);
  assert.equal(res.summary.totalChanges, 1);
  assert.equal(res.entries[0].leftValue, 2);
  assert.equal(res.entries[0].rightValue, 3);
});

// 3. Volatile field ignore & glob/regex filters
test('13. Volatile preset ignores timestamp, request_id, traceId, uuid', () => {
  const left = {
    request_id: 'req-1',
    data: { answer: 'ok', timestamp: 1700000001, nested: { traceId: 't1', score: 0.9 } },
  };
  const right = {
    request_id: 'req-2',
    data: { answer: 'ok', timestamp: 1700009999, nested: { traceId: 't2', score: 0.9 } },
  };
  const res = semanticDiff(left, right, { ignoreVolatile: true });
  assert.equal(res.summary.identical, true);
  assert.equal(res.summary.ignoredCount, 3);
});

test('14. Custom glob ignore pattern **.latency_ms works across nested paths', () => {
  const left = { a: { latency_ms: 12, ok: true }, b: { c: { latency_ms: 99, ok: true } } };
  const right = { a: { latency_ms: 55, ok: true }, b: { c: { latency_ms: 101, ok: false } } };
  const res = semanticDiff(left, right, { ignorePatterns: ['**.latency_ms'] });
  assert.equal(res.summary.totalChanges, 1);
  assert.equal(res.entries[0].path, 'b.c.ok');
});

test('15. Custom regex ignore pattern works cleanly', () => {
  const left = { _internal_a: 1, _internal_b: 2, public: 3 };
  const right = { _internal_a: 9, _internal_b: 8, public: 3 };
  const res = semanticDiff(left, right, { ignorePatterns: ['/^_internal_/'] });
  assert.equal(res.summary.identical, true);
});

test('16. Wildcard array path ignore items[*].updated works on smart-matched arrays', () => {
  const left = { items: [{ id: 'a', updated: 1, v: 10 }] };
  const right = { items: [{ id: 'a', updated: 2, v: 10 }] };
  const res = semanticDiff(left, right, { ignorePatterns: ['items[*].updated'] });
  assert.equal(res.summary.identical, true);
});

// 4. Parser tests: JSON, JSONC, YAML, JSONL, Edge cases
test('17. Parses JSONC with line comments, block comments, and trailing commas', () => {
  const raw = `{
    // comment
    "compilerOptions": {
      /* block */
      "strict": true,
    },
  }`;
  const p = parseStructuredText(raw, 'auto', 'tsconfig.json');
  assert.equal(p.ok, true);
  if (p.ok) {
    assert.deepEqual(p.data, { compilerOptions: { strict: true } });
  }
});

test('18. Parses YAML cleanly and diffs against equivalent JSON with 0 changes', () => {
  const yml = `
service:
  name: api
  ports:
    - 8080
    - 8443
  enabled: true
`;
  const js = `{"service":{"enabled":true,"ports":[8080,8443],"name":"api"}}`;
  const p1 = parseStructuredText(yml, 'yaml');
  const p2 = parseStructuredText(js, 'json');
  assert.equal(p1.ok, true);
  assert.equal(p2.ok, true);
  if (p1.ok && p2.ok) {
    const res = semanticDiff(p1.data, p2.data);
    assert.equal(res.summary.identical, true);
  }
});

test('19. Auto-detects JSONL and diffs records semantically by id', () => {
  const l = `{"id":"q1","score":0.8,"latency":120}\n{"id":"q2","score":0.5,"latency":200}\n`;
  const r = `{"id":"q2","score":0.9,"latency":190}\n{"id":"q1","score":0.8,"latency":115}\n`;
  const p1 = parseStructuredText(l, 'auto');
  const p2 = parseStructuredText(r, 'auto');
  assert.equal(p1.ok && p1.format === 'jsonl', true);
  assert.equal(p2.ok && p2.format === 'jsonl', true);
  if (p1.ok && p2.ok) {
    const res = semanticDiff(p1.data, p2.data, { ignorePatterns: ['latency'] });
    assert.equal(res.summary.totalChanges, 1);
    assert.equal(res.entries[0].path, '$[id="q2"].score');
  }
});

test('20. Strips UTF-8 BOM cleanly', () => {
  const p = parseStructuredText('\uFEFF{"a": 1}', 'json');
  assert.equal(p.ok, true);
  if (p.ok) {
    assert.deepEqual(p.data, { a: 1 });
  }
});

test('21. Handles empty input gracefully without throwing', () => {
  const p1 = parseStructuredText('   \n  ', 'json');
  const p2 = parseStructuredText('', 'jsonl');
  assert.equal(p1.ok, true);
  assert.equal(p2.ok, true);
  if (p1.ok && p2.ok) {
    assert.equal(p1.data, null);
    assert.deepEqual(p2.data, []);
  }
});

test('22. Invalid JSON returns structured error with line and column', () => {
  const p = parseStructuredText('{\n  "a": 1,\n  "b": \n}', 'json');
  assert.equal(p.ok, false);
  if (!p.ok) {
    assert.match(p.error, /line \d+/i);
  }
});

test('23. Invalid JSONL reports exact failing line number', () => {
  const p = parseStructuredText('{"a":1}\n{bad}\n{"a":3}', 'jsonl');
  assert.equal(p.ok, false);
  if (!p.ok) {
    assert.match(p.error, /line 2/i);
  }
});

test('24. Multi-document YAML parses as array of documents', () => {
  const yml = `---\nkind: Service\nname: a\n---\nkind: Deployment\nname: b\n`;
  const p = parseStructuredText(yml, 'yaml');
  assert.equal(p.ok, true);
  if (p.ok) {
    assert.equal(Array.isArray(p.data), true);
    assert.equal((p.data as unknown[]).length, 2);
  }
});

// 5. Special keys, Unicode, escaping, deep nesting, performance
test('25. Keys with dots, slashes, spaces, quotes, and Chinese escape properly in JSONPath', () => {
  const jp1 = appendJsonPath('$', 'a.b/c');
  const jp2 = appendJsonPath('$', '中文键');
  assert.equal(jp1, '$["a.b/c"]');
  assert.equal(jp2, '$["中文键"]');

  const res = semanticDiff({ 'a.b': 1, '中文键': '旧' }, { 'a.b': 2, '中文键': '新' });
  assert.equal(res.summary.totalChanges, 2);
  assert.equal(res.entries[0].jsonPath, '$["a.b"]');
  assert.equal(res.entries[1].jsonPath, '$["中文键"]');
});

test('26. Handles empty objects and empty arrays cleanly', () => {
  assert.equal(semanticDiff({}, {}).summary.identical, true);
  assert.equal(semanticDiff([], []).summary.identical, true);
  assert.equal(semanticDiff({}, []).summary.typeChanged, 1);
});

test('27. Deeply nested objects (60 levels) do not overflow stack', () => {
  let a: Record<string, unknown> = { leaf: 1 };
  let b: Record<string, unknown> = { leaf: 2 };
  for (let i = 0; i < 60; i++) {
    a = { next: a };
    b = { next: b };
  }
  const res = semanticDiff(a, b);
  assert.equal(res.summary.totalChanges, 1);
  assert.equal(res.entries[0].leftValue, 1);
  assert.equal(res.entries[0].rightValue, 2);
});

test('28. Performance gate: 5,000-node nested JSON diffs in < 200ms', () => {
  const left = {
    records: Array.from({ length: 1000 }, (_, i) => ({
      id: `item-${i}`,
      a: i,
      b: `val-${i}`,
      c: i % 2 === 0,
      meta: { score: i * 0.1 },
    })),
  };
  const right = {
    records: [...left.records].reverse().map((r) =>
      r.id === 'item-500' ? { ...r, meta: { score: 999 } } : r
    ),
  };
  const res = semanticDiff(left, right);
  assert.equal(res.summary.totalChanges, 1);
  assert.equal(res.entries[0].path, 'records[id="item-500"].meta.score');
  assert.ok(res.summary.elapsedMs < 200, `Expected <200ms, got ${res.summary.elapsedMs}ms`);
});

test('29. Canonical stringify produces identical output for reordered keys', () => {
  const s1 = canonicalStringify({ b: 1, a: { y: 2, x: 3 } });
  const s2 = canonicalStringify({ a: { x: 3, y: 2 }, b: 1 });
  assert.equal(s1, s2);
});

test('30. Markdown diff export accurately reflects entries and escapes pipes', () => {
  const res = semanticDiff({ 'a|b': 'x|y' }, { 'a|b': 'z|w' });
  const md = formatMarkdownDiff(res, 'old.json', 'new.json');
  assert.match(md, /Total semantic changes\*\*: 1/);
  assert.match(md, /a\\\|b/);
  assert.match(md, /old\.json/);
  assert.match(md, /new\.json/);
});

test('31. Markdown export for identical inputs outputs clean identical banner', () => {
  const res = semanticDiff({ a: 1 }, { a: 1 });
  const md = formatMarkdownDiff(res);
  assert.match(md, /Semantically identical/i);
});

test('32. Negative zero vs positive zero are semantically equal in JSON', () => {
  const res = semanticDiff({ n: 0 }, { n: -0 });
  assert.equal(res.summary.identical, true);
  assert.equal(res.summary.totalChanges, 0);
});

test('33. Root primitive comparison works without parent object', () => {
  const res = semanticDiff('hello', 'world');
  assert.equal(res.summary.totalChanges, 1);
  assert.equal(res.entries[0].path, '$');
  assert.equal(res.entries[0].jsonPath, '$');
});

test('34. Webview HTML script has valid JS syntax, strict CSP, and zero template-escape control chars', () => {
  const html = buildWebviewHtml();
  assert.match(html, /Content-Security-Policy/);
  assert.equal(html.includes('\x08'), false, 'Found unescaped backspace from \\b inside template literal');
  const match = html.match(/<script nonce="[0-9a-f]+">([\s\S]*?)<\/script>/);
  assert.ok(match, 'Expected nonced inline script block');
  // Compile JS syntax in Node without executing browser globals
  assert.doesNotThrow(() => new Function(match[1]));
});
