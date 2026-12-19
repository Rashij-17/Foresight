import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  X,
} from "lucide-react";
import {
  fetchRecommendations,
  refreshRecommendations,
  submitRecommendationFeedback,
} from "../api/recommendations";
import type {
  RecommendationItem,
  RecommendationListResponse,
  RecommendationStatus,
} from "../types/recommendations";
import { PLATFORM_SHORT } from "./editorialMeta";

const STATUS_STYLE: Record<
  RecommendationStatus,
  { label: string; color: string; border: string; bg: string }
> = {
  pending: {
    label: "Suggested",
    color: "var(--accent-peach)",
    border: "rgba(255, 195, 160, 0.30)",
    bg: "rgba(255, 119, 83, 0.08)",
  },
  accepted: {
    label: "In progress",
    color: "var(--color-warning)",
    border: "var(--color-warning-border)",
    bg: "var(--color-warning-soft)",
  },
  completed: {
    label: "Completed",
    color: "var(--color-success)",
    border: "var(--color-success-border)",
    bg: "var(--color-success-soft)",
  },
  dismissed: {
    label: "Dismissed",
    color: "var(--text-muted)",
    border: "var(--border-subtle)",
    bg: "rgba(170, 166, 159, 0.07)",
  },
};

export function RecommendationsSection() {
  const [data, setData] = useState<RecommendationListResponse | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [conceptFilter, setConceptFilter] = useState<string>("");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [showFormula, setShowFormula] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRecommendations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRecommendations({
        status: statusFilter || undefined,
        concept: conceptFilter || undefined,
        limit: 12,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load recommendations.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, conceptFilter]);

  useEffect(() => {
    void loadRecommendations();
  }, [loadRecommendations]);

  async function handleRefresh() {
    setRefreshing(true);
    setError(null);
    try {
      const res = await refreshRecommendations(12);
      setData(res);
      setStatusFilter("");
      setConceptFilter("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not recompute recommendations.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleFeedback(
    rec: RecommendationItem,
    action: "accept" | "dismiss" | "complete" | "reset"
  ) {
    setBusyId(rec.id);
    setError(null);
    try {
      const updated = await submitRecommendationFeedback(rec.id, action);
      setData((prev) => {
        if (!prev) return prev;
        const oldItem = prev.results.find((item) => item.id === updated.id);
        const nextResults = prev.results.map((item) => (item.id === updated.id ? updated : item));
        const summary: Record<RecommendationStatus, number> = {
          pending: prev.summary.pending ?? 0,
          accepted: prev.summary.accepted ?? 0,
          completed: prev.summary.completed ?? 0,
          dismissed: prev.summary.dismissed ?? 0,
        };
        if (oldItem && oldItem.status !== updated.status) {
          summary[oldItem.status] = Math.max(0, (summary[oldItem.status] ?? 0) - 1);
          summary[updated.status] = (summary[updated.status] ?? 0) + 1;
        }
        return { ...prev, results: nextResults, summary };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update recommendation status.");
    } finally {
      setBusyId(null);
    }
  }

  const availableConcepts = useMemo(() => {
    const set = new Set<string>();
    for (const item of data?.results ?? []) {
      for (const slug of item.target_concepts ?? []) {
        set.add(slug);
      }
    }
    return Array.from(set).sort();
  }, [data]);

  return (
    <section
      className="space-y-6"
      aria-label="Personalized Problem Recommendations"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 fs-rule-bottom">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <p className="fs-eyebrow">Zero-LLM ranked queue</p>
            {data?.formula && (
              <button
                type="button"
                onClick={() => setShowFormula((prev) => !prev)}
                className="font-mono text-[11px] underline underline-offset-4 transition-colors hover:text-[#FFC3A0]"
                style={{ color: "var(--text-muted)" }}
              >
                {showFormula ? "Hide formula" : "How it ranks"}
              </button>
            )}
          </div>
          <h2 className="text-[24px] md:text-[26px] font-medium tracking-[-0.03em]">
            Recommended <em className="font-serif-accent font-normal">problems.</em>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter recommendations by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="fs-input px-3 py-2 text-xs min-h-[38px]"
          >
            <option value="">All States</option>
            <option value="pending">Suggested</option>
            <option value="accepted">In Progress</option>
            <option value="completed">Completed</option>
            <option value="dismissed">Dismissed</option>
          </select>

          {availableConcepts.length > 0 && (
            <select
              aria-label="Filter recommendations by concept"
              value={conceptFilter}
              onChange={(e) => setConceptFilter(e.target.value)}
              className="fs-input px-3 py-2 text-xs min-h-[38px] capitalize"
            >
              <option value="">All Concepts</option>
              {availableConcepts.map((slug) => (
                <option key={slug} value={slug}>
                  {slug.replace(/-/g, " ")}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="fs-btn-secondary min-h-[38px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>{refreshing ? "Ranking..." : "Refresh ranking"}</span>
          </button>
        </div>
      </div>

      {showFormula && data && (
        <div
          className="fs-enter rounded-lg border p-4 space-y-2 text-xs"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          <p className="font-mono text-[11px]" style={{ color: "var(--accent-peach)" }}>
            Score = {data.formula}
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
            {Object.entries(data.ranking_weights).map(([k, v]) => (
              <span key={k}>
                {k}: {Number(v).toFixed(2)}
              </span>
            ))}
          </div>
          <p className="text-[11px] leading-relaxed">
            Computed deterministically from active mistake fingerprints, Bayesian topic deficits,
            prerequisite DAG checks, cosine similarity, and your profile difficulty zone — zero LLM calls.
          </p>
        </div>
      )}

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
          {[1, 2, 3, 4].map((slot) => (
            <div key={slot} className="fs-skeleton h-20 w-full" />
          ))}
        </div>
      ) : !data || !Array.isArray(data.results) || data.results.length === 0 ? (
        <div className="py-8 fs-rule-bottom space-y-2">
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            No recommendations match this filter right now. Try clearing filters or refreshing the
            ranking.
          </p>
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: "var(--border-row)" }}>
          {data.results.map((rec, idx) => {
            const st = STATUS_STYLE[rec.status] ?? STATUS_STYLE.pending;
            const isExpanded = expandedId === rec.id;
            const bd = rec.score_breakdown;
            return (
              <article key={rec.id} className="py-5 space-y-3">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0 flex-1">
                    <span
                      className="font-mono text-[11px] pt-1 w-6 shrink-0 tabular-nums"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {String(idx + 1).padStart(2, "0")}
                    </span>

                    <div className="min-w-0 space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className="font-mono text-[11px] uppercase tracking-[0.08em]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {PLATFORM_SHORT[rec.problem.platform] ?? rec.problem.platform}
                        </span>
                        {rec.problem.difficulty_numeric && (
                          <span
                            className="font-mono text-[11px]"
                            style={{ color: "var(--accent-peach)" }}
                          >
                            {rec.problem.difficulty_numeric}
                          </span>
                        )}
                        <span
                          className="px-2 py-0.5 rounded-full border font-mono text-[10px] uppercase tracking-[0.06em]"
                          style={{ color: st.color, borderColor: st.border, backgroundColor: st.bg }}
                        >
                          {st.label}
                        </span>
                        {rec.prerequisite_redirect_from && (
                          <span
                            className="font-mono text-[10px] uppercase tracking-[0.06em]"
                            style={{ color: "var(--color-warning)" }}
                          >
                            Prerequisite boost ({rec.prerequisite_redirect_from.replace(/-/g, " ")})
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-[17px] font-medium tracking-[-0.015em]">
                          {rec.problem.title}
                        </h3>
                        {rec.problem.canonical_url && (
                          <a
                            href={rec.problem.canonical_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs transition-colors hover:text-[#FFC3A0]"
                            style={{ color: "var(--text-muted)" }}
                            aria-label={`Open ${rec.problem.title}`}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>

                      <p className="text-[13px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                        {rec.reason}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {rec.target_concepts.slice(0, 4).map((slug) => (
                          <span
                            key={slug}
                            className="font-mono text-[10px] uppercase tracking-[0.08em]"
                            style={{ color: "var(--text-muted)" }}
                          >
                            #{slug.replace(/-/g, " ")}
                          </span>
                        ))}
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : rec.id)}
                          className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] hover:text-[#FFC3A0] transition-colors"
                          style={{ color: "var(--accent-peach)" }}
                        >
                          <span>Score {rec.score.toFixed(2)}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 pl-10 md:pl-0 shrink-0">
                    {rec.status === "pending" && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === rec.id}
                          onClick={() => void handleFeedback(rec, "accept")}
                          className="fs-btn-secondary min-h-[36px]"
                        >
                          Start
                        </button>
                        <button
                          type="button"
                          disabled={busyId === rec.id}
                          onClick={() => void handleFeedback(rec, "dismiss")}
                          className="fs-btn-secondary min-h-[36px]"
                          aria-label={`Dismiss ${rec.problem.title}`}
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Dismiss</span>
                        </button>
                      </>
                    )}
                    {rec.status === "accepted" && (
                      <button
                        type="button"
                        disabled={busyId === rec.id}
                        onClick={() => void handleFeedback(rec, "complete")}
                        className="fs-cta !py-2 !px-4 !text-xs !gap-2 min-h-[36px]"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Mark Done</span>
                      </button>
                    )}
                    {(rec.status === "dismissed" || rec.status === "completed") && (
                      <button
                        type="button"
                        disabled={busyId === rec.id}
                        onClick={() => void handleFeedback(rec, "reset")}
                        className="fs-btn-secondary min-h-[36px]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore</span>
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && bd && (
                  <div
                    className="fs-enter ml-10 rounded-lg border px-4 py-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono text-[11px]"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <div>
                      <p style={{ color: "var(--text-muted)" }}>Mistake match</p>
                      <p className="mt-0.5">{bd.mistake_match.toFixed(2)}</p>
                    </div>
                    <div>
                      <p style={{ color: "var(--text-muted)" }}>Weakness</p>
                      <p className="mt-0.5">{bd.weakness_urgency.toFixed(2)}</p>
                    </div>
                    <div>
                      <p style={{ color: "var(--text-muted)" }}>Diff fit (~{bd.target_difficulty})</p>
                      <p className="mt-0.5">{bd.difficulty_fit.toFixed(2)}</p>
                    </div>
                    <div>
                      <p style={{ color: "var(--text-muted)" }}>Content sim</p>
                      <p className="mt-0.5">{bd.content_sim.toFixed(2)}</p>
                    </div>
                    <div>
                      <p style={{ color: "var(--text-muted)" }}>Revision</p>
                      <p className="mt-0.5">{bd.revision_priority.toFixed(2)}</p>
                    </div>
                    <div>
                      <p style={{ color: "var(--text-muted)" }}>Penalty</p>
                      <p className="mt-0.5" style={{ color: bd.recency_penalty > 0 ? "var(--color-error)" : undefined }}>
                        -{bd.recency_penalty.toFixed(2)}
                      </p>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
