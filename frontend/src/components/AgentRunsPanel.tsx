import { useCallback, useEffect, useState } from "react";
import { AlertCircle, ChevronDown, ChevronUp, Play } from "lucide-react";
import { fetchAgentRuns, triggerAgentRun } from "../api/agent";
import type { AgentRunItem } from "../types/agent";

const STEP_STATUS_COLOR: Record<string, string> = {
  ok: "var(--color-success)",
  skipped: "var(--text-muted)",
  degraded: "var(--color-warning)",
  error: "var(--color-error)",
};

export function AgentRunsPanel() {
  const [latest, setLatest] = useState<AgentRunItem | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRuns = useCallback(async () => {
    try {
      const res = await fetchAgentRuns();
      if (res && res.latest) {
        setLatest(res.latest);
      }
    } catch {
      // Quietly omit when unseeded or offline; explicit errors show on manual trigger
    }
  }, []);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  async function handleRunAgent() {
    setRunning(true);
    setError(null);
    try {
      const created = await triggerAgentRun({ trigger_type: "MANUAL_RERUN" });
      setLatest(created);
      setExpanded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run intelligence pipeline.");
    } finally {
      setRunning(false);
    }
  }

  const steps = Array.isArray(latest?.step_outputs) ? latest.step_outputs : [];

  return (
    <section
      className="py-10 fs-rule-top space-y-5"
      aria-label="Deterministic Intelligence Agent"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="fs-eyebrow">10-step deterministic pipeline · Zero LLM</p>
          <h2 className="text-[22px] md:text-[24px] font-medium tracking-[-0.03em]">
            Intelligence <em className="font-serif-accent font-normal">agent.</em>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {latest && steps.length > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="fs-btn-secondary min-h-[38px]"
            >
              <span>{expanded ? "Hide trace" : "Inspect trace"}</span>
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            disabled={running}
            onClick={() => void handleRunAgent()}
            className="fs-cta !py-2 !px-4 !text-xs !gap-2 min-h-[38px]"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{running ? "Running..." : "Run full analysis"}</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border p-3.5 flex items-start gap-2.5 text-xs"
          style={{
            borderColor: "var(--color-error-border)",
            backgroundColor: "var(--color-error-soft)",
            color: "var(--color-error)",
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {latest ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 pt-1">
            <div>
              <p className="fs-eyebrow">Latest run</p>
              <p
                className="text-[14px] font-medium uppercase mt-1"
                style={{
                  color:
                    latest.status === "completed"
                      ? "var(--color-success)"
                      : latest.status === "partial_failure"
                        ? "var(--color-warning)"
                        : "var(--color-error)",
                }}
              >
                #{latest.id} · {latest.status.replace(/_/g, " ")}
              </p>
            </div>
            <div>
              <p className="fs-eyebrow">30d recurrence</p>
              <p className="text-[14px] font-medium font-mono mt-1">
                {latest.summary?.recurrence_rate_30d != null
                  ? `${Math.round(latest.summary.recurrence_rate_30d * 100)}%`
                  : "—"}
              </p>
            </div>
            <div>
              <p className="fs-eyebrow">Recommendations</p>
              <p className="text-[14px] font-medium font-mono mt-1">
                {latest.summary?.recommendations_count ?? 0}
              </p>
            </div>
            <div>
              <p className="fs-eyebrow">Due revisions</p>
              <p className="text-[14px] font-medium font-mono mt-1" style={{ color: "var(--accent-peach)" }}>
                {latest.summary?.due_revisions ?? 0}
              </p>
            </div>
          </div>

          {expanded && steps.length > 0 && (
            <div
              className="fs-enter rounded-lg border divide-y"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-subtle)",
              }}
            >
              {steps.map((s, idx) => (
                <div
                  key={`${s.step}-${idx}`}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
                  style={{ borderColor: "var(--border-row)" }}
                >
                  <div className="flex items-center gap-3">
                    <span style={{ color: "var(--text-muted)" }}>
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span style={{ color: "var(--text-primary)" }}>{s.step}</span>
                    <span
                      className="uppercase text-[10px]"
                      style={{ color: STEP_STATUS_COLOR[s.status] ?? "var(--text-secondary)" }}
                    >
                      {s.status}
                    </span>
                  </div>
                  <span style={{ color: "var(--text-muted)" }}>{s.ms} ms</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          Run the deterministic pipeline to synchronize mistake fingerprints, Knowledge Map scores,
          ranked recommendations, and your SM-2 revision queue in one audited trace.
        </p>
      )}
    </section>
  );
}
