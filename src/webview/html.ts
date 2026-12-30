import * as crypto from 'crypto';

export function buildWebviewHtml(): string {
  const nonce = crypto.randomBytes(16).toString('hex');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>SemDiff — Semantic JSON/YAML/JSONL Diff</title>
<style>
  :root {
    --bg: var(--vscode-editor-background);
    --fg: var(--vscode-editor-foreground);
    --muted: var(--vscode-descriptionForeground);
    --border: var(--vscode-panel-border, rgba(128,128,128,0.28));
    --card: var(--vscode-editorWidget-background, rgba(128,128,128,0.08));
    --input-bg: var(--vscode-input-background);
    --input-fg: var(--vscode-input-foreground);
    --input-border: var(--vscode-input-border, rgba(128,128,128,0.35));
    --btn-bg: var(--vscode-button-background);
    --btn-fg: var(--vscode-button-foreground);
    --btn-hover: var(--vscode-button-hoverBackground);
    --btn-sec-bg: var(--vscode-button-secondaryBackground);
    --btn-sec-fg: var(--vscode-button-secondaryForeground);
    --add: #2ea043;
    --add-bg: rgba(46, 160, 67, 0.14);
    --rem: #f85149;
    --rem-bg: rgba(248, 81, 73, 0.14);
    --mod: #d29922;
    --mod-bg: rgba(210, 153, 34, 0.15);
    --typ: #a371f7;
    --typ-bg: rgba(163, 113, 247, 0.16);
    --hl-rem: rgba(248, 81, 73, 0.34);
    --hl-add: rgba(46, 160, 67, 0.34);
    --syn-key: #0550ae;
    --syn-str: #0a3069;
    --syn-num: #953800;
    --syn-bool: #8250df;
    --syn-null: #6e7781;
    --mono: var(--vscode-editor-font-family, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  }
  body.vscode-dark, body.vscode-high-contrast {
    --syn-key: #79c0ff;
    --syn-str: #a5d6ff;
    --syn-num: #ffa657;
    --syn-bool: #d2a8ff;
    --syn-null: #8b949e;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 14px 18px 28px;
    background: var(--bg);
    color: var(--fg);
    font-family: var(--vscode-font-family, system-ui, -apple-system, sans-serif);
    font-size: 13px;
    line-height: 1.45;
  }
  .header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--border);
  }
  .title-group { display: flex; flex-direction: column; gap: 3px; }
  .title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .title { font-size: 15px; font-weight: 600; }
  .fmt-pill {
    font-family: var(--mono);
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 999px;
    border: 1px solid var(--border);
    color: var(--muted);
    text-transform: uppercase;
  }
  .labels { color: var(--muted); font-size: 12px; font-family: var(--mono); }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; }
  button {
    border: none;
    border-radius: 4px;
    padding: 5px 10px;
    font-size: 12px;
    cursor: pointer;
    background: var(--btn-sec-bg);
    color: var(--btn-sec-fg);
  }
  button.primary { background: var(--btn-bg); color: var(--btn-fg); font-weight: 500; }
  button.primary:hover { background: var(--btn-hover); }
  button:hover { opacity: 0.92; }

  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-top: 12px;
    padding: 10px 12px;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 6px;
  }
  label.chk {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    user-select: none;
  }
  input[type="text"] {
    background: var(--input-bg);
    color: var(--input-fg);
    border: 1px solid var(--input-border);
    border-radius: 4px;
    padding: 4px 8px;
    font-size: 12px;
    font-family: var(--mono);
  }
  .field-wrap { display: inline-flex; align-items: center; gap: 5px; }
  .field-wrap span { color: var(--muted); font-size: 12px; }

  .scratchpad {
    display: none;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 12px;
  }
  .scratchpad.open { display: grid; }
  .pane { display: flex; flex-direction: column; gap: 5px; }
  .pane-head { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--muted); gap: 6px; }
  .pane-tools { display: inline-flex; gap: 4px; align-items: center; }
  .mini-btn {
    padding: 2px 7px;
    font-size: 11px;
    border-radius: 4px;
    background: transparent;
    border: 1px solid var(--border);
    color: var(--muted);
  }
  .mini-btn:hover { color: var(--fg); border-color: var(--fg); }
  textarea {
    width: 100%;
    min-height: 155px;
    max-height: 280px;
    resize: vertical;
    background: var(--card);
    color: var(--input-fg);
    border: 1px solid var(--border);
    border-radius: 7px;
    padding: 10px 12px;
    font-family: var(--mono);
    font-size: 12px;
    line-height: 1.5;
    tab-size: 2;
    outline: none;
    transition: border-color 0.15s ease;
  }
  textarea:focus { border-color: var(--btn-bg); }
  .volatile-banner {
    display: none;
    align-items: center;
    gap: 8px;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 12px;
    border: 1px solid rgba(210, 153, 34, 0.45);
    background: var(--mod-bg);
    color: var(--fg);
    cursor: pointer;
  }
  .volatile-banner.show { display: inline-flex; }
  .volatile-banner:hover { border-color: var(--mod); }

  .summary-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-top: 12px;
  }
  .pills { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .pill {
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 12px;
    cursor: pointer;
    border: 1px solid var(--border);
    background: transparent;
    color: var(--fg);
  }
  .pill.active { border-color: var(--btn-bg); background: var(--card); font-weight: 600; }
  .pill.add { color: var(--add); }
  .pill.rem { color: var(--rem); }
  .pill.mod { color: var(--mod); }
  .pill.typ { color: var(--typ); }

  .error-box {
    display: none;
    margin-top: 12px;
    padding: 10px 12px;
    border-radius: 6px;
    border: 1px solid var(--rem);
    background: var(--rem-bg);
    font-family: var(--mono);
    font-size: 12px;
    white-space: pre-wrap;
  }
  .error-box.show { display: block; }

  .empty-state {
    margin-top: 16px;
    padding: 28px 16px;
    text-align: center;
    border: 1px dashed var(--border);
    border-radius: 8px;
    background: var(--card);
  }
  .empty-state .ok-badge {
    display: inline-block;
    padding: 4px 12px;
    border-radius: 999px;
    background: var(--add-bg);
    color: var(--add);
    font-weight: 600;
    margin-bottom: 6px;
  }

  .table-wrap {
    margin-top: 10px;
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow: hidden;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  th, td {
    text-align: left;
    vertical-align: top;
    padding: 9px 10px;
    border-bottom: 1px solid var(--border);
    word-break: break-word;
  }
  tbody tr:last-child td { border-bottom: none; }
  tbody tr:hover { background: rgba(128,128,128,0.045); }
  th {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    background: var(--card);
    position: sticky;
    top: 0;
  }
  .col-kind { width: 98px; }
  .col-path { width: 32%; }
  .col-val { width: calc((100% - 98px - 32%) / 2); }

  .badge {
    display: inline-block;
    white-space: nowrap;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.03em;
    font-family: var(--mono);
    text-transform: uppercase;
  }
  .badge.added { background: var(--add-bg); color: var(--add); }
  .badge.removed { background: var(--rem-bg); color: var(--rem); }
  .badge.modified { background: var(--mod-bg); color: var(--mod); }
  .badge.type_changed { background: var(--typ-bg); color: var(--typ); }

  .path-cell { font-family: var(--mono); font-size: 12px; }
  .path-seg-parent { color: var(--muted); }
  .path-seg-leaf { color: var(--fg); font-weight: 600; }
  .path-seg-key {
    display: inline-block;
    padding: 0 5px;
    margin: 0 1px;
    border-radius: 4px;
    background: rgba(96, 165, 250, 0.14);
    color: var(--syn-key);
    font-size: 11px;
  }
  .row-actions {
    display: flex;
    align-items: center;
    gap: 5px;
    margin-top: 5px;
    flex-wrap: wrap;
    opacity: 0;
    transition: opacity 0.14s ease;
  }
  tbody tr:hover .row-actions, .row-actions:focus-within { opacity: 1; }
  .mini-tag {
    font-size: 10px;
    padding: 1px 6px;
    border-radius: 999px;
    border: 1px solid var(--border);
    color: var(--muted);
  }
  .copy-btn {
    padding: 1px 7px;
    font-size: 10px;
    border-radius: 4px;
    background: var(--card);
    border: 1px solid var(--border);
    color: var(--muted);
  }
  .copy-btn:hover { color: var(--fg); border-color: var(--fg); }
  .copy-btn.ignore-btn:hover { color: var(--rem); border-color: var(--rem); }

  pre.val {
    margin: 0;
    font-family: var(--mono);
    font-size: 12px;
    white-space: pre-wrap;
    max-height: 180px;
    overflow: auto;
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid transparent;
    background: rgba(128,128,128,0.05);
  }
  pre.val.left-hit { background: var(--rem-bg); border-color: rgba(248, 81, 73, 0.22); }
  pre.val.right-hit { background: var(--add-bg); border-color: rgba(46, 160, 67, 0.22); }
  .syn-k { color: var(--syn-key); }
  .syn-s { color: var(--syn-str); }
  .syn-n { color: var(--syn-num); }
  .syn-b { color: var(--syn-bool); }
  .syn-z { color: var(--syn-null); font-style: italic; }
  mark.hl-rem { background: var(--hl-rem); color: inherit; border-radius: 2px; padding: 0 1px; }
  mark.hl-add { background: var(--hl-add); color: inherit; border-radius: 2px; padding: 0 1px; }
  .type-note { font-size: 10px; color: var(--muted); font-family: var(--mono); margin-bottom: 3px; }

  .footer {
    margin-top: 22px;
    padding-top: 10px;
    border-top: 1px solid var(--border);
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
    color: var(--muted);
    font-size: 11px;
  }
  .toast {
    position: fixed;
    bottom: 16px;
    right: 16px;
    background: var(--btn-bg);
    color: var(--btn-fg);
    padding: 6px 12px;
    border-radius: 5px;
    font-size: 12px;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.18s ease;
  }
  .toast.show { opacity: 1; }
</style>
</head>
<body>
  <div class="header">
    <div class="title-group">
      <div class="title-row">
        <span class="title">SemDiff</span>
        <span class="fmt-pill" id="leftFmt">JSON</span>
        <span style="color:var(--muted)">↔</span>
        <span class="fmt-pill" id="rightFmt">JSON</span>
        <span class="fmt-pill" id="elapsedPill">0 ms</span>
      </div>
      <div class="labels" id="labelsDisplay">Left vs Right</div>
    </div>
    <div class="actions">
      <button id="btnToggleInputs">Edit / Paste Inputs</button>
      <button id="btnSwap">Swap ↔</button>
      <button id="btnCanonical">Native Sorted Diff</button>
      <button class="primary" id="btnCopyMd">Copy AI Markdown Diff</button>
    </div>
  </div>

  <div class="controls">
    <label class="chk" title="Ignore timestamp, created_at, updated_at, request_id, trace_id, uuid, etag, duration_ms">
      <input type="checkbox" id="chkVolatile" /> Ignore Volatile Fields
    </label>
    <label class="chk" title="Align array objects by id/name/key/path instead of raw index">
      <input type="checkbox" id="chkSmartArray" checked /> Smart Array Match (ID/Name)
    </label>
    <label class="chk" title='Treat "123" == 123 and "true" == true'>
      <input type="checkbox" id="chkCoerce" /> Coerce Primitives
    </label>
    <div class="field-wrap">
      <span>Ignore paths:</span>
      <input type="text" id="inpIgnore" placeholder="e.g. **.latency_ms, meta.id" style="width:190px" />
    </div>
    <div class="field-wrap">
      <span>Array key:</span>
      <input type="text" id="inpArrayKey" placeholder="auto (id, name...)" style="width:130px" />
    </div>
    <button id="btnReRun">Re-Diff</button>
  </div>

  <div class="scratchpad" id="scratchpad">
    <div class="pane">
      <div class="pane-head">
        <span id="leftPaneLabel">Left Input</span>
        <div class="pane-tools">
          <button class="mini-btn" id="btnFmtLeft">Format</button>
          <button class="mini-btn" id="btnClrLeft">Clear</button>
        </div>
      </div>
      <textarea id="txtLeft" spellcheck="false" placeholder="Paste Left JSON, JSONC, YAML, or JSONL here (auto-diffs as you edit)..."></textarea>
    </div>
    <div class="pane">
      <div class="pane-head">
        <span id="rightPaneLabel">Right Input</span>
        <div class="pane-tools">
          <button class="mini-btn" id="btnFmtRight">Format</button>
          <button class="mini-btn" id="btnClrRight">Clear</button>
        </div>
      </div>
      <textarea id="txtRight" spellcheck="false" placeholder="Paste Right JSON, JSONC, YAML, or JSONL here (auto-diffs as you edit)..."></textarea>
    </div>
  </div>

  <div class="error-box" id="errorBox"></div>

  <div class="summary-bar" id="summaryBar">
    <div class="pills" id="filterPills">
      <button class="pill active" data-filter="all" id="pillAll">All (0)</button>
      <button class="pill mod" data-filter="modified" id="pillMod">Modified (0)</button>
      <button class="pill add" data-filter="added" id="pillAdd">Added (0)</button>
      <button class="pill rem" data-filter="removed" id="pillRem">Removed (0)</button>
      <button class="pill typ" data-filter="type_changed" id="pillTyp">Type (0)</button>
      <button class="volatile-banner" id="volatileBanner" title="Click to hide volatile timestamp/id fields"></button>
      <button class="volatile-banner" id="restoreIgnoredBtn" title="Click to show all hidden/ignored fields again"></button>
    </div>
    <input type="text" id="inpSearch" placeholder="Filter by path or value..." style="width:220px" />
  </div>

  <div id="contentArea"></div>

  <div class="footer">
    <span>100% Local &amp; Offline — your JSON/YAML never leaves VS Code.</span>
    <span>SemDiff v0.2.1 · Free &amp; Open · No login, no telemetry.</span>
  </div>
  <div class="toast" id="toast">Copied!</div>

<script nonce="${nonce}">
(function() {
  const vscode = acquireVsCodeApi();
  let state = {
    leftLabel: 'Left',
    rightLabel: 'Right',
    leftText: '',
    rightText: '',
    leftFormat: 'json',
    rightFormat: 'json',
    entries: [],
    summary: { identical: true, totalChanges: 0, added: 0, removed: 0, modified: 0, typeChanged: 0, ignoredCount: 0, elapsedMs: 0 },
    error: null,
    filter: 'all',
    search: '',
    openScratchpad: false
  };

  const el = (id) => document.getElementById(id);
  const toast = el('toast');
  let toastTimer = null;
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1600);
  }

  const VOLATILE_SET = new Set([
    'timestamp', 'created_at', 'createdAt', 'updated_at', 'updatedAt',
    'request_id', 'requestId', 'trace_id', 'traceId', 'uuid', 'etag', 'duration_ms'
  ]);

  function formatVal(v) {
    if (v === undefined) return '—';
    if (typeof v === 'string') return JSON.stringify(v);
    try {
      return JSON.stringify(v, null, 2);
    } catch {
      return String(v);
    }
  }

  function appendJsonHighlighted(container, rawText) {
    const tokenRe = /("(?:\\\\.|[^"\\\\])*")(\\s*:)?|\\b(true|false)\\b|\\b(null)\\b|(-?\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?)/g;
    let last = 0;
    let m;
    while ((m = tokenRe.exec(rawText)) !== null) {
      if (m.index > last) {
        container.appendChild(document.createTextNode(rawText.slice(last, m.index)));
      }
      const sp = document.createElement('span');
      if (m[1] !== undefined) {
        sp.className = m[2] ? 'syn-k' : 'syn-s';
        sp.textContent = m[1];
        container.appendChild(sp);
        if (m[2]) container.appendChild(document.createTextNode(m[2]));
      } else if (m[3] !== undefined) {
        sp.className = 'syn-b';
        sp.textContent = m[3];
        container.appendChild(sp);
      } else if (m[4] !== undefined) {
        sp.className = 'syn-z';
        sp.textContent = m[4];
        container.appendChild(sp);
      } else if (m[5] !== undefined) {
        sp.className = 'syn-n';
        sp.textContent = m[5];
        container.appendChild(sp);
      }
      last = tokenRe.lastIndex;
    }
    if (last < rawText.length) {
      container.appendChild(document.createTextNode(rawText.slice(last)));
    }
  }

  function appendInlineStringDiff(container, leftStr, rightStr, isLeft) {
    const a = JSON.stringify(leftStr);
    const b = JSON.stringify(rightStr);
    let p = 0;
    const minLen = Math.min(a.length, b.length);
    while (p < minLen && a[p] === b[p]) p++;
    let s = 0;
    while (s < minLen - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
    const cur = isLeft ? a : b;
    const midEnd = cur.length - s;
    const pre = cur.slice(0, p);
    const mid = cur.slice(p, midEnd);
    const suf = cur.slice(midEnd);
    if (pre) container.appendChild(document.createTextNode(pre));
    if (mid) {
      const mk = document.createElement('mark');
      mk.className = isLeft ? 'hl-rem' : 'hl-add';
      mk.textContent = mid;
      container.appendChild(mk);
    }
    if (suf) container.appendChild(document.createTextNode(suf));
  }

  function buildSegmentedPath(pathStr) {
    const frag = document.createDocumentFragment();
    const parts = pathStr.split(/(\\[[^\\]]+\\]|\\.)/).filter(Boolean);
    const lastIdx = parts.length - 1;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const sp = document.createElement('span');
      if (part.startsWith('[') && part.endsWith(']')) {
        sp.className = 'path-seg-key';
        sp.textContent = part;
      } else if (part === '.') {
        sp.className = 'path-seg-parent';
        sp.textContent = '.';
      } else if (i === lastIdx) {
        sp.className = 'path-seg-leaf';
        sp.textContent = part;
      } else {
        sp.className = 'path-seg-parent';
        sp.textContent = part;
      }
      frag.appendChild(sp);
    }
    return frag;
  }

  function getIgnoreTokenForPath(pathStr) {
    const normalized = pathStr.replace(/\\[[^\\]]+\\]/g, '[*]');
    const cleanLeaf = normalized.split('.').pop() || normalized;
    return VOLATILE_SET.has(cleanLeaf) ? cleanLeaf : normalized;
  }

  function addIgnoreRuleAndReDiff(rule) {
    const cur = el('inpIgnore').value.split(',').map(s => s.trim()).filter(Boolean);
    if (!cur.includes(rule)) cur.push(rule);
    el('inpIgnore').value = cur.join(', ');
    showToast('Ignored ' + rule);
    requestDiff();
  }

  function getOptionsFromUI() {
    const ignorePatterns = el('inpIgnore').value
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    return {
      ignoreVolatile: el('chkVolatile').checked,
      smartArrayMatch: el('chkSmartArray').checked,
      coercePrimitives: el('chkCoerce').checked,
      ignorePatterns,
      forcedArrayKey: el('inpArrayKey').value.trim() || undefined
    };
  }

  function requestDiff() {
    vscode.postMessage({
      type: 'runDiff',
      leftText: el('txtLeft').value,
      rightText: el('txtRight').value,
      leftLabel: state.leftLabel,
      rightLabel: state.rightLabel,
      options: getOptionsFromUI()
    });
  }

  function renderEntries() {
    const area = el('contentArea');
    area.textContent = '';

    if (state.error) {
      el('errorBox').textContent = state.error;
      el('errorBox').classList.add('show');
      return;
    }
    el('errorBox').classList.remove('show');

    const s = state.summary;
    el('pillAll').textContent = 'All (' + s.totalChanges + ')';
    el('pillMod').textContent = 'Modified (' + s.modified + ')';
    el('pillAdd').textContent = 'Added (' + s.added + ')';
    el('pillRem').textContent = 'Removed (' + s.removed + ')';
    el('pillTyp').textContent = 'Type (' + s.typeChanged + ')';
    el('elapsedPill').textContent = s.elapsedMs + ' ms';
    const rb = el('restoreIgnoredBtn');
    if (s.ignoredCount > 0) {
      rb.textContent = '↩ ' + s.ignoredCount + ' hidden · Show all';
      rb.classList.add('show');
    } else {
      rb.classList.remove('show');
    }

    const volHits = !el('chkVolatile').checked
      ? state.entries.filter(item => {
          const leaf = item.path.replace(/\\[[^\\]]+\\]/g, '').split('.').pop() || '';
          return VOLATILE_SET.has(leaf);
        }).length
      : 0;
    const vb = el('volatileBanner');
    if (volHits > 0) {
      vb.textContent = '✨ Hide ' + volHits + ' volatile field' + (volHits > 1 ? 's' : '');
      vb.classList.add('show');
    } else {
      vb.classList.remove('show');
    }

    if (s.identical) {
      const box = document.createElement('div');
      box.className = 'empty-state';
      const b = document.createElement('div');
      b.className = 'ok-badge';
      b.textContent = '✓ Semantically Identical';
      const p = document.createElement('div');
      p.style.color = 'var(--muted)';
      p.textContent = s.ignoredCount > 0
        ? '0 meaningful differences found after normalizing key order & ignoring ' + s.ignoredCount + ' filtered path(s).'
        : '0 meaningful differences found (key order & formatting differences ignored).';
      box.appendChild(b);
      box.appendChild(p);
      area.appendChild(box);
      return;
    }

    const q = state.search.toLowerCase();
    const filtered = state.entries.filter(item => {
      if (state.filter !== 'all' && item.kind !== state.filter) return false;
      if (!q) return true;
      const hay = (item.path + ' ' + item.jsonPath + ' ' + formatVal(item.leftValue) + ' ' + formatVal(item.rightValue)).toLowerCase();
      return hay.includes(q);
    });

    if (filtered.length === 0) {
      const box = document.createElement('div');
      box.className = 'empty-state';
      box.textContent = 'No differences match your current filter.';
      area.appendChild(box);
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const htr = document.createElement('tr');
    const cols = [
      { label: 'Kind', cls: 'col-kind' },
      { label: 'Semantic Path', cls: 'col-path' },
      { label: state.leftLabel, cls: 'col-val' },
      { label: state.rightLabel, cls: 'col-val' }
    ];
    for (const c of cols) {
      const th = document.createElement('th');
      th.className = c.cls;
      th.textContent = c.label;
      htr.appendChild(th);
    }
    thead.appendChild(htr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    const limit = Math.min(filtered.length, 500);
    for (let i = 0; i < limit; i++) {
      const item = filtered[i];
      const tr = document.createElement('tr');

      // Kind
      const tdKind = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = 'badge ' + item.kind;
      badge.textContent = item.kind === 'type_changed' ? 'TYPE' : item.kind;
      tdKind.appendChild(badge);
      tr.appendChild(tdKind);

      // Path (segmented highlight + hover-reveal Copy & Ignore)
      const tdPath = document.createElement('td');
      tdPath.className = 'path-cell';
      const pText = document.createElement('div');
      pText.appendChild(buildSegmentedPath(item.path));
      tdPath.appendChild(pText);

      const meta = document.createElement('div');
      meta.className = 'row-actions';
      if (item.matchedBy) {
        const tag = document.createElement('span');
        tag.className = 'mini-tag';
        tag.textContent = 'matched by ' + item.matchedBy;
        meta.appendChild(tag);
      }
      const cpBtn = document.createElement('button');
      cpBtn.className = 'copy-btn';
      cpBtn.textContent = 'Copy Path';
      cpBtn.addEventListener('click', () => {
        vscode.postMessage({ type: 'copyText', text: item.jsonPath, label: 'JSONPath' });
        showToast('Copied ' + item.jsonPath);
      });
      meta.appendChild(cpBtn);

      const ignRule = getIgnoreTokenForPath(item.path);
      const ignBtn = document.createElement('button');
      ignBtn.className = 'copy-btn ignore-btn';
      ignBtn.textContent = '⊘ Ignore';
      ignBtn.title = 'Ignore ' + ignRule;
      ignBtn.addEventListener('click', () => addIgnoreRuleAndReDiff(ignRule));
      meta.appendChild(ignBtn);

      tdPath.appendChild(meta);
      tr.appendChild(tdPath);

      const isStrMod = item.kind === 'modified' && typeof item.leftValue === 'string' && typeof item.rightValue === 'string';

      // Left Value
      const tdL = document.createElement('td');
      if (item.kind === 'type_changed') {
        const tn = document.createElement('div');
        tn.className = 'type-note';
        tn.textContent = 'type: ' + item.leftType;
        tdL.appendChild(tn);
      }
      const preL = document.createElement('pre');
      preL.className = 'val' + (item.kind === 'removed' || item.kind === 'modified' || item.kind === 'type_changed' ? ' left-hit' : '');
      if (isStrMod) {
        appendInlineStringDiff(preL, item.leftValue, item.rightValue, true);
      } else {
        appendJsonHighlighted(preL, formatVal(item.leftValue));
      }
      tdL.appendChild(preL);
      tr.appendChild(tdL);

      // Right Value
      const tdR = document.createElement('td');
      if (item.kind === 'type_changed') {
        const tn = document.createElement('div');
        tn.className = 'type-note';
        tn.textContent = 'type: ' + item.rightType;
        tdR.appendChild(tn);
      }
      const preR = document.createElement('pre');
      preR.className = 'val' + (item.kind === 'added' || item.kind === 'modified' || item.kind === 'type_changed' ? ' right-hit' : '');
      if (isStrMod) {
        appendInlineStringDiff(preR, item.leftValue, item.rightValue, false);
      } else {
        appendJsonHighlighted(preR, formatVal(item.rightValue));
      }
      tdR.appendChild(preR);
      tr.appendChild(tdR);

      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    area.appendChild(wrap);

    if (filtered.length > limit) {
      const note = document.createElement('div');
      note.style.cssText = 'margin-top:8px;color:var(--muted);font-size:12px;';
      note.textContent = 'Showing first ' + limit + ' of ' + filtered.length + ' changes. Use the filter bar or ignore rules to narrow down.';
      area.appendChild(note);
    }
  }

  // Event bindings
  let debounceTimer = null;
  function scheduleDiff() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(requestDiff, 240);
  }
  el('txtLeft').addEventListener('input', scheduleDiff);
  el('txtRight').addEventListener('input', scheduleDiff);

  function tryPrettyFormat(textareaId) {
    const box = el(textareaId);
    try {
      const parsed = JSON.parse(box.value);
      box.value = JSON.stringify(parsed, null, 2);
      showToast('Formatted JSON');
      requestDiff();
    } catch {
      showToast('Only strict JSON can be auto-formatted');
    }
  }
  el('btnFmtLeft').addEventListener('click', () => tryPrettyFormat('txtLeft'));
  el('btnFmtRight').addEventListener('click', () => tryPrettyFormat('txtRight'));
  el('btnClrLeft').addEventListener('click', () => { el('txtLeft').value = ''; requestDiff(); });
  el('btnClrRight').addEventListener('click', () => { el('txtRight').value = ''; requestDiff(); });

  el('volatileBanner').addEventListener('click', () => {
    el('chkVolatile').checked = true;
    showToast('Volatile fields hidden');
    requestDiff();
  });

  el('restoreIgnoredBtn').addEventListener('click', () => {
    el('chkVolatile').checked = false;
    el('inpIgnore').value = '';
    showToast('Showing all fields');
    requestDiff();
  });

  el('btnToggleInputs').addEventListener('click', () => {
    el('scratchpad').classList.toggle('open');
  });
  el('btnReRun').addEventListener('click', requestDiff);
  el('chkVolatile').addEventListener('change', requestDiff);
  el('chkSmartArray').addEventListener('change', requestDiff);
  el('chkCoerce').addEventListener('change', requestDiff);
  el('inpIgnore').addEventListener('keydown', (e) => { if (e.key === 'Enter') requestDiff(); });
  el('inpArrayKey').addEventListener('keydown', (e) => { if (e.key === 'Enter') requestDiff(); });

  el('btnSwap').addEventListener('click', () => {
    const tmpT = el('txtLeft').value;
    el('txtLeft').value = el('txtRight').value;
    el('txtRight').value = tmpT;
    const tmpL = state.leftLabel;
    state.leftLabel = state.rightLabel;
    state.rightLabel = tmpL;
    requestDiff();
  });

  el('btnCopyMd').addEventListener('click', () => {
    vscode.postMessage({ type: 'copyMarkdown' });
    showToast('Copied AI-Ready Markdown Diff!');
  });

  el('btnCanonical').addEventListener('click', () => {
    vscode.postMessage({ type: 'openCanonicalDiff' });
  });

  el('filterPills').addEventListener('click', (e) => {
    const btn = e.target.closest('button.pill');
    if (!btn) return;
    state.filter = btn.getAttribute('data-filter') || 'all';
    document.querySelectorAll('#filterPills button.pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    renderEntries();
  });

  el('inpSearch').addEventListener('input', (e) => {
    state.search = e.target.value || '';
    renderEntries();
  });

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || msg.type !== 'diffResult') return;
    state.leftLabel = msg.leftLabel;
    state.rightLabel = msg.rightLabel;
    state.leftFormat = msg.leftFormat || 'auto';
    state.rightFormat = msg.rightFormat || 'auto';
    state.entries = msg.entries || [];
    state.summary = msg.summary || state.summary;
    state.error = msg.error || null;
    if (typeof msg.leftText === 'string') el('txtLeft').value = msg.leftText;
    if (typeof msg.rightText === 'string') el('txtRight').value = msg.rightText;
    if (msg.openScratchpad) el('scratchpad').classList.add('open');

    el('leftFmt').textContent = state.leftFormat;
    el('rightFmt').textContent = state.rightFormat;
    el('labelsDisplay').textContent = state.leftLabel + '  ↔  ' + state.rightLabel;
    el('leftPaneLabel').textContent = state.leftLabel;
    el('rightPaneLabel').textContent = state.rightLabel;
    renderEntries();
  });

  vscode.postMessage({ type: 'ready' });
})();
</script>
</body>
</html>`;
}
