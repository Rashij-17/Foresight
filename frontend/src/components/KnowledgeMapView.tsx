import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calculator,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Map as MapIcon,
  Network,
  RefreshCw,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fetchConceptDetail, fetchKnowledgeMap, recomputeKnowledgeMap } from "../api/knowledge";
import type {
  ConceptDetailResponse,
  ConceptMasteryItem,
  DiagnosticStatusCode,
  KnowledgeMapResponse,
} from "../types/knowledge";
import { KnowledgeSkillGraph } from "./KnowledgeSkillGraph";

const DIAGNOSTIC_META: Record<
  DiagnosticStatusCode,
  { label: string; friendlyHint: string; color: string; bg: string; border: string }
> = {
  PROFICIENT: {
    label: "Proficient",
    friendlyHint:
      "You've solved multiple problems reliably here without recurring bugs. Keep occasional practice to stay sharp.",
    color: "var(--color-success)",
    bg: "rgba(175, 201, 153, 0.11)",
    border: "rgba(175, 201, 153, 0.32)",
  },
  IMPLEMENTATION_WEAKNESS: {
    label: "Implementation Weakness",
    friendlyHint:
      "You usually pick the right idea, but small coding bugs (array bounds, integer overflow, or missed edge cases) cost you submissions.",
    color: "var(--color-warning)",
    bg: "rgba(235, 190, 125, 0.11)",
    border: "rgba(235, 190, 125, 0.32)",
  },
  CONCEPTUAL_WEAKNESS: {
    label: "Conceptual Weakness",
    friendlyHint:
      "The core algorithm or state formulation needs review before coding. Check the prerequisite topics on the left first.",
    color: "var(--color-error)",
    bg: "rgba(255, 144, 118, 0.11)",
    border: "rgba(255, 144, 118, 0.32)",
  },
  LIMITED_PRACTICE: {
    label: "Limited Practice",
    friendlyHint:
      "Good early momentum! A few more varied problems here will push your score into Strong / Proficient.",
    color: "var(--color-info)",
    bg: "rgba(216, 199, 178, 0.10)",
    border: "rgba(216, 199, 178, 0.28)",
  },
  INSUFFICIENT_DATA: {
    label: "Insufficient Data",
    friendlyHint:
      "Fewer than 3 distinct problems attempted here yet—Foresight holds off judging mastery until you have more attempts.",
    color: "var(--text-muted)",
    bg: "rgba(170, 166, 159, 0.08)",
    border: "rgba(170, 166, 159, 0.25)",
  },
};

export function KnowledgeMapView() {
  const [data, setData] = useState<KnowledgeMapResponse | null>(null);
  const [viewMode, setViewMode] = useState<"graph" | "cards">("graph");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [showFormula, setShowFormula] = useState(false);
  const [showRawBreakdown, setShowRawBreakdown] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<ConceptDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [recomputing, setRecomputing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMap = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchKnowledgeMap();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Knowledge Map.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMap();
  }, [loadMap]);

  async function handleRecompute() {
    setRecomputing(true);
    setError(null);
    try {
      const res = await recomputeKnowledgeMap();
      setData(res);
      setSelectedDetail(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not recompute proficiency.");
    } finally {
      setRecomputing(false);
    }
  }

  async function handleInspectConcept(slug: string) {
    setError(null);
    try {
      const detail = await fetchConceptDetail(slug);
      setSelectedDetail(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load concept breakdown.");
    }
  }

  const groupedTiers = useMemo(() => {
    const concepts = data?.concepts ?? [];
    const filtered = statusFilter
      ? concepts.filter((c) => c.diagnostic_status === statusFilter)
      : concepts;

    const groups = new Map<string, ConceptMasteryItem[]>();
    for (const c of filtered) {
      const list = groups.get(c.group_name) ?? [];
      list.push(c);
      groups.set(c.group_name, list);
    }
    return Array.from(groups.entries());
  }, [data, statusFilter]);

  const practicedChartData = useMemo(() => {
    return (data?.concepts ?? [])
      .filter((c) => c.distinct_problems_count > 0)
      .slice(0, 12)
      .map((c) => ({
        name: c.name.split("&")[0].trim(),
        proficiency: Math.round(c.proficiency_score),
        confidence: Math.round(c.evidence_confidence * 100),
      }));
  }, [data]);

  const strongCount = data?.summary?.PROFICIENT ?? 0;
  const focusCount =
    (data?.summary?.CONCEPTUAL_WEAKNESS ?? 0) +
    (data?.summary?.IMPLEMENTATION_WEAKNESS ?? 0) +
    (data?.summary?.LIMITED_PRACTICE ?? 0);
  const unexploredCount = data?.summary?.INSUFFICIENT_DATA ?? 0;

  return (
    <div className="space-y-6 aurora-enter" aria-label="Dynamic Knowledge Map">
      {error && (
        <div
          role="alert"
          className="aurora-enter rounded-xl border p-3.5 flex items-start gap-2.5 text-xs"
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

      {/* Header & Plain-English Summary */}
      <section className="aurora-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <MapIcon className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
            <div>
              <h2 className="font-display text-sm font-semibold">
                Your Coding Skill Map (Basics → Advanced)
              </h2>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Follow the arrows from left to right to see which topics you&rsquo;ve mastered, what
                needs bug fixes vs. study, and what unlocks next.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-xl p-0.5 border"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <button
                type="button"
                onClick={() => setViewMode("graph")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
                style={{
                  backgroundColor: viewMode === "graph" ? "var(--accent-soft)" : "transparent",
                  color: viewMode === "graph" ? "var(--accent-primary)" : "var(--text-secondary)",
                }}
              >
                <Network className="w-3.5 h-3.5" />
                <span>Skill Graph</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
                style={{
                  backgroundColor: viewMode === "cards" ? "var(--accent-soft)" : "transparent",
                  color: viewMode === "cards" ? "var(--accent-primary)" : "var(--text-secondary)",
                }}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Card List</span>
              </button>
            </div>

            <button
              type="button"
              disabled={recomputing}
              onClick={() => void handleRecompute()}
              className="aurora-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${recomputing ? "animate-spin" : ""}`} />
              <span>{recomputing ? "Updating..." : "Refresh Map"}</span>
            </button>
          </div>
        </div>

        {/* 3-Card At-A-Glance Human Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="aurora-elevated p-3.5 flex items-center justify-between">
            <div>
              <div style={{ color: "var(--text-secondary)" }}>Strong Topics</div>
              <div className="text-[11px] mt-0.5" style={{ color: "var(--color-success)" }}>
                Consistent clean solves
              </div>
            </div>
            <span className="font-display text-xl font-bold" style={{ color: "var(--color-success)" }}>
              {strongCount}
            </span>
          </div>

          <div className="aurora-elevated p-3.5 flex items-center justify-between">
            <div>
              <div style={{ color: "var(--text-secondary)" }}>Focus Areas</div>
              <div className="text-[11px] mt-0.5" style={{ color: "var(--color-warning)" }}>
                Need practice or fewer bugs
              </div>
            </div>
            <span className="font-display text-xl font-bold" style={{ color: "var(--color-warning)" }}>
              {focusCount}
            </span>
          </div>

          <div className="aurora-elevated p-3.5 flex items-center justify-between">
            <div>
              <div style={{ color: "var(--text-secondary)" }}>Unexplored</div>
              <div className="text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Under 3 problems solved yet
              </div>
            </div>
            <span className="font-display text-xl font-bold">{unexploredCount}</span>
          </div>
        </div>

        {/* Filter Pills + Optional Formula Disclosure */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter("")}
              className="px-3 py-1 rounded-full border text-[11px] font-medium"
              style={{
                borderColor: statusFilter === "" ? "var(--accent-primary)" : "var(--border-subtle)",
                backgroundColor: statusFilter === "" ? "var(--accent-soft)" : "var(--bg-elevated)",
                color: statusFilter === "" ? "var(--accent-primary)" : "var(--text-secondary)",
              }}
            >
              All ({data?.concept_count ?? 18})
            </button>
            {(Object.entries(DIAGNOSTIC_META) as Array<
              [DiagnosticStatusCode, (typeof DIAGNOSTIC_META)[DiagnosticStatusCode]]
            >).map(([code, meta]) => {
              const active = statusFilter === code;
              const count = data?.summary?.[code] ?? 0;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setStatusFilter(active ? "" : code)}
                  className="px-3 py-1 rounded-full border text-[11px] font-medium transition-colors"
                  style={{
                    borderColor: active ? meta.color : meta.border,
                    backgroundColor: active ? meta.bg : "transparent",
                    color: meta.color,
                  }}
                >
                  {meta.label}: {count}
                </button>
              );
            })}
          </div>

          {data?.formula_metadata && (
            <button
              type="button"
              onClick={() => setShowFormula((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11px] hover:underline"
              style={{ color: "var(--text-secondary)" }}
            >
              <Calculator className="w-3 h-3" />
              <span>{showFormula ? "Hide scoring math" : "How mastery is scored"}</span>
            </button>
          )}
        </div>

        {showFormula && data?.formula_metadata && (
          <div
            className="aurora-elevated aurora-enter px-3.5 py-2.5 text-[11px] leading-relaxed"
            style={{ color: "var(--text-secondary)" }}
          >
            Foresight weights harder problems more, gently lowers scores for repeated failures or
            recent static bugs, fades very old solves over time, and avoids showing 100% after just
            one easy solve (Bayesian prior: {data.formula_metadata.baseline_percent}%, alpha0 ={" "}
            {data.formula_metadata.alpha0}, decay = {data.formula_metadata.recency_lambda_per_day}
            /day).
          </div>
        )}
      </section>

      {/* Main Graph or Tier Card View */}
      {loading ? (
        <div className="aurora-card p-6 space-y-3">
          <div className="aurora-skeleton h-5 w-48" />
          <div className="aurora-skeleton h-72 w-full" />
        </div>
      ) : viewMode === "graph" ? (
        <KnowledgeSkillGraph
          concepts={data?.concepts ?? []}
          selectedSlug={selectedDetail?.slug ?? null}
          statusFilter={statusFilter}
          onSelectConcept={(slug) => void handleInspectConcept(slug)}
        />
      ) : (
        groupedTiers.map(([groupName, concepts]) => (
          <section key={groupName} className="space-y-3">
            <h3
              className="font-display text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-secondary)" }}
            >
              {groupName}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {concepts.map((concept) => {
                const meta =
                  DIAGNOSTIC_META[concept.diagnostic_status] ?? DIAGNOSTIC_META.INSUFFICIENT_DATA;
                return (
                  <article
                    key={concept.slug}
                    onClick={() => void handleInspectConcept(concept.slug)}
                    className="aurora-card aurora-card-interactive p-4 space-y-3 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className="px-2.5 py-0.5 rounded-full border text-[10px] font-semibold"
                        style={{
                          color: meta.color,
                          backgroundColor: meta.bg,
                          borderColor: meta.border,
                        }}
                      >
                        {meta.label}
                      </span>
                      <span className="font-mono text-xs font-semibold">
                        {Math.round(concept.proficiency_score)}%
                      </span>
                    </div>

                    <div>
                      <h4 className="font-display text-sm font-semibold">{concept.name}</h4>
                      <p
                        className="text-[11px] mt-0.5 line-clamp-2"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {concept.description}
                      </p>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-[#242322] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.max(4, concept.proficiency_score))}%`,
                          backgroundColor: meta.color,
                        }}
                      />
                    </div>

                    <div
                      className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <span>
                        {concept.distinct_problems_count} prob ({concept.accepted_count} AC)
                      </span>
                      <span>Conf: {Math.round(concept.evidence_confidence * 100)}%</span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))
      )}

      {/* Friendly Concept Coach Inspector */}
      {selectedDetail && (
        <section
          className="aurora-card aurora-enter p-5 sm:p-6 space-y-4 text-xs"
          aria-label="Concept Proficiency Inspector"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold">
                {selectedDetail.name} ({Math.round(selectedDetail.proficiency_score)}%)
              </h3>
              <p className="mt-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                {
                  (
                    DIAGNOSTIC_META[selectedDetail.diagnostic_status] ??
                    DIAGNOSTIC_META.INSUFFICIENT_DATA
                  ).friendlyHint
                }
              </p>
            </div>
            <button
              type="button"
              aria-label="Close concept inspector"
              onClick={() => setSelectedDetail(null)}
              className="aurora-btn-secondary p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="aurora-elevated p-3">
              <div style={{ color: "var(--text-secondary)" }}>Problems Solved</div>
              <div className="font-display text-sm font-semibold mt-0.5">
                {selectedDetail.accepted_count} / {selectedDetail.distinct_problems_count} tried
              </div>
            </div>
            <div className="aurora-elevated p-3">
              <div style={{ color: "var(--text-secondary)" }}>Data Confidence</div>
              <div className="font-display text-sm font-semibold mt-0.5">
                {Math.round(selectedDetail.evidence_confidence * 100)}%
              </div>
            </div>
            <div className="aurora-elevated p-3">
              <div style={{ color: "var(--text-secondary)" }}>Idea / Algo Errors</div>
              <div className="font-display text-sm font-semibold mt-0.5">
                {selectedDetail.score_breakdown?.conceptual_errors ?? 0}
              </div>
            </div>
            <div className="aurora-elevated p-3">
              <div style={{ color: "var(--text-secondary)" }}>Coding / Bug Errors</div>
              <div className="font-display text-sm font-semibold mt-0.5">
                {selectedDetail.score_breakdown?.implementation_errors ?? 0}
              </div>
            </div>
          </div>

          {selectedDetail.prerequisite_details.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-semibold" style={{ color: "var(--text-secondary)" }}>
                Helpful Foundations Before This Topic (click to jump)
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedDetail.prerequisite_details.map((pre) => (
                  <button
                    key={pre.slug}
                    type="button"
                    onClick={() => void handleInspectConcept(pre.slug)}
                    className="aurora-elevated px-3 py-1.5 font-mono text-[11px] hover:border-[#FFC3A0]/50 border border-transparent transition-colors"
                  >
                    {pre.name}: {Math.round(pre.proficiency_score)}% ({pre.diagnostic_status})
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedDetail.score_breakdown?.problem_samples?.length > 0 && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowRawBreakdown((prev) => !prev)}
                className="inline-flex items-center gap-1.5 font-semibold hover:underline"
                style={{ color: "var(--accent-primary)" }}
              >
                {showRawBreakdown ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
                <span>
                  Recent Problem Evidence ({selectedDetail.score_breakdown.problem_samples.length})
                </span>
              </button>

              <div className="space-y-1">
                {selectedDetail.score_breakdown.problem_samples.map((p) => (
                  <div
                    key={p.problem_id}
                    className="aurora-elevated px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      <strong>{p.title}</strong> ({p.attempts} attempt{p.attempts > 1 ? "s" : ""})
                    </span>
                    <span className="font-mono text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      {showRawBreakdown
                        ? `score=${p.outcome_score.toFixed(2)} • weight=${p.difficulty_weight.toFixed(2)} • recency=${p.recency_decay.toFixed(2)}`
                        : p.first_ac_attempt
                          ? `Solved on attempt #${p.first_ac_attempt}`
                          : "Not solved yet"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Practiced Topics Chart */}
      {practicedChartData.length > 0 && (
        <section className="aurora-card p-5 space-y-3">
          <h3
            className="font-display text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Your Practiced Topics at a Glance (%)
          </h3>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={practicedChartData}>
                <CartesianGrid stroke="rgba(255, 255, 255, 0.05)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: "#AAA69F", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: "#AAA69F", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#1B1A19",
                    border: "1px solid #474541",
                    borderRadius: "8px",
                    fontSize: "11px",
                    color: "#F6F2EA",
                  }}
                />
                <Bar
                  dataKey="proficiency"
                  name="Skill Score %"
                  fill="#FF9959"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="confidence"
                  name="Data Confidence %"
                  fill="#AFC999"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}
