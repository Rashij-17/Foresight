import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Check, RotateCcw, X } from "lucide-react";
import { fetchTaxonomy, listMistakeFindings, submitFindingFeedback } from "../api/analysis";
import type {
  EpistemicLayerCode,
  MistakeCategoryItem,
  SubmissionMistakeFinding,
} from "../types/analysis";
import { MistakeMemorySection } from "./MistakeMemorySection";

const LAYER_STYLES: Record<
  EpistemicLayerCode,
  { label: string; color: string; bg: string; border: string }
> = {
  CONFIRMED_VERDICT: {
    label: "Confirmed Verdict",
    color: "var(--text-primary)",
    bg: "rgba(170, 166, 159, 0.11)",
    border: "rgba(170, 166, 159, 0.28)",
  },
  STATIC_FINDING: {
    label: "Static Finding",
    color: "var(--color-warning)",
    bg: "rgba(235, 190, 125, 0.11)",
    border: "rgba(235, 190, 125, 0.32)",
  },
  INFERRED_ROOT_CAUSE: {
    label: "Inferred Hypothesis",
    color: "var(--accent-peach)",
    bg: "rgba(255, 119, 83, 0.11)",
    border: "rgba(255, 195, 160, 0.32)",
  },
  USER_CONFIRMED: {
    label: "User Confirmed",
    color: "var(--color-success)",
    bg: "rgba(175, 201, 153, 0.11)",
    border: "rgba(175, 201, 153, 0.32)",
  },
  CONCEPTUAL_GAP: {
    label: "Conceptual Gap",
    color: "var(--color-error)",
    bg: "rgba(255, 144, 118, 0.11)",
    border: "rgba(255, 144, 118, 0.32)",
  },
  OPTIMIZATION_OPPORTUNITY: {
    label: "Optimization",
    color: "var(--color-info)",
    bg: "rgba(216, 199, 178, 0.10)",
    border: "rgba(216, 199, 178, 0.28)",
  },
};

interface MistakeIntelligenceViewProps {
  onOpenKnowledgeMap?: () => void;
}

export function MistakeIntelligenceView({
  onOpenKnowledgeMap,
}: MistakeIntelligenceViewProps = {}) {
  const [findings, setFindings] = useState<SubmissionMistakeFinding[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [categories, setCategories] = useState<MistakeCategoryItem[]>([]);
  const [layerFilter, setLayerFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [feedbackFilter, setFeedbackFilter] = useState("");
  const [reclassifyTarget, setReclassifyTarget] = useState<Record<number, string>>({});

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [memoryRefreshSignal, setMemoryRefreshSignal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [taxRes, listRes] = await Promise.all([
        fetchTaxonomy(),
        listMistakeFindings({
          epistemic_layer: layerFilter || undefined,
          category: categoryFilter || undefined,
          feedback_status: feedbackFilter || undefined,
        }),
      ]);
      setCategories(taxRes.categories.filter((c) => !c.is_verdict_category));
      setFindings(listRes.results);
      setTotalCount(listRes.count);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load mistake findings.");
    } finally {
      setLoading(false);
    }
  }, [layerFilter, categoryFilter, feedbackFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleFeedback(
    finding: SubmissionMistakeFinding,
    action: "confirm" | "dismiss" | "reclassify"
  ) {
    setBusyId(finding.id);
    setError(null);
    try {
      const chosenCat =
        reclassifyTarget[finding.id] ?? categories[0]?.code ?? "LOGICAL_ERROR";
      const updated = await submitFindingFeedback(
        finding.id,
        action,
        action === "reclassify" ? chosenCat : undefined
      );
      setFindings((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
      setMemoryRefreshSignal((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record feedback.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-14 fs-enter">
      {error && (
        <div
          role="alert"
          className="fs-enter rounded-lg border p-3.5 flex items-start gap-2.5 text-xs"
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

      {/* Step 1: Persistent Personal Mistake Memory (Clean Editorial Overview) */}
      <MistakeMemorySection
        refreshSignal={memoryRefreshSignal}
        onError={setError}
        onOpenKnowledgeMap={onOpenKnowledgeMap}
      />

      {/* Step 2: Individual Line-by-Line Findings Review */}
      <section className="space-y-6 pt-10 fs-rule-top">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-5 fs-rule-bottom">
          <div className="space-y-1.5 max-w-2xl">
            <p className="fs-eyebrow">Step 2 · Verify individual code flags ({totalCount})</p>
            <h2 className="text-[24px] md:text-[26px] font-medium tracking-[-0.03em]">
              Line-by-line <em className="font-serif-accent font-normal">review.</em>
            </h2>
            <p className="text-[14px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Confirm real bugs or dismiss false alarms so your mistake memory, Skill Map, and AI
              Mentor stay accurate.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by epistemic layer"
              value={layerFilter}
              onChange={(e) => setLayerFilter(e.target.value)}
              className="fs-input px-3 py-2 text-xs min-h-[38px]"
            >
              <option value="">All 6 Layers</option>
              {Object.entries(LAYER_STYLES).map(([code, meta]) => (
                <option key={code} value={code}>
                  {meta.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by mistake category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="fs-input px-3 py-2 text-xs min-h-[38px]"
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.code} value={cat.code}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by feedback status"
              value={feedbackFilter}
              onChange={(e) => setFeedbackFilter(e.target.value)}
              className="fs-input px-3 py-2 text-xs min-h-[38px]"
            >
              <option value="">All Review States</option>
              <option value="pending">Pending Review</option>
              <option value="confirmed">Confirmed</option>
              <option value="reclassified">Reclassified</option>
              <option value="dismissed">Dismissed</option>
            </select>
          </div>
        </div>

        {/* Calm Hairline-Separated Findings Stream */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2].map((item) => (
              <div key={item} className="fs-skeleton h-28 w-full" />
            ))}
          </div>
        ) : findings.length === 0 ? (
          <div className="py-8 space-y-2 max-w-xl">
            <p className="text-[16px] font-medium">No analyzed code flags yet</p>
            <p className="text-[14px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Open any submission in <strong style={{ color: "var(--text-primary)" }}>Submissions</strong>{" "}
              and click <strong style={{ color: "var(--text-primary)" }}>Analyze C++ / Verdict</strong>{" "}
              to inspect exact line-level bugs and confidence scores here.
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: "var(--border-row)" }}>
            {findings.map((finding) => {
              const layerMeta = LAYER_STYLES[finding.epistemic_layer];
              const snippet =
                typeof finding.evidence_payload?.snippet === "string"
                  ? finding.evidence_payload.snippet
                  : null;
              return (
                <article key={finding.id} className="py-7 space-y-4">
                  {/* Clean Meta Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className="px-2.5 py-0.5 rounded-full border font-mono text-[10px] uppercase tracking-[0.06em]"
                        style={{
                          color: layerMeta.color,
                          backgroundColor: layerMeta.bg,
                          borderColor: layerMeta.border,
                        }}
                      >
                        {layerMeta.label}
                      </span>
                      <span className="text-[15px] font-medium">
                        {finding.reclassified_category_code
                          ? `${finding.reclassified_category_code} (was ${finding.category_code})`
                          : finding.category_name}
                      </span>
                      <span className="text-[13px]" style={{ color: "var(--text-muted)" }}>
                        · {finding.problem_title} ({finding.platform.toUpperCase()} {finding.verdict})
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-3 font-mono text-[11px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {finding.start_line && <span>Line {finding.start_line}</span>}
                      <span>{Math.round(finding.confidence * 100)}% conf</span>
                    </div>
                  </div>

                  {/* Readable Explanation */}
                  <p className="text-[14px] leading-relaxed max-w-3xl" style={{ color: "var(--text-primary)" }}>
                    {finding.explanation}
                  </p>

                  {/* Clean Flagged Code Line */}
                  {snippet && (
                    <pre
                      className="px-4 py-3 rounded-lg text-[12px] font-mono overflow-x-auto aurora-code-line-flagged"
                      style={{ backgroundColor: "var(--bg-code)" }}
                    >
                      <code>{snippet}</code>
                    </pre>
                  )}

                  {/* Concise Fix Suggestion */}
                  {finding.corrective_action && (
                    <p className="text-[13px] leading-relaxed max-w-3xl" style={{ color: "var(--text-secondary)" }}>
                      <strong style={{ color: "var(--color-success)" }}>How to fix:</strong>{" "}
                      {finding.corrective_action}
                    </p>
                  )}

                  {/* Quiet Review Controls */}
                  {finding.epistemic_layer !== "CONFIRMED_VERDICT" && (
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-[12px]" style={{ color: "var(--text-muted)" }}>
                        Status:{" "}
                        <strong className="uppercase font-mono" style={{ color: "var(--text-primary)" }}>
                          {finding.user_feedback_status}
                        </strong>
                      </span>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === finding.id}
                          onClick={() => void handleFeedback(finding, "confirm")}
                          className="fs-btn-secondary min-h-[34px]"
                          style={{
                            color: "var(--color-success)",
                            borderColor: "rgba(175, 201, 153, 0.32)",
                          }}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Confirm</span>
                        </button>

                        <button
                          type="button"
                          disabled={busyId === finding.id}
                          onClick={() => void handleFeedback(finding, "dismiss")}
                          className="fs-btn-secondary min-h-[34px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Dismiss</span>
                        </button>

                        {categories.length > 0 && (
                          <div className="inline-flex items-center gap-1.5 ml-1">
                            <select
                              aria-label={`Reclassify finding ${finding.id}`}
                              value={
                                reclassifyTarget[finding.id] ??
                                finding.reclassified_category_code ??
                                categories[0].code
                              }
                              onChange={(e) =>
                                setReclassifyTarget((prev) => ({
                                  ...prev,
                                  [finding.id]: e.target.value,
                                }))
                              }
                              className="fs-input px-2.5 py-1.5 text-[11px] min-h-[34px]"
                            >
                              {categories.map((cat) => (
                                <option key={cat.code} value={cat.code}>
                                  {cat.code}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={busyId === finding.id}
                              onClick={() => void handleFeedback(finding, "reclassify")}
                              className="fs-btn-secondary min-h-[34px]"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reclassify</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
