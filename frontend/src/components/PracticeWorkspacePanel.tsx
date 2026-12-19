import { useEffect, useState, type FormEvent } from "react";
import { Lock, Play, ShieldAlert, Sparkles } from "lucide-react";
import { parseProblemUrl } from "../api/platforms";
import { checkPreSubmitRisk, type PreSubmitCheckResponse } from "../api/prevention";
import { syncCaptureSubmission } from "../api/submissions";
import type {
  PlatformId,
  SubmissionLanguage,
  SubmissionVerdict,
  SyncCaptureResponse,
} from "../types/submissions";

const DRAFT_STORAGE_KEY = "foresight_practice_workspace_draft_v1";

interface WorkspaceDraft {
  problemUrl: string;
  platform: PlatformId;
  externalId: string;
  title: string;
  language: SubmissionLanguage;
  verdict: SubmissionVerdict;
  code: string;
  isContestMode: boolean;
}

function generateClientUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ws-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function loadDraft(initialPlatform?: PlatformId): WorkspaceDraft {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceDraft>;
      return {
        problemUrl: parsed.problemUrl ?? "",
        platform: parsed.platform ?? initialPlatform ?? "leetcode",
        externalId: parsed.externalId ?? "",
        title: parsed.title ?? "",
        language: parsed.language ?? "cpp",
        verdict: parsed.verdict ?? "WA",
        code:
          parsed.code ??
          "#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    // Draft saved automatically in your browser\n    return 0;\n}\n",
        isContestMode: Boolean(parsed.isContestMode),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    problemUrl: "",
    platform: initialPlatform ?? "leetcode",
    externalId: "",
    title: "",
    language: "cpp",
    verdict: "WA",
    code:
      "#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    // Draft saved automatically in your browser\n    return 0;\n}\n",
    isContestMode: false,
  };
}

interface PracticeWorkspacePanelProps {
  initialPlatform?: PlatformId;
  onCaptured: (result: SyncCaptureResponse) => Promise<void> | void;
  onError: (message: string) => void;
}

export function PracticeWorkspacePanel({
  initialPlatform,
  onCaptured,
  onError,
}: PracticeWorkspacePanelProps) {
  const [draft, setDraft] = useState<WorkspaceDraft>(() => loadDraft(initialPlatform));
  const [runtimeInput, setRuntimeInput] = useState("");
  const [memoryInput, setMemoryInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [checkingRisk, setCheckingRisk] = useState(false);
  const [riskResult, setRiskResult] = useState<PreSubmitCheckResponse | null>(null);
  const [lastResult, setLastResult] = useState<SyncCaptureResponse | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Ignore quota errors
    }
  }, [draft]);

  async function handleParseUrl() {
    if (!draft.problemUrl.trim()) return;
    try {
      const parsed = await parseProblemUrl(draft.problemUrl.trim());
      setDraft((prev) => ({
        ...prev,
        platform: parsed.platform,
        externalId: parsed.external_id || prev.externalId,
        title: prev.title || parsed.title_hint || "",
      }));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not parse problem URL.");
    }
  }

  async function handleCheckRisks() {
    if (draft.isContestMode) {
      setRiskResult(null);
      return;
    }
    setCheckingRisk(true);
    try {
      const res = await checkPreSubmitRisk({
        source_code: draft.code,
        language: draft.language,
        is_contest_active: draft.isContestMode,
      });
      setRiskResult(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Pre-submit risk check failed.");
    } finally {
      setCheckingRisk(false);
    }
  }

  async function handleCapture(event: FormEvent) {
    event.preventDefault();
    if (!draft.code.trim()) {
      onError("Write or paste your code before capturing an attempt.");
      return;
    }

    setSaving(true);
    try {
      const response = await syncCaptureSubmission({
        client_submission_uuid: generateClientUuid(),
        import_source: "workspace",
        platform: draft.platform,
        problem_url: draft.problemUrl.trim() || undefined,
        external_id: draft.externalId.trim() || undefined,
        title: draft.title.trim() || undefined,
        language: draft.language,
        verdict: draft.verdict,
        runtime_ms: runtimeInput === "" ? null : Number(runtimeInput),
        memory_kb: memoryInput === "" ? null : Number(memoryInput),
        is_contest_submission: draft.isContestMode,
        source_code: draft.code,
        auto_analyze: !draft.isContestMode,
      });
      setLastResult(response);
      await onCaptured(response);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to capture workspace attempt.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="aurora-card aurora-enter p-5 sm:p-6 space-y-4"
      aria-label="Foresight Practice Workspace"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-semibold flex items-center gap-2">
            <Sparkles className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
            <span>Foresight Practice Workspace (Auto-Saved &amp; Auto-Analyzed)</span>
          </h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
            Code locally here when solving LeetCode, GfG, or HackerRank problems. Drafts persist
            automatically; pick your verdict after running and save to trigger analysis &amp;
            evolution tracking.
          </p>
        </div>

        <label
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs cursor-pointer select-none"
          style={{
            borderColor: draft.isContestMode
              ? "rgba(235, 190, 125, 0.48)"
              : "var(--border-subtle)",
            backgroundColor: draft.isContestMode
              ? "rgba(235, 190, 125, 0.10)"
              : "var(--bg-elevated)",
            color: draft.isContestMode ? "var(--color-warning)" : "var(--text-secondary)",
          }}
        >
          <input
            type="checkbox"
            checked={draft.isContestMode}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, isContestMode: e.target.checked }))
            }
          />
          <Lock className="w-3.5 h-3.5" />
          <span>Live Contest Mode</span>
        </label>
      </div>

      {draft.isContestMode && (
        <div
          className="rounded-xl border px-3.5 py-2.5 text-xs"
          style={{
            borderColor: "rgba(235, 190, 125, 0.35)",
            backgroundColor: "rgba(235, 190, 125, 0.08)",
            color: "var(--color-warning)",
          }}
        >
          Fair-play lockout active: submissions are recorded, while automated static hints and
          diagnostic findings stay disabled during live contests.
        </div>
      )}

      <form onSubmit={(e) => void handleCapture(e)} className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <input
            type="url"
            placeholder="Problem URL (e.g. https://leetcode.com/problems/two-sum/)"
            value={draft.problemUrl}
            onChange={(e) => setDraft((prev) => ({ ...prev, problemUrl: e.target.value }))}
            className="aurora-input flex-1 min-w-56 px-3.5 py-2 text-xs"
          />
          <button
            type="button"
            onClick={() => void handleParseUrl()}
            className="aurora-btn-secondary px-3.5 py-2 text-xs"
          >
            Parse URL
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <select
            aria-label="Workspace platform"
            value={draft.platform}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, platform: e.target.value as PlatformId }))
            }
            className="aurora-input px-3 py-2 text-xs"
          >
            <option value="leetcode">LeetCode</option>
            <option value="codeforces">Codeforces</option>
            <option value="geeksforgeeks">GeeksforGeeks</option>
            <option value="hackerrank">HackerRank</option>
            <option value="codechef">CodeChef</option>
            <option value="atcoder">AtCoder</option>
            <option value="other">Other</option>
          </select>

          <input
            type="text"
            placeholder="Problem ID (e.g. two-sum)"
            value={draft.externalId}
            onChange={(e) => setDraft((prev) => ({ ...prev, externalId: e.target.value }))}
            className="aurora-input px-3 py-2 text-xs"
          />

          <input
            type="text"
            placeholder="Problem Title"
            value={draft.title}
            onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
            className="aurora-input px-3 py-2 text-xs"
          />

          <select
            aria-label="Workspace language"
            value={draft.language}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                language: e.target.value as SubmissionLanguage,
              }))
            }
            className="aurora-input px-3 py-2 text-xs"
          >
            <option value="cpp">C++</option>
            <option value="python">Python</option>
            <option value="java">Java</option>
            <option value="javascript">JavaScript</option>
          </select>

          <select
            aria-label="Workspace verdict"
            value={draft.verdict}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, verdict: e.target.value as SubmissionVerdict }))
            }
            className="aurora-input px-3 py-2 text-xs"
          >
            <option value="WA">WA (Wrong Answer)</option>
            <option value="AC">AC (Accepted)</option>
            <option value="TLE">TLE (Time Limit)</option>
            <option value="MLE">MLE (Memory Limit)</option>
            <option value="RE">RE (Runtime Error)</option>
            <option value="CE">CE (Compile Error)</option>
          </select>
        </div>

        <textarea
          aria-label="Workspace source code"
          rows={10}
          value={draft.code}
          onChange={(e) => setDraft((prev) => ({ ...prev, code: e.target.value }))}
          className="aurora-input w-full p-4 text-xs font-mono leading-relaxed"
          style={{ backgroundColor: "var(--bg-code)" }}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={0}
              placeholder="Runtime ms (optional)"
              value={runtimeInput}
              onChange={(e) => setRuntimeInput(e.target.value)}
              className="aurora-input w-40 px-3 py-1.5 text-xs"
            />
            <input
              type="number"
              min={0}
              placeholder="Memory KB (optional)"
              value={memoryInput}
              onChange={(e) => setMemoryInput(e.target.value)}
              className="aurora-input w-40 px-3 py-1.5 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!draft.isContestMode && (
              <button
                type="button"
                disabled={checkingRisk}
                onClick={() => void handleCheckRisks()}
                className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-60"
              >
                <ShieldAlert className="w-3.5 h-3.5" style={{ color: "var(--accent-peach)" }} />
                <span>{checkingRisk ? "Checking..." : "Check Risks"}</span>
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="aurora-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-60"
            >
              <Play className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? "Capturing..."
                  : draft.isContestMode
                    ? "Record Contest Attempt"
                    : "Capture Attempt & Auto-Analyze"}
              </span>
            </button>
          </div>
        </div>
      </form>

      {riskResult && !draft.isContestMode && (
        <div
          className="rounded-lg border px-4 py-3 text-xs space-y-2"
          aria-label="Pre-Submit Risk Alerts"
          style={{
            borderColor:
              riskResult.risk_level === "high"
                ? "var(--color-error-border)"
                : riskResult.risk_level === "moderate"
                  ? "var(--color-warning-border)"
                  : "var(--color-success-border)",
            backgroundColor:
              riskResult.risk_level === "high"
                ? "var(--color-error-soft)"
                : riskResult.risk_level === "moderate"
                  ? "var(--color-warning-soft)"
                  : "var(--color-success-soft)",
          }}
        >
          <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.08em]">
            <span>Pre-submit risk: {riskResult.risk_level}</span>
            <span style={{ color: "var(--text-muted)" }}>
              {riskResult.alert_count} alert(s) · advisory only
            </span>
          </div>
          {riskResult.alerts.length === 0 ? (
            <p style={{ color: "var(--color-success)" }}>
              No recurring mistake patterns matched this draft.
            </p>
          ) : (
            <ul className="space-y-1.5" style={{ color: "var(--text-primary)" }}>
              {riskResult.alerts.slice(0, 4).map((alert, i) => (
                <li key={i} className="leading-relaxed">
                  <span>{alert.message}</span>
                  {alert.checklist_tip && (
                    <span className="block text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                      Check: {alert.checklist_tip}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {lastResult && (
        <div
          className="rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
          style={{
            borderColor: "rgba(175, 201, 153, 0.32)",
            backgroundColor: "rgba(175, 201, 153, 0.08)",
            color: "var(--color-success)",
          }}
        >
          <span>
            Captured Attempt #{lastResult.submission.attempt_sequence} ({lastResult.submission.verdict}
            )
            {lastResult.contest_lockout_active
              ? " — analysis held (live contest mode)"
              : ` — ${lastResult.findings.length} finding(s) recorded`}
          </span>
          {lastResult.analysis && (
            <span className="font-mono">
              {lastResult.analysis.estimated_time_complexity} /{" "}
              {lastResult.analysis.estimated_space_complexity}
            </span>
          )}
        </div>
      )}
    </section>
  );
}
