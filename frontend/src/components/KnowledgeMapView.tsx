import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calculator,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  History,
  LayoutGrid,
  Map as MapIcon,
  Network,
  RefreshCw,
  Search,
  Sparkles,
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
  KnowledgePlatformFilter,
} from "../types/knowledge";
import { KnowledgeSkillGraph } from "./KnowledgeSkillGraph";

const PLATFORM_FILTER_OPTIONS: Array<{ id: KnowledgePlatformFilter; label: string }> = [
  { id: "all", label: "All Platforms" },
  { id: "leetcode", label: "LeetCode" },
  { id: "codeforces", label: "Codeforces" },
];

const PLATFORM_BADGE_STYLE: Record<string, { label: string; color: string; bg: string; border: string }> = {
  leetcode: {
    label: "LeetCode",
    color: "#EBBE7D",
    bg: "rgba(235, 190, 125, 0.12)",
    border: "rgba(235, 190, 125, 0.3)",
  },
  codeforces: {
    label: "Codeforces",
    color: "#FFC3A0",
    bg: "rgba(255, 195, 160, 0.12)",
    border: "rgba(255, 195, 160, 0.3)",
  },
};

const DIFFICULTY_COLOR: Record<string, string> = {
  easy: "var(--color-success)",
  medium: "var(--color-warning)",
  hard: "var(--color-error)",
  unknown: "var(--text-muted)",
};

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
      "Fewer than 3 problems with detailed attempt history here yet—Foresight holds off judging mastery until enough evidence exists.",
    color: "var(--text-muted)",
    bg: "rgba(170, 166, 159, 0.08)",
    border: "rgba(170, 166, 159, 0.25)",
  },
};

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "Unknown";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Unknown";
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function KnowledgeMapView() {
  const [data, setData] = useState<KnowledgeMapResponse | null>(null);
  const [platformFilter, setPlatformFilter] = useState<KnowledgePlatformFilter>("all");
  const [viewMode, setViewMode] = useState<"graph" | "cards">("graph");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [showFormula, setShowFormula] = useState(false);
  const [showRawBreakdown, setShowRawBreakdown] = useState(false);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<ConceptDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [recomputing, setRecomputing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Interactive question list filters inside topic inspector
  const [questionSearch, setQuestionSearch] = useState("");
  const [questionStatusFilter, setQuestionStatusFilter] = useState<"all" | "solved" | "attempted">("all");
  const [questionPlatformFilter, setQuestionPlatformFilter] = useState<string>("all");

  const loadMap = useCallback(async (platform: KnowledgePlatformFilter) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchKnowledgeMap(platform);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Knowledge Map.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (slug: string, platform: KnowledgePlatformFilter) => {
    setDetailLoading(true);
    setError(null);
    try {
      const detail = await fetchConceptDetail(slug, platform);
      setSelectedDetail(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load concept breakdown.");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMap(platformFilter);
    if (selectedSlug) {
      void loadDetail(selectedSlug, platformFilter);
    }
  }, [platformFilter, loadMap, loadDetail, selectedSlug]);

  async function handleRecompute() {
    setRecomputing(true);
    setError(null);
    try {
      const res = await recomputeKnowledgeMap(platformFilter);
      setData(res);
      if (selectedSlug) {
        await loadDetail(selectedSlug, platformFilter);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not recompute proficiency.");
    } finally {
      setRecomputing(false);
    }
  }

  function handleInspectConcept(slug: string) {
    setSelectedSlug(slug);
    setQuestionSearch("");
    setQuestionStatusFilter("all");
    setQuestionPlatformFilter("all");
    void loadDetail(slug, platformFilter);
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
      .filter((c) => (c.unique_attempted_count ?? c.distinct_problems_count) > 0)
      .slice(0, 12)
      .map((c) => ({
        name: c.name.split("&")[0].trim(),
        solved: c.unique_solved_count ?? c.accepted_count,
        proficiency: c.proficiency_available === false ? 0 : Math.round(c.proficiency_score),
        confidence: Math.round(c.evidence_confidence * 100),
      }));
  }, [data]);

  const filteredQuestions = useMemo(() => {
    const qs = selectedDetail?.questions ?? [];
    const term = questionSearch.trim().toLowerCase();
    return qs.filter((q) => {
      if (questionStatusFilter !== "all" && q.status !== questionStatusFilter) return false;
      if (questionPlatformFilter !== "all" && q.platform !== questionPlatformFilter) return false;
      if (term) {
        const hay = `${q.title} ${q.external_id} ${q.numeric_id} ${q.normalized_topics.join(" ")} ${q.raw_tags.join(" ")}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [selectedDetail, questionSearch, questionStatusFilter, questionPlatformFilter]);

  const strongCount = data?.summary?.PROFICIENT ?? 0;
  const focusCount =
    (data?.summary?.CONCEPTUAL_WEAKNESS ?? 0) +
    (data?.summary?.IMPLEMENTATION_WEAKNESS ?? 0) +
    (data?.summary?.LIMITED_PRACTICE ?? 0);
  const unexploredCount = data?.summary?.INSUFFICIENT_DATA ?? 0;
  const coverage = data?.coverage_summary;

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
                Follow the arrows from left to right to compare historical topic coverage with
                demonstrated proficiency across platforms.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Platform Filter Switcher */}
            <div
              role="group"
              aria-label="Knowledge Map platform filter"
              className="inline-flex rounded-xl p-0.5 border"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            >
              {PLATFORM_FILTER_OPTIONS.map((opt) => {
                const active = platformFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPlatformFilter(opt.id)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: active ? "var(--accent-soft)" : "transparent",
                      color: active ? "var(--accent-primary)" : "var(--text-secondary)",
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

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

        {/* 4-Card At-A-Glance Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="aurora-elevated p-3.5 flex items-center justify-between">
            <div>
              <div style={{ color: "var(--text-secondary)" }}>Unique Solved</div>
              <div className="text-[11px] mt-0.5" style={{ color: "var(--accent-peach)" }}>
                {coverage && coverage.historical_only_problems_count > 0
                  ? `${coverage.detailed_problems_count} detailed · ${coverage.historical_only_problems_count} hist`
                  : "Across filtered platform"}
              </div>
            </div>
            <span className="font-display text-xl font-bold" style={{ color: "var(--accent-peach)" }}>
              {coverage?.total_unique_solved ?? 0}
            </span>
          </div>

          <div className="aurora-elevated p-3.5 flex items-center justify-between">
            <div>
              <div style={{ color: "var(--text-secondary)" }}>Strong Topics</div>
              <div className="text-[11px] mt-0.5" style={{ color: "var(--color-success)" }}>
                Verified clean solves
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
              <div style={{ color: "var(--text-secondary)" }}>Limited Evidence</div>
              <div className="text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Under 3 detailed attempts
              </div>
            </div>
            <span className="font-display text-xl font-bold">{unexploredCount}</span>
          </div>
        </div>

        {/* Honest Data-Quality Note */}
        {coverage && (coverage.historical_only_problems_count > 0 || coverage.untagged_problems_count > 0) && (
          <div
            className="aurora-elevated px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[11px]"
            style={{ color: "var(--text-secondary)" }}
          >
            <History className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--color-info)" }} />
            <span>
              {coverage.historical_only_problems_count > 0 && (
                <>
                  <strong>{coverage.historical_only_problems_count}</strong> historically solved{" "}
                  problem{coverage.historical_only_problems_count === 1 ? "" : "s"} count toward
                  topic coverage only (never assumed first-attempt ACs or given fabricated accuracy).
                </>
              )}
              {coverage.historical_only_problems_count > 0 && coverage.untagged_problems_count > 0 && " "}
              {coverage.untagged_problems_count > 0 && (
                <>
                  <strong>{coverage.untagged_problems_count}</strong> imported problem
                  {coverage.untagged_problems_count === 1 ? "" : "s"} lack topic tags and are not yet
                  mapped to a node.
                </>
              )}
            </span>
          </div>
        )}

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
            Foresight separates <strong>coverage</strong> (historical solved + detailed problems)
            from <strong>proficiency</strong> (Bayesian-smoothed outcome over detailed submissions
            with real verdicts/attempts/mistakes). Historical solved-only records never inflate
            accuracy, first-attempt rate, or confidence. Prior:{" "}
            {data.formula_metadata.baseline_percent}%, alpha0 = {data.formula_metadata.alpha0},
            decay = {data.formula_metadata.recency_lambda_per_day}/day.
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
          selectedSlug={selectedSlug}
          statusFilter={statusFilter}
          onSelectConcept={handleInspectConcept}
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
                const isHistOnly =
                  concept.evidence_mode === "historical_only" ||
                  (concept.proficiency_available === false &&
                    (concept.unique_solved_count ?? 0) > 0);
                const meta =
                  DIAGNOSTIC_META[concept.diagnostic_status] ?? DIAGNOSTIC_META.INSUFFICIENT_DATA;
                const uniqueSolved = concept.unique_solved_count ?? concept.accepted_count;
                return (
                  <article
                    key={concept.slug}
                    onClick={() => handleInspectConcept(concept.slug)}
                    className="aurora-card aurora-card-interactive p-4 space-y-3 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className="px-2.5 py-0.5 rounded-full border text-[10px] font-semibold"
                        style={{
                          color: isHistOnly ? "var(--color-info)" : meta.color,
                          backgroundColor: isHistOnly ? "rgba(216, 199, 178, 0.1)" : meta.bg,
                          borderColor: isHistOnly ? "rgba(216, 199, 178, 0.28)" : meta.border,
                        }}
                      >
                        {isHistOnly ? "Limited Historical Data" : meta.label}
                      </span>
                      <span className="font-mono text-xs font-semibold">
                        {isHistOnly ? `${uniqueSolved} solved` : `${Math.round(concept.proficiency_score)}%`}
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
                          width: isHistOnly
                            ? `${Math.min(100, Math.max(8, uniqueSolved * 5))}%`
                            : `${Math.min(100, Math.max(4, concept.proficiency_score))}%`,
                          backgroundColor: isHistOnly ? "var(--color-info)" : meta.color,
                        }}
                      />
                    </div>

                    <div
                      className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <span>
                        {uniqueSolved} solved
                        {(concept.historical_only_solved_count ?? 0) > 0
                          ? ` (${concept.historical_only_solved_count} hist)`
                          : ` (${concept.distinct_problems_count} detailed)`}
                      </span>
                      <span>
                        {isHistOnly
                          ? "No attempt stats"
                          : `Conf: ${Math.round(concept.evidence_confidence * 100)}%`}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))
      )}

      {/* Interactive Topic Detail Inspector */}
      {selectedSlug && (
        <section
          className="aurora-card aurora-enter p-5 sm:p-6 space-y-5 text-xs"
          aria-label="Concept Proficiency Inspector"
        >
          {detailLoading && !selectedDetail ? (
            <div className="space-y-2.5">
              <div className="aurora-skeleton h-5 w-48" />
              <div className="aurora-skeleton h-28 w-full" />
            </div>
          ) : selectedDetail ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-base font-semibold">
                      {selectedDetail.name}
                    </h3>
                    {selectedDetail.proficiency_available === false ? (
                      <span
                        className="px-2.5 py-0.5 rounded-full border text-[10px] font-semibold"
                        style={{
                          color: "var(--color-info)",
                          backgroundColor: "rgba(216, 199, 178, 0.1)",
                          borderColor: "rgba(216, 199, 178, 0.3)",
                        }}
                      >
                        {(selectedDetail.unique_solved_count ?? 0) > 0
                          ? "Limited historical data"
                          : "Insufficient evidence"}
                      </span>
                    ) : (
                      <span
                        className="px-2.5 py-0.5 rounded-full border text-[10px] font-semibold"
                        style={{
                          color: (DIAGNOSTIC_META[selectedDetail.diagnostic_status] ?? DIAGNOSTIC_META.INSUFFICIENT_DATA).color,
                          backgroundColor: (DIAGNOSTIC_META[selectedDetail.diagnostic_status] ?? DIAGNOSTIC_META.INSUFFICIENT_DATA).bg,
                          borderColor: (DIAGNOSTIC_META[selectedDetail.diagnostic_status] ?? DIAGNOSTIC_META.INSUFFICIENT_DATA).border,
                        }}
                      >
                        {(DIAGNOSTIC_META[selectedDetail.diagnostic_status] ?? DIAGNOSTIC_META.INSUFFICIENT_DATA).label} ·{" "}
                        {Math.round(selectedDetail.proficiency_score)}%
                      </span>
                    )}
                  </div>
                  <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    {selectedDetail.proficiency_available === false &&
                    (selectedDetail.unique_solved_count ?? 0) > 0
                      ? "Historical solved problems confirm topic coverage here, but detailed attempt/verdict history is unavailable yet. Foresight will not fabricate accuracy or assume first-attempt solves."
                      : (
                          DIAGNOSTIC_META[selectedDetail.diagnostic_status] ??
                          DIAGNOSTIC_META.INSUFFICIENT_DATA
                        ).friendlyHint}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close concept inspector"
                  onClick={() => {
                    setSelectedSlug(null);
                    setSelectedDetail(null);
                  }}
                  className="aurora-btn-secondary p-1.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Coverage & Proficiency Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="aurora-elevated p-3">
                  <div style={{ color: "var(--text-secondary)" }}>Unique Solved</div>
                  <div className="font-display text-sm font-semibold mt-0.5">
                    {selectedDetail.unique_solved_count ?? selectedDetail.accepted_count}
                    {selectedDetail.unique_attempted_count != null
                      ? ` / ${selectedDetail.unique_attempted_count} practiced`
                      : ""}
                  </div>
                </div>
                <div className="aurora-elevated p-3">
                  <div style={{ color: "var(--text-secondary)" }}>Accuracy</div>
                  <div className="font-display text-sm font-semibold mt-0.5">
                    {selectedDetail.accuracy_percent != null
                      ? `${selectedDetail.accuracy_percent}%`
                      : "Insufficient evidence"}
                  </div>
                </div>
                <div className="aurora-elevated p-3">
                  <div style={{ color: "var(--text-secondary)" }}>First-Attempt AC</div>
                  <div className="font-display text-sm font-semibold mt-0.5">
                    {selectedDetail.first_attempt_ac_rate != null
                      ? `${selectedDetail.first_attempt_ac_rate}%`
                      : "—"}
                  </div>
                </div>
                <div className="aurora-elevated p-3">
                  <div style={{ color: "var(--text-secondary)" }}>Last Practiced</div>
                  <div className="font-display text-sm font-semibold mt-0.5">
                    {formatDateShort(selectedDetail.last_practiced_at)}
                  </div>
                </div>
              </div>

              {/* Breakdowns: Platform + Difficulty + Distinct Sub-Topics */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="aurora-elevated p-3.5 space-y-2">
                  <div className="font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Platform Breakdown
                  </div>
                  {Object.keys(selectedDetail.platform_breakdown ?? {}).length === 0 ? (
                    <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                      No problems recorded yet.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {Object.entries(selectedDetail.platform_breakdown ?? {}).map(([plat, info]) => {
                        const badge = PLATFORM_BADGE_STYLE[plat];
                        return (
                          <div key={plat} className="flex items-center justify-between text-[11px]">
                            <span style={{ color: badge?.color ?? "var(--text-primary)" }}>
                              {badge?.label ?? plat}
                            </span>
                            <span className="font-mono" style={{ color: "var(--text-secondary)" }}>
                              {info.solved} solved
                              {info.historical_only > 0 ? ` (${info.historical_only} hist)` : ""}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="aurora-elevated p-3.5 space-y-2">
                  <div className="font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Difficulty Distribution
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                    {(["easy", "medium", "hard", "unknown"] as const).map((band) => (
                      <div key={band} className="flex items-center justify-between">
                        <span className="capitalize" style={{ color: DIFFICULTY_COLOR[band] }}>
                          {band}
                        </span>
                        <span>{selectedDetail.difficulty_distribution?.[band] ?? 0}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="aurora-elevated p-3.5 space-y-2">
                  <div className="font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Sub-Concepts &amp; Errors
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(selectedDetail.score_breakdown?.normalized_topics ?? []).slice(0, 6).map((t) => (
                      <span
                        key={t.topic}
                        className="px-2 py-0.5 rounded-full border text-[10px]"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {t.topic} ({t.count})
                      </span>
                    ))}
                  </div>
                  <div className="text-[11px] pt-1" style={{ color: "var(--text-secondary)" }}>
                    Idea errors: <strong>{selectedDetail.score_breakdown?.conceptual_errors ?? 0}</strong>{" "}
                    · Bug errors: <strong>{selectedDetail.score_breakdown?.implementation_errors ?? 0}</strong>
                  </div>
                </div>
              </div>

              {/* Prerequisites */}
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
                        onClick={() => handleInspectConcept(pre.slug)}
                        className="aurora-elevated px-3 py-1.5 font-mono text-[11px] hover:border-[#FFC3A0]/50 border border-transparent transition-colors"
                      >
                        {pre.name}:{" "}
                        {pre.proficiency_available === false
                          ? `${pre.unique_solved_count ?? 0} solved (hist)`
                          : `${Math.round(pre.proficiency_score)}% (${pre.diagnostic_status})`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Repeated Mistakes / Fingerprints */}
              {selectedDetail.related_fingerprints.length > 0 && (
                <div className="space-y-2">
                  <div className="font-semibold" style={{ color: "var(--color-warning)" }}>
                    Repeated Mistakes ({selectedDetail.related_fingerprints.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedDetail.related_fingerprints.slice(0, 4).map((fp) => (
                      <div key={fp.id} className="aurora-elevated p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium truncate">{fp.category_name}</span>
                          <span className="font-mono text-[10px]" style={{ color: "var(--color-warning)" }}>
                            {fp.occurrence_count}×
                          </span>
                        </div>
                        <p className="text-[11px] line-clamp-2" style={{ color: "var(--text-secondary)" }}>
                          {fp.title}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recommendations */}
              {(selectedDetail.recommendations ?? []).length > 0 && (
                <div className="space-y-2">
                  <div
                    className="inline-flex items-center gap-1.5 font-semibold"
                    style={{ color: "var(--accent-peach)" }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Recommended Practice</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(selectedDetail.recommendations ?? []).map((rec) => (
                      <div key={rec.id} className="aurora-elevated p-3 flex items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          {rec.canonical_url ? (
                            <a
                              href={rec.canonical_url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-medium hover:underline inline-flex items-center gap-1"
                              style={{ color: "var(--text-primary)" }}
                            >
                              <span className="truncate">{rec.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ) : (
                            <span className="font-medium">{rec.title}</span>
                          )}
                          <p className="text-[11px] line-clamp-2" style={{ color: "var(--text-secondary)" }}>
                            {rec.reason}
                          </p>
                        </div>
                        <span className="font-mono text-[10px] shrink-0 uppercase" style={{ color: "var(--text-muted)" }}>
                          {rec.platform}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Searchable & Filterable Associated Questions List */}
              {(selectedDetail.questions ?? []).length > 0 && (
                <div className="space-y-3 pt-2 border-t" style={{ borderColor: "var(--border-row)" }}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold" style={{ color: "var(--text-primary)" }}>
                      Associated Questions ({filteredQuestions.length}
                      {selectedDetail.total_questions_count &&
                      selectedDetail.total_questions_count !== filteredQuestions.length
                        ? ` of ${selectedDetail.total_questions_count}`
                        : ""}
                      )
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search
                          className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
                          style={{ color: "var(--text-muted)" }}
                        />
                        <input
                          type="text"
                          value={questionSearch}
                          onChange={(e) => setQuestionSearch(e.target.value)}
                          placeholder="Search title or tag..."
                          aria-label="Search topic questions"
                          className="aurora-input pl-8 pr-3 py-1.5 text-[11px] w-44"
                        />
                      </div>
                      <select
                        value={questionStatusFilter}
                        onChange={(e) =>
                          setQuestionStatusFilter(e.target.value as "all" | "solved" | "attempted")
                        }
                        aria-label="Filter questions by status"
                        className="aurora-input px-2.5 py-1.5 text-[11px]"
                      >
                        <option value="all">All statuses</option>
                        <option value="solved">Solved</option>
                        <option value="attempted">Attempted</option>
                      </select>
                      {platformFilter === "all" && (
                        <select
                          value={questionPlatformFilter}
                          onChange={(e) => setQuestionPlatformFilter(e.target.value)}
                          aria-label="Filter questions by platform"
                          className="aurora-input px-2.5 py-1.5 text-[11px]"
                        >
                          <option value="all">All platforms</option>
                          <option value="leetcode">LeetCode</option>
                          <option value="codeforces">Codeforces</option>
                        </select>
                      )}
                    </div>
                  </div>

                  <div className="max-h-96 overflow-y-auto space-y-1.5 pr-1">
                    {filteredQuestions.map((q) => {
                      const pBadge = PLATFORM_BADGE_STYLE[q.platform];
                      return (
                        <div
                          key={`${q.platform}-${q.problem_id}`}
                          className="aurora-elevated px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span
                              className="px-2 py-0.5 rounded-full border text-[10px] font-medium shrink-0"
                              style={{
                                color: pBadge?.color ?? "var(--text-secondary)",
                                backgroundColor: pBadge?.bg ?? "transparent",
                                borderColor: pBadge?.border ?? "var(--border-subtle)",
                              }}
                            >
                              {pBadge?.label ?? q.platform}
                            </span>
                            {q.canonical_url ? (
                              <a
                                href={q.canonical_url}
                                target="_blank"
                                rel="noreferrer"
                                className="font-medium hover:underline inline-flex items-center gap-1 min-w-0"
                                style={{ color: "var(--text-primary)" }}
                              >
                                <span className="truncate">
                                  {q.numeric_id ? `${q.numeric_id}. ` : ""}
                                  {q.title}
                                </span>
                                <ExternalLink className="w-3 h-3 shrink-0" style={{ color: "var(--text-muted)" }} />
                              </a>
                            ) : (
                              <span className="font-medium truncate">
                                {q.numeric_id ? `${q.numeric_id}. ` : ""}
                                {q.title}
                              </span>
                            )}
                            {q.difficulty_label && (
                              <span
                                className="font-mono text-[10px] capitalize"
                                style={{ color: DIFFICULTY_COLOR[q.difficulty_band] }}
                              >
                                {q.difficulty_label}
                              </span>
                            )}
                          </div>

                          <div
                            className="flex flex-wrap items-center gap-2.5 text-[10px] font-mono"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            <span
                              style={{
                                color: q.status === "solved" ? "var(--color-success)" : "var(--color-warning)",
                              }}
                            >
                              {q.status === "solved" ? "Solved" : "Attempted"}
                            </span>
                            <span>
                              {q.source_mode === "historical"
                                ? "Historical"
                                : q.source_mode === "reconciled"
                                  ? "Reconciled"
                                  : "Detailed"}
                            </span>
                            {q.attempts_count != null && (
                              <span>
                                {q.attempts_count} att{q.attempts_count === 1 ? "" : "s"}
                              </span>
                            )}
                            {q.last_practiced_at && (
                              <span>{formatDateShort(q.last_practiced_at)}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {filteredQuestions.length === 0 && (
                      <div className="py-4 text-center text-[11px]" style={{ color: "var(--text-muted)" }}>
                        No questions match your current filter.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Optional Raw Formula Samples */}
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
                      Recent Problem Evidence (
                      {selectedDetail.score_breakdown.problem_samples.length})
                    </span>
                  </button>

                  <div className="space-y-1">
                    {selectedDetail.score_breakdown.problem_samples.map((p) => (
                      <div
                        key={p.problem_id}
                        className="aurora-elevated px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <span>
                          <strong>{p.title}</strong> ({p.attempts} attempt
                          {p.attempts > 1 ? "s" : ""})
                        </span>
                        <span
                          className="font-mono text-[11px]"
                          style={{ color: "var(--text-secondary)" }}
                        >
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
            </>
          ) : null}
        </section>
      )}

      {/* Practiced Topics Chart */}
      {practicedChartData.length > 0 && (
        <section className="aurora-card p-5 space-y-3">
          <h3
            className="font-display text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Your Topics at a Glance — Coverage &amp; Proficiency
          </h3>
          <div className="h-56">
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
