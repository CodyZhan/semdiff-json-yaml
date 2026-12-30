import * as vscode from 'vscode';
import * as path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { CANONICAL_SCHEME, CanonicalContentProvider, SemDiffPanel } from './webview/panel';

const execFileAsync = promisify(execFile);

async function readUriText(uri: vscode.Uri): Promise<string> {
  const bytes = await vscode.workspace.fs.readFile(uri);
  return Buffer.from(bytes).toString('utf8');
}

async function getGitHeadContent(fileUri: vscode.Uri): Promise<{ ok: true; text: string; relPath: string } | { ok: false; error: string }> {
  const fsPath = fileUri.fsPath;
  const dir = path.dirname(fsPath);
  try {
    const { stdout: topLevelRaw } = await execFileAsync('git', ['rev-parse', '--show-toplevel'], {
      cwd: dir,
      maxBuffer: 1024 * 1024,
    });
    const repoRoot = topLevelRaw.trim();
    const relPath = path.relative(repoRoot, fsPath).split(path.sep).join('/');
    const { stdout: content } = await execFileAsync('git', ['show', `HEAD:${relPath}`], {
      cwd: repoRoot,
      maxBuffer: 25 * 1024 * 1024,
    });
    return { ok: true, text: content, relPath };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const canonicalProvider = new CanonicalContentProvider();
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(CANONICAL_SCHEME, canonicalProvider)
  );

  // 1. Compare 2 selected files in Explorer
  context.subscriptions.push(
    vscode.commands.registerCommand(
      'semdiff.compareSelected',
      async (clickedUri?: vscode.Uri, selectedUris?: vscode.Uri[]) => {
        let uris = selectedUris && selectedUris.length >= 2 ? selectedUris.slice(0, 2) : [];

        if (uris.length < 2) {
          const first = clickedUri ?? vscode.window.activeTextEditor?.document.uri;
          const picked = await vscode.window.showOpenDialog({
            canSelectMany: !first,
            openLabel: first ? 'Select Second File to Semantic Diff' : 'Select Two Files to Semantic Diff',
            filters: {
              'Structured Files': ['json', 'jsonc', 'yaml', 'yml', 'jsonl', 'ndjson'],
              'All Files': ['*'],
            },
          });
          if (!picked || picked.length === 0) {
            return;
          }
          if (first) {
            uris = [first, picked[0]];
          } else if (picked.length >= 2) {
            uris = [picked[0], picked[1]];
          } else {
            vscode.window.showInformationMessage('SemDiff: Please select 2 files to compare.');
            return;
          }
        }

        try {
          const [leftText, rightText] = await Promise.all([readUriText(uris[0]), readUriText(uris[1])]);
          SemDiffPanel.createOrShow(
            {
              leftLabel: path.basename(uris[0].fsPath),
              rightLabel: path.basename(uris[1].fsPath),
              leftText,
              rightText,
              leftFilename: uris[0].fsPath,
              rightFilename: uris[1].fsPath,
            },
            canonicalProvider
          );
        } catch (err) {
          vscode.window.showErrorMessage(`SemDiff: Failed to read selected files (${String(err)})`);
        }
      }
    )
  );

  // 2. Compare active/clicked file with Clipboard
  context.subscriptions.push(
    vscode.commands.registerCommand('semdiff.compareWithClipboard', async (uri?: vscode.Uri) => {
      const targetUri = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!targetUri) {
        vscode.window.showInformationMessage('SemDiff: Open or right-click a JSON/YAML/JSONL file first.');
        return;
      }
      const clipText = await vscode.env.clipboard.readText();
      if (!clipText.trim()) {
        vscode.window.showInformationMessage('SemDiff: Your clipboard is empty.');
        return;
      }
      let fileText: string;
      if (!uri && vscode.window.activeTextEditor) {
        fileText = vscode.window.activeTextEditor.document.getText();
      } else {
        fileText = await readUriText(targetUri);
      }

      SemDiffPanel.createOrShow(
        {
          leftLabel: path.basename(targetUri.fsPath),
          rightLabel: 'Clipboard',
          leftText: fileText,
          rightText: clipText,
          leftFilename: targetUri.fsPath,
        },
        canonicalProvider
      );
    })
  );

  // 3. Compare active file with Git HEAD
  context.subscriptions.push(
    vscode.commands.registerCommand('semdiff.compareWithGitHead', async (uri?: vscode.Uri) => {
      const editor = vscode.window.activeTextEditor;
      const targetUri = uri ?? editor?.document.uri;
      if (!targetUri || targetUri.scheme !== 'file') {
        vscode.window.showInformationMessage('SemDiff: Save the file in a Git repository first.');
        return;
      }

      const head = await getGitHeadContent(targetUri);
      if (!head.ok) {
        vscode.window.showWarningMessage(
          `SemDiff: Could not load Git HEAD version for ${path.basename(targetUri.fsPath)}. Is this file committed in Git?`
        );
        return;
      }

      const workingText =
        editor && editor.document.uri.toString() === targetUri.toString()
          ? editor.document.getText()
          : await readUriText(targetUri);

      SemDiffPanel.createOrShow(
        {
          leftLabel: `HEAD:${path.basename(targetUri.fsPath)}`,
          rightLabel: `Working:${path.basename(targetUri.fsPath)}`,
          leftText: head.text,
          rightText: workingText,
          leftFilename: targetUri.fsPath,
          rightFilename: targetUri.fsPath,
        },
        canonicalProvider
      );
    })
  );

  // 4. Compare Active File With Another File
  context.subscriptions.push(
    vscode.commands.registerCommand('semdiff.compareActiveWithFile', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showInformationMessage('SemDiff: Open a JSON/YAML/JSONL file first.');
        return;
      }
      const picked = await vscode.window.showOpenDialog({
        canSelectMany: false,
        openLabel: 'Compare Semantically With',
        filters: {
          'Structured Files': ['json', 'jsonc', 'yaml', 'yml', 'jsonl', 'ndjson'],
          'All Files': ['*'],
        },
      });
      if (!picked || picked.length === 0) {
        return;
      }
      const rightText = await readUriText(picked[0]);
      SemDiffPanel.createOrShow(
        {
          leftLabel: path.basename(editor.document.uri.fsPath || 'Active Editor'),
          rightLabel: path.basename(picked[0].fsPath),
          leftText: editor.document.getText(),
          rightText,
          leftFilename: editor.document.uri.fsPath,
          rightFilename: picked[0].fsPath,
        },
        canonicalProvider
      );
    })
  );

  // 5. Open Offline Diff Scratchpad (paste Left & Right JSON/YAML/JSONL locally)
  context.subscriptions.push(
    vscode.commands.registerCommand('semdiff.openScratchpad', () => {
      const sampleLeft = JSON.stringify(
        {
          model: 'claude-sonnet',
          request_id: 'req-001',
          timestamp: 1735540000,
          tools: [
            { id: 'search', enabled: true, timeout: 30 },
            { id: 'fetch', enabled: true, timeout: 10 },
          ],
        },
        null,
        2
      );
      const sampleRight = JSON.stringify(
        {
          timestamp: 1735549999,
          tools: [
            { id: 'lint', enabled: true, timeout: 15 },
            { id: 'fetch', enabled: true, timeout: 10 },
            { id: 'search', enabled: true, timeout: 60 },
          ],
          model: 'claude-sonnet',
          request_id: 'req-999',
        },
        null,
        2
      );
      SemDiffPanel.createOrShow(
        {
          leftLabel: 'Left Paste',
          rightLabel: 'Right Paste',
          leftText: sampleLeft,
          rightText: sampleRight,
          openScratchpad: true,
        },
        canonicalProvider
      );
    })
  );
}

export function deactivate(): void {
  // nothing to clean up
}
