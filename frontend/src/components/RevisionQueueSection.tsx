import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Clock, ExternalLink, RefreshCw } from "lucide-react";
import {
  fetchRevisionQueue,
  reviewRevisionItem,
  snoozeRevisionItem,
  syncRevisionQueue,
} from "../api/revision";
import type {
  RevisionItem,
  RevisionOutcome,
  RevisionQueueResponse,
  RevisionStatus,
} from "../types/revision";

const STATUS_META: Record<
  RevisionStatus,
  { label: string; color: string; border: string; bg: string }
> = {
  due: {
    label: "Due",
    color: "var(--color-error)",
    border: "var(--color-error-border)",
    bg: "var(--color-error-soft)",
  },
  scheduled: {
    label: "Scheduled",
    color: "var(--accent-peach)",
    border: "rgba(255, 195, 160, 0.28)",
    bg: "rgba(255, 119, 83, 0.08)",
  },
  mastered: {
    label: "Mastered",
    color: "var(--color-success)",
    border: "var(--color-success-border)",
    bg: "var(--color-success-soft)",
  },
  snoozed: {
    label: "Snoozed",
    color: "var(--text-muted)",
    border: "var(--border-subtle)",
    bg: "rgba(170, 166, 159, 0.07)",
  },
};

const TRIGGER_LABELS: Record<string, string> = {
  failed_problem: "Failed / multi-attempt",
  recurring_mistake: "Recurring mistake",
  decaying_concept: "Decaying concept",
};

function formatDueDate(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "";
  const diffDays = Math.round((ts - Date.now()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return `${Math.abs(diffDays)}d overdue`;
  if (diffDays === 0) return "Today";
  return `In ${diffDays}d`;
}

export function RevisionQueueSection() {
  const [data, setData] = useState<RevisionQueueResponse | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRevisionQueue(statusFilter || undefined);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load spaced revision queue.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  async function handleSync() {
    setSyncing(true);
    setError(null);
    try {
      const res = await syncRevisionQueue();
      setData(res);
      setStatusFilter("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sync revision triggers.");
    } finally {
      setSyncing(false);
    }
  }

  function updateLocalItem(updated: RevisionItem) {
    setData((prev) => {
      if (!prev) return prev;
      const oldItem = prev.results.find((item) => item.id === updated.id);
      const nextResults = prev.results.map((item) => (item.id === updated.id ? updated : item));
      const summary: Record<RevisionStatus, number> = {
        due: prev.summary.due ?? 0,
        scheduled: prev.summary.scheduled ?? 0,
        mastered: prev.summary.mastered ?? 0,
        snoozed: prev.summary.snoozed ?? 0,
      };
      if (oldItem && oldItem.status !== updated.status) {
        summary[oldItem.status] = Math.max(0, (summary[oldItem.status] ?? 0) - 1);
        summary[updated.status] = (summary[updated.status] ?? 0) + 1;
      }
      return { ...prev, results: nextResults, summary };
    });
  }

  async function handleReview(id: number, outcome: RevisionOutcome) {
    setBusyId(id);
    setError(null);
    try {
      const updated = await reviewRevisionItem(id, outcome);
      updateLocalItem(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record revision outcome.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSnooze(id: number) {
    setBusyId(id);
    setError(null);
    try {
      const updated = await snoozeRevisionItem(id, 2);
      updateLocalItem(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not snooze revision item.");
    } finally {
      setBusyId(null);
    }
  }

  const dueCount = data?.summary?.due ?? 0;

  return (
    <section
      className="space-y-6 pt-8 fs-rule-top"
      aria-label="Spaced Repetition Revision Queue"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 fs-rule-bottom">
        <div className="space-y-1.5">
          <p className="fs-eyebrow">
            SM-2 spaced repetition · {dueCount} due now
          </p>
          <h2 className="text-[24px] md:text-[26px] font-medium tracking-[-0.03em]">
            Scheduled <em className="font-serif-accent font-normal">revision.</em>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter revision queue by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="fs-input px-3 py-2 text-xs min-h-[38px]"
          >
            <option value="">All ({data?.count ?? 0})</option>
            <option value="due">Due ({data?.summary?.due ?? 0})</option>
            <option value="scheduled">Scheduled ({data?.summary?.scheduled ?? 0})</option>
            <option value="mastered">Mastered ({data?.summary?.mastered ?? 0})</option>
            <option value="snoozed">Snoozed ({data?.summary?.snoozed ?? 0})</option>
          </select>

          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={syncing}
            className="fs-btn-secondary min-h-[38px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            <span>{syncing ? "Syncing..." : "Sync triggers"}</span>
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

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="fs-skeleton h-20 w-full" />
          ))}
        </div>
      ) : !data || !Array.isArray(data.results) || data.results.length === 0 ? (
        <p className="text-sm py-6 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          Your spaced repetition queue is clear. Failed problems after 24h, multi-attempt solves,
          recurring mistake fingerprints, and decaying weak concepts automatically appear here.
        </p>
      ) : (
        <div className="divide-y" style={{ borderColor: "var(--border-row)" }}>
          {data.results.map((item) => {
            const st = STATUS_META[item.status] ?? STATUS_META.due;
            return (
              <article key={item.id} className="py-5 space-y-3">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className="px-2 py-0.5 rounded-full border font-mono text-[10px] uppercase tracking-[0.06em]"
                        style={{ color: st.color, borderColor: st.border, backgroundColor: st.bg }}
                      >
                        {st.label}
                      </span>
                      <span className="fs-eyebrow">
                        {TRIGGER_LABELS[item.trigger_type] ?? item.trigger_type}
                      </span>
                      <span
                        className="font-mono text-[11px] inline-flex items-center gap-1"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <Clock className="w-3 h-3" />
                        {formatDueDate(item.next_due_at)} · {item.interval_days}d · E {item.ease_factor.toFixed(1)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[16px] font-medium tracking-[-0.015em]">{item.title}</h3>
                      {item.problem?.canonical_url && (
                        <a
                          href={item.problem.canonical_url}
                          target="_blank"
                          rel="noreferrer"
                          className="transition-colors hover:text-[#FFC3A0]"
                          style={{ color: "var(--text-muted)" }}
                          aria-label={`Open ${item.title}`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    <p className="text-[13px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                      {item.reason}
                    </p>
                  </div>

                  {/* SM-2 Review Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleReview(item.id, "clean")}
                      className="fs-cta !py-2 !px-3.5 !text-xs !gap-1.5 min-h-[36px]"
                      aria-label={`Clean solve for ${item.title}`}
                    >
                      <span>Clean</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleReview(item.id, "hint")}
                      className="fs-btn-secondary min-h-[36px]"
                      aria-label={`Hint used for ${item.title}`}
                    >
                      Hint
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleReview(item.id, "failed")}
                      className="fs-btn-secondary min-h-[36px]"
                      style={{ color: "var(--color-error)" }}
                      aria-label={`Failed review for ${item.title}`}
                    >
                      Repeat
                    </button>
                    {item.status !== "snoozed" && (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleSnooze(item.id)}
                        className="fs-btn-secondary min-h-[36px]"
                      >
                        +2d
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
