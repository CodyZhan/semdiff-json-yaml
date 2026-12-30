import * as vscode from 'vscode';
import { parseStructuredText, SupportedFormat } from '../core/parser';
import {
  semanticDiff,
  formatMarkdownDiff,
  DiffOptions,
  DiffResult,
  DEFAULT_VOLATILE_FIELDS,
  DEFAULT_ARRAY_KEY_FIELDS,
} from '../core/diffEngine';
import { buildWebviewHtml } from './html';

export const CANONICAL_SCHEME = 'semdiff-canonical';

export class CanonicalContentProvider implements vscode.TextDocumentContentProvider {
  private readonly store = new Map<string, string>();
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  public readonly onDidChange = this.emitter.event;

  public setContent(key: string, content: string): vscode.Uri {
    const uri = vscode.Uri.parse(`${CANONICAL_SCHEME}:/${encodeURIComponent(key)}.json`);
    this.store.set(uri.toString(), content);
    this.emitter.fire(uri);
    return uri;
  }

  public provideTextDocumentContent(uri: vscode.Uri): string {
    return this.store.get(uri.toString()) ?? '';
  }
}

export interface DiffLaunchPayload {
  leftLabel: string;
  rightLabel: string;
  leftText: string;
  rightText: string;
  leftFilename?: string;
  rightFilename?: string;
  openScratchpad?: boolean;
}

export class SemDiffPanel {
  private static currentPanel: SemDiffPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly canonicalProvider: CanonicalContentProvider;
  private lastPayload: DiffLaunchPayload;
  private lastResult: DiffResult | undefined;
  private isReady = false;
  private disposables: vscode.Disposable[] = [];

  public static createOrShow(
    payload: DiffLaunchPayload,
    canonicalProvider: CanonicalContentProvider
  ): void {
    const column = vscode.window.activeTextEditor?.viewColumn ?? vscode.ViewColumn.One;
    if (SemDiffPanel.currentPanel) {
      SemDiffPanel.currentPanel.panel.reveal(column);
      SemDiffPanel.currentPanel.updatePayload(payload);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'semdiffPanel',
      `SemDiff: ${payload.leftLabel} ↔ ${payload.rightLabel}`,
      column,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
      }
    );
    SemDiffPanel.currentPanel = new SemDiffPanel(panel, payload, canonicalProvider);
  }

  private constructor(
    panel: vscode.WebviewPanel,
    payload: DiffLaunchPayload,
    canonicalProvider: CanonicalContentProvider
  ) {
    this.panel = panel;
    this.lastPayload = payload;
    this.canonicalProvider = canonicalProvider;
    this.panel.webview.html = buildWebviewHtml();

    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
    this.panel.webview.onDidReceiveMessage(
      async (msg) => {
        if (!msg || typeof msg !== 'object') {
          return;
        }
        if (msg.type === 'ready') {
          this.isReady = true;
          this.computeAndPost(this.lastPayload, this.getDefaultOptions(), true);
        } else if (msg.type === 'runDiff') {
          this.lastPayload = {
            ...this.lastPayload,
            leftLabel: msg.leftLabel || this.lastPayload.leftLabel,
            rightLabel: msg.rightLabel || this.lastPayload.rightLabel,
            leftText: typeof msg.leftText === 'string' ? msg.leftText : this.lastPayload.leftText,
            rightText: typeof msg.rightText === 'string' ? msg.rightText : this.lastPayload.rightText,
            openScratchpad: false,
          };
          const mergedOpts: DiffOptions = {
            ...this.getDefaultOptions(),
            ...(msg.options || {}),
          };
          this.computeAndPost(this.lastPayload, mergedOpts, false);
        } else if (msg.type === 'copyText' && typeof msg.text === 'string') {
          await vscode.env.clipboard.writeText(msg.text);
        } else if (msg.type === 'copyMarkdown') {
          if (this.lastResult) {
            const md = formatMarkdownDiff(
              this.lastResult,
              this.lastPayload.leftLabel,
              this.lastPayload.rightLabel
            );
            await vscode.env.clipboard.writeText(md);
          }
        } else if (msg.type === 'openCanonicalDiff') {
          if (this.lastResult) {
            const leftUri = this.canonicalProvider.setContent(
              `left-${Date.now()}`,
              this.lastResult.canonicalLeft
            );
            const rightUri = this.canonicalProvider.setContent(
              `right-${Date.now()}`,
              this.lastResult.canonicalRight
            );
            await vscode.commands.executeCommand(
              'vscode.diff',
              leftUri,
              rightUri,
              `SemDiff Sorted: ${this.lastPayload.leftLabel} ↔ ${this.lastPayload.rightLabel}`
            );
          }
        }
      },
      null,
      this.disposables
    );
  }

  private getDefaultOptions(): DiffOptions {
    const cfg = vscode.workspace.getConfiguration('semdiff');
    return {
      ignoreVolatile: false,
      volatileFieldNames: cfg.get<string[]>('defaultIgnoreFields', DEFAULT_VOLATILE_FIELDS),
      preferredArrayKeyFields: cfg.get<string[]>('preferredArrayKeyFields', DEFAULT_ARRAY_KEY_FIELDS),
      smartArrayMatch: true,
      coercePrimitives: false,
    };
  }

  private updatePayload(payload: DiffLaunchPayload): void {
    this.lastPayload = payload;
    this.panel.title = `SemDiff: ${payload.leftLabel} ↔ ${payload.rightLabel}`;
    if (this.isReady) {
      this.computeAndPost(payload, this.getDefaultOptions(), true);
    }
  }

  private computeAndPost(payload: DiffLaunchPayload, options: DiffOptions, includeTexts: boolean): void {
    const leftParsed = parseStructuredText(
      payload.leftText,
      'auto' as SupportedFormat,
      payload.leftFilename
    );
    const rightParsed = parseStructuredText(
      payload.rightText,
      'auto' as SupportedFormat,
      payload.rightFilename
    );

    if (!leftParsed.ok || !rightParsed.ok) {
      const errors: string[] = [];
      if (!leftParsed.ok) {
        errors.push(`[Left: ${payload.leftLabel}] ${leftParsed.error}`);
      }
      if (!rightParsed.ok) {
        errors.push(`[Right: ${payload.rightLabel}] ${rightParsed.error}`);
      }
      this.lastResult = undefined;
      this.panel.webview.postMessage({
        type: 'diffResult',
        leftLabel: payload.leftLabel,
        rightLabel: payload.rightLabel,
        leftFormat: leftParsed.format,
        rightFormat: rightParsed.format,
        leftText: includeTexts ? payload.leftText : undefined,
        rightText: includeTexts ? payload.rightText : undefined,
        openScratchpad: payload.openScratchpad,
        error: errors.join('\n'),
        entries: [],
      });
      return;
    }

    const result = semanticDiff(leftParsed.data, rightParsed.data, options);
    this.lastResult = result;
    this.panel.webview.postMessage({
      type: 'diffResult',
      leftLabel: payload.leftLabel,
      rightLabel: payload.rightLabel,
      leftFormat: leftParsed.format,
      rightFormat: rightParsed.format,
      leftText: includeTexts ? payload.leftText : undefined,
      rightText: includeTexts ? payload.rightText : undefined,
      openScratchpad: payload.openScratchpad,
      error: null,
      entries: result.entries,
      summary: result.summary,
    });
  }

  public dispose(): void {
    SemDiffPanel.currentPanel = undefined;
    this.panel.dispose();
    while (this.disposables.length) {
      const d = this.disposables.pop();
      d?.dispose();
    }
  }
}
