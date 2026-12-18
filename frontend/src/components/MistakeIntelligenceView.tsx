import { useCallback, useEffect, useState } from "react";
import { AlertCircle, BrainCircuit, Check, RotateCcw, X } from "lucide-react";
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
    bg: "rgba(145, 153, 173, 0.14)",
    border: "rgba(145, 153, 173, 0.30)",
  },
  STATIC_FINDING: {
    label: "Static Finding",
    color: "var(--color-warning)",
    bg: "rgba(226, 184, 131, 0.13)",
    border: "rgba(226, 184, 131, 0.35)",
  },
  INFERRED_ROOT_CAUSE: {
    label: "Inferred Hypothesis",
    color: "var(--accent-primary)",
    bg: "rgba(167, 139, 250, 0.13)",
    border: "rgba(167, 139, 250, 0.35)",
  },
  USER_CONFIRMED: {
    label: "User Confirmed",
    color: "var(--color-success)",
    bg: "rgba(131, 201, 180, 0.13)",
    border: "rgba(131, 201, 180, 0.35)",
  },
  CONCEPTUAL_GAP: {
    label: "Conceptual Gap",
    color: "var(--color-error)",
    bg: "rgba(217, 142, 154, 0.13)",
    border: "rgba(217, 142, 154, 0.35)",
  },
  OPTIMIZATION_OPPORTUNITY: {
    label: "Optimization",
    color: "var(--color-info)",
    bg: "rgba(126, 165, 214, 0.13)",
    border: "rgba(126, 165, 214, 0.35)",
  },
};

export function MistakeIntelligenceView() {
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
    <div className="space-y-6 aurora-enter">
      {error && (
        <div
          role="alert"
          className="aurora-enter rounded-xl border p-3.5 flex items-start gap-2.5 text-xs"
          style={{
            borderColor: "rgba(217, 142, 154, 0.35)",
            backgroundColor: "rgba(217, 142, 154, 0.10)",
            color: "var(--color-error)",
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Persistent Personal Mistake Memory (Phase 6 Fingerprints) */}
      <MistakeMemorySection refreshSignal={memoryRefreshSignal} onError={setError} />

      {/* Filter Bar */}
      <section className="aurora-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BrainCircuit className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
          <div>
            <h2 className="font-display text-sm font-semibold">6-Layer Mistake Diagnostics</h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
              {totalCount} findings separating confirmed verdicts, static warnings, and inferred
              hypotheses
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by epistemic layer"
            value={layerFilter}
            onChange={(e) => setLayerFilter(e.target.value)}
            className="aurora-input px-3 py-1.5 text-xs"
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
            className="aurora-input px-3 py-1.5 text-xs"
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
            className="aurora-input px-3 py-1.5 text-xs"
          >
            <option value="">All Review States</option>
            <option value="pending">Pending Review</option>
            <option value="confirmed">Confirmed</option>
            <option value="reclassified">Reclassified</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </div>
      </section>

      {/* Findings List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((item) => (
            <div key={item} className="aurora-card p-5 space-y-3">
              <div className="aurora-skeleton h-4 w-64" />
              <div className="aurora-skeleton h-12 w-full" />
            </div>
          ))}
        </div>
      ) : findings.length === 0 ? (
        <section className="aurora-card p-6 space-y-2">
          <p className="font-display text-sm font-semibold">No analyzed mistake findings yet</p>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Open any submission in <strong style={{ color: "var(--text-primary)" }}>Submissions</strong>{" "}
            and click <strong style={{ color: "var(--text-primary)" }}>Analyze C++ / Verdict</strong>{" "}
            to inspect 6-layer C++ diagnostics and confidence scores here.
          </p>
        </section>
      ) : (
        <div className="space-y-3.5">
          {findings.map((finding) => {
            const layerMeta = LAYER_STYLES[finding.epistemic_layer];
            const snippet =
              typeof finding.evidence_payload?.snippet === "string"
                ? finding.evidence_payload.snippet
                : null;
            return (
              <article
                key={finding.id}
                className="aurora-card aurora-card-interactive p-5 space-y-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="px-2.5 py-0.5 rounded-full border text-[11px] font-semibold"
                      style={{
                        color: layerMeta.color,
                        backgroundColor: layerMeta.bg,
                        borderColor: layerMeta.border,
                      }}
                    >
                      {layerMeta.label}
                    </span>
                    <span className="font-display text-xs font-semibold">
                      {finding.reclassified_category_code
                        ? `${finding.reclassified_category_code} (was ${finding.category_code})`
                        : finding.category_name}
                    </span>
                    <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      • {finding.problem_title} ({finding.platform.toUpperCase()} {finding.verdict})
                    </span>
                  </div>

                  <div
                    className="flex items-center gap-2.5 font-mono text-[11px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {finding.start_line && <span>Line {finding.start_line}</span>}
                    <span>Conf: {Math.round(finding.confidence * 100)}%</span>
                    <code>{finding.source_tool}</code>
                  </div>
                </div>

                <p className="text-xs leading-relaxed">{finding.explanation}</p>

                {snippet && (
                  <pre className="aurora-elevated px-3.5 py-2.5 text-[11px] font-mono overflow-x-auto aurora-code-line-flagged">
                    <code>{snippet}</code>
                  </pre>
                )}

                {finding.corrective_action && (
                  <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    <strong style={{ color: "var(--text-primary)" }}>Suggested action:</strong>{" "}
                    {finding.corrective_action}
                  </p>
                )}

                {finding.epistemic_layer !== "CONFIRMED_VERDICT" && (
                  <div
                    className="pt-3 border-t flex flex-wrap items-center justify-between gap-2"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <span className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      Review state:{" "}
                      <strong className="uppercase font-mono" style={{ color: "var(--text-primary)" }}>
                        {finding.user_feedback_status}
                      </strong>
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === finding.id}
                        onClick={() => void handleFeedback(finding, "confirm")}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border text-[11px] font-semibold transition-transform active:scale-[0.98]"
                        style={{
                          color: "var(--color-success)",
                          borderColor: "rgba(131, 201, 180, 0.35)",
                          backgroundColor: "rgba(131, 201, 180, 0.12)",
                        }}
                      >
                        <Check className="w-3 h-3" />
                        <span>Confirm</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyId === finding.id}
                        onClick={() => void handleFeedback(finding, "dismiss")}
                        className="aurora-btn-secondary inline-flex items-center gap-1 px-3 py-1 text-[11px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <X className="w-3 h-3" />
                        <span>Dismiss</span>
                      </button>

                      {categories.length > 0 && (
                        <div className="inline-flex items-center gap-1.5">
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
                            className="aurora-input px-2.5 py-1 text-[11px]"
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
                            className="aurora-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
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
    </div>
  );
}
