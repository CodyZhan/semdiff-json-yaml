# SemDiff — Semantic JSON, YAML & JSONL Diff

**Stop fighting noisy line-by-line diffs when comparing API payloads, AI/LLM outputs, `package.json`, `tsconfig.json`, Kubernetes YAML, or `.jsonl` datasets.**

SemDiff runs **100% locally and offline** inside VS Code, Cursor, Windsurf, and any Open VSX IDE — zero cloud uploads, zero login walls, zero telemetry.

![SemDiff Semantic JSON/YAML/JSONL Diff Screenshot](media/demo.png)

---

## Why SemDiff?

Standard text diff breaks the moment an API or AI coding agent reorders keys, formats a minified payload, or inserts one element at the top of an array.

- **Key-Order Independent**: Reordered keys and formatting differences produce **0 false noise**.
- **JSON + JSONC + YAML + JSONL**: Native support for comments & trailing commas (`tsconfig.json`, `settings.json`), YAML configs, and line-delimited JSONL logs/evals — even cross-format (YAML vs JSON)!
- **Smart Array Alignment (by `id`, `name`, `key`, `path`, or custom field)**: Inserting an item at index `0` no longer turns the entire remaining array red.
- **One-Click Volatile Field Filtering**: Ignore `timestamp`, `created_at`, `request_id`, `trace_id`, `uuid`, `etag`, or custom glob/regex paths like `**.latency_ms`.
- **Native Sorted Side-by-Side Diff**: One click opens VS Code's built-in diff view on key-sorted canonical output.
- **AI-Ready Markdown Diff Export**: Copy a compact, exact Markdown summary of semantic changes to paste directly into your AI assistant or PR review.

---

## Zero-Friction Entry Points

1. **Explorer Context Menu**: Select 2 files → right-click → **SemDiff: Semantic Diff Selected Files**
2. **Compare with Clipboard**: Right-click any `.json` / `.jsonc` / `.yaml` / `.yml` / `.jsonl` file → **SemDiff: Semantic Diff with Clipboard** (replaces pasting sensitive payloads into online diff websites)
3. **Compare with Git HEAD**: Click the Git compare icon in the editor title bar → **SemDiff: Semantic Diff with Git HEAD** (instantly see what an AI agent actually changed semantically)
4. **Offline Diff Scratchpad**: Command Palette → **SemDiff: Open Offline Diff Scratchpad**

---

## Configuration

- `semdiff.defaultIgnoreFields`: Customize field names ignored by the *Ignore Volatile Fields* toggle.
- `semdiff.preferredArrayKeyFields`: Customize candidate fields used to semantically align array objects.

---

## Free, Private & Indie-Built

SemDiff is completely free to use with no paywalls or nags. If it saves you time while debugging APIs, configs, or AI agent edits, a star, review, or coffee is always appreciated!
