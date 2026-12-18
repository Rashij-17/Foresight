import * as crypto from "node:crypto";
import * as path from "node:path";
import * as vscode from "vscode";

const ACCESS_SECRET_KEY = "foresight.accessToken";
const REFRESH_SECRET_KEY = "foresight.refreshToken";

interface ParsedHeader {
  problemUrl: string;
  isContest: boolean;
}

function parseCppHeader(sourceCode: string): ParsedHeader {
  const urlMatch = sourceCode.match(/^\s*\/\/\s*Problem:\s*(https?:\/\/\S+)/im);
  const contestMatch = sourceCode.match(/^\s*\/\/\s*Contest:\s*(true|1|yes)/im);
  return {
    problemUrl: urlMatch ? urlMatch[1].trim() : "",
    isContest: Boolean(contestMatch),
  };
}

function getApiBaseUrl(): string {
  const cfg = vscode.workspace.getConfiguration("foresight");
  return (cfg.get<string>("apiBaseUrl") || "http://127.0.0.1:8000").replace(/\/+$/, "");
}

export function activate(context: vscode.ExtensionContext): void {
  let paused = false;

  const statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusItem.command = "foresight.logAttempt";
  const updateStatusBar = () => {
    statusItem.text = paused ? "$(debug-pause) Foresight: Paused" : "$(sparkle) Foresight: Ready";
    statusItem.show();
  };
  updateStatusBar();
  context.subscriptions.push(statusItem);

  context.subscriptions.push(
    vscode.commands.registerCommand("foresight.togglePause", () => {
      paused = !paused;
      updateStatusBar();
      void vscode.window.showInformationMessage(
        paused ? "Foresight Companion sync paused." : "Foresight Companion sync resumed."
      );
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("foresight.signIn", async () => {
      const identifier = await vscode.window.showInputBox({
        prompt: "Foresight username or email",
        ignoreFocusOut: true,
      });
      if (!identifier) return;

      const password = await vscode.window.showInputBox({
        prompt: "Foresight password",
        password: true,
        ignoreFocusOut: true,
      });
      if (!password) return;

      const res = await fetch(`${getApiBaseUrl()}/api/auth/login/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        detail?: string;
        tokens?: { access?: string; refresh?: string };
      };
      if (!res.ok || !body.tokens?.access) {
        void vscode.window.showErrorMessage(body.detail || `Foresight login failed (${res.status}).`);
        return;
      }

      await context.secrets.store(ACCESS_SECRET_KEY, body.tokens.access);
      if (body.tokens.refresh) {
        await context.secrets.store(REFRESH_SECRET_KEY, body.tokens.refresh);
      }
      void vscode.window.showInformationMessage("Signed in to Foresight Companion.");
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("foresight.logAttempt", async () => {
      if (paused) {
        void vscode.window.showWarningMessage("Foresight sync is paused. Resume before logging.");
        return;
      }

      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showWarningMessage("Open a C++ file to snapshot and analyze.");
        return;
      }

      const token = await context.secrets.get(ACCESS_SECRET_KEY);
      if (!token) {
        void vscode.window.showWarningMessage("Run 'Foresight: Sign In' first.");
        return;
      }

      const sourceCode = editor.document.getText();
      if (!sourceCode.trim()) return;

      const header = parseCppHeader(sourceCode);
      let problemUrl = header.problemUrl;
      if (!problemUrl) {
        problemUrl =
          (await vscode.window.showInputBox({
            prompt: "Problem URL (e.g. https://leetcode.com/problems/two-sum/) or leave empty for filename",
            ignoreFocusOut: true,
          })) ?? "";
      }

      const verdictPick = await vscode.window.showQuickPick(
        [
          { label: "WA", description: "Wrong Answer" },
          { label: "TLE", description: "Time Limit Exceeded" },
          { label: "RE", description: "Runtime Error" },
          { label: "MLE", description: "Memory Limit Exceeded" },
          { label: "CE", description: "Compilation Error" },
          { label: "AC", description: "Accepted" },
        ],
        { placeHolder: "Select attempt verdict" }
      );
      if (!verdictPick) return;

      const fallbackTitle = path.basename(editor.document.fileName, path.extname(editor.document.fileName));
      const payload = {
        client_submission_uuid: crypto.randomUUID(),
        import_source: "vscode_companion",
        problem_url: problemUrl || undefined,
        title: problemUrl ? undefined : fallbackTitle,
        language: "cpp",
        verdict: verdictPick.label,
        is_contest_submission: header.isContest,
        source_code: sourceCode,
        auto_analyze: true,
      };

      const res = await fetch(`${getApiBaseUrl()}/api/submissions/sync-capture/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const body = (await res.json().catch(() => ({}))) as {
        detail?: string;
        contest_lockout_active?: boolean;
        findings?: Array<{ category_code: string }>;
      };
      if (!res.ok) {
        void vscode.window.showErrorMessage(body.detail || `Sync failed (${res.status}).`);
        return;
      }

      if (body.contest_lockout_active) {
        void vscode.window.showInformationMessage(
          "Foresight: Attempt saved (coding assistance disabled during live contest)."
        );
        return;
      }

      const count = body.findings?.length ?? 0;
      void vscode.window.showInformationMessage(
        `Foresight: Attempt (${verdictPick.label}) synced & analyzed (${count} finding(s)).`
      );
    })
  );
}

export function deactivate(): void {}
