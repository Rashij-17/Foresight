import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookmarkCheck,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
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
import {
  getMistakeFingerprintDetail,
  listMistakeFingerprints,
  rebuildMistakeFingerprints,
  updateMistakeFingerprint,
} from "../api/analysis";
import { fetchKnowledgeMap } from "../api/knowledge";
import type {
  LifecycleStatusCode,
  MistakeFingerprintDetail,
  MistakeFingerprintItem,
} from "../types/analysis";
import type { ConceptMasteryItem } from "../types/knowledge";
import { getCategoryCoach } from "./mistakeCoachMeta";

const LIFECYCLE_META: Record<
  LifecycleStatusCode,
  {
    label: string;
    plainLabel: string;
    color: string;
  }
> = {
  recurring: {
    label: "Recurring",
    plainLabel: "Repeating habit",
    color: "var(--color-error)",
  },
  newly_detected: {
    label: "Newly Detected",
    plainLabel: "New watch-out",
    color: "var(--color-warning)",
  },
  under_revision: {
    label: "Under Revision",
    plainLabel: "Practicing fix",
    color: "var(--accent-peach)",
  },
  improving: {
    label: "Improving",
    plainLabel: "Getting better",
    color: "var(--color-info)",
  },
  resolved: {
    label: "Resolved",
    plainLabel: "Fixed",
    color: "var(--color-success)",
  },
  insufficient_evidence: {
    label: "Insufficient Evidence",
    plainLabel: "Needs more data",
    color: "var(--text-muted)",
  },
};

const EMPTY_SUMMARY: Record<LifecycleStatusCode, number> = {
  recurring: 0,
  newly_detected: 0,
  under_revision: 0,
  improving: 0,
  resolved: 0,
  insufficient_evidence: 0,
};

interface MistakeMemorySectionProps {
  refreshSignal: number;
  onError: (message: string) => void;
  onOpenKnowledgeMap?: () => void;
}

export function MistakeMemorySection({
  refreshSignal,
  onError,
  onOpenKnowledgeMap,
}: MistakeMemorySectionProps) {
  const [fingerprints, setFingerprints] = useState<MistakeFingerprintItem[]>([]);
  const [summary, setSummary] = useState<Record<LifecycleStatusCode, number>>(EMPTY_SUMMARY);
  const [weakConcepts, setWeakConcepts] = useState<ConceptMasteryItem[]>([]);
  const [lifecycleFilter, setLifecycleFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [rebuilding, setRebuilding] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<MistakeFingerprintDetail | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadFingerprints = useCallback(async () => {
    setLoading(true);
    try {
      const [fpRes, kmRes] = await Promise.all([
        listMistakeFingerprints({
          lifecycle_status: lifecycleFilter || undefined,
        }),
        fetchKnowledgeMap().catch(() => null),
      ]);
      setFingerprints(fpRes.results ?? []);
      setSummary({ ...EMPTY_SUMMARY, ...(fpRes.summary ?? {}) });
      if (kmRes?.concepts) {
        const focus = kmRes.concepts.filter(
          (c) =>
            c.diagnostic_status === "CONCEPTUAL_WEAKNESS" ||
            c.diagnostic_status === "IMPLEMENTATION_WEAKNESS" ||
            c.diagnostic_status === "LIMITED_PRACTICE"
        );
        setWeakConcepts(focus.slice(0, 5));
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load mistake memory.");
    } finally {
      setLoading(false);
    }
  }, [lifecycleFilter, onError]);

  useEffect(() => {
    void loadFingerprints();
  }, [loadFingerprints, refreshSignal]);

  async function handleRebuild() {
    setRebuilding(true);
    try {
      await rebuildMistakeFingerprints();
      setSelectedDetail(null);
      await loadFingerprints();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not rebuild mistake memory.");
    } finally {
      setRebuilding(false);
    }
  }

  async function handleInspect(id: number) {
    try {
      const detail = await getMistakeFingerprintDetail(id);
      setSelectedDetail(detail);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not load fingerprint detail.");
    }
  }

  async function handleAction(id: number, action: "confirm" | "dismiss" | "mark_revision") {
    setBusyId(id);
    try {
      const updated = await updateMistakeFingerprint(id, action);
      if (selectedDetail?.id === id) {
        setSelectedDetail(action === "dismiss" ? null : updated);
      }
      await loadFingerprints();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to update fingerprint.");
    } finally {
      setBusyId(null);
    }
  }

  const topBlocker = useMemo(() => {
    return (
      fingerprints.find((f) => f.lifecycle_status === "recurring") ??
      fingerprints.find((f) => f.lifecycle_status === "newly_detected") ??
      fingerprints[0] ??
      null
    );
  }, [fingerprints]);

  const categoryChartData = useMemo(() => {
    const counts = new Map<string, { name: string; count: number; color: string }>();
    for (const fp of fingerprints) {
      if (fp.lifecycle_status === "insufficient_evidence") continue;
      const coach = getCategoryCoach(fp.category_code, fp.category_name);
      const shortName = coach.plainTitle.split("&")[0].trim();
      const existing = counts.get(shortName);
      const color =
        fp.lifecycle_status === "resolved"
          ? "#AFC999"
          : fp.lifecycle_status === "recurring"
            ? "#C2432F"
            : "#FF9959";
      if (existing) {
        existing.count += fp.occurrence_count;
      } else {
        counts.set(shortName, { name: shortName, count: fp.occurrence_count, color });
      }
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count).slice(0, 5);
  }, [fingerprints]);

  const maxCategoryCount = useMemo(
    () => Math.max(1, ...categoryChartData.map((d) => d.count)),
    [categoryChartData]
  );

  const derivedTopicsToPractice = useMemo(() => {
    const topics = new Set<string>();
    for (const c of weakConcepts) topics.add(c.name.split("&")[0].trim());
    for (const fp of fingerprints) {
      if (fp.lifecycle_status === "resolved" || fp.lifecycle_status === "insufficient_evidence") {
        continue;
      }
      for (const tag of fp.related_concepts ?? []) {
        topics.add(tag.replace(/-/g, " "));
      }
      const coach = getCategoryCoach(fp.category_code, fp.category_name);
      coach.focusTopics.slice(0, 2).forEach((t) => topics.add(t));
    }
    return Array.from(topics).slice(0, 5);
  }, [weakConcepts, fingerprints]);

  const activeHabitsCount =
    (summary.recurring ?? 0) + (summary.newly_detected ?? 0) + (summary.under_revision ?? 0);
  const progressCount = (summary.improving ?? 0) + (summary.resolved ?? 0);

  return (
    <section
      className="space-y-10"
      aria-label="Personal Mistake Memory Fingerprints"
    >
      {/* Clean Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 fs-rule-bottom">
        <div className="space-y-1.5 max-w-2xl">
          <p className="fs-eyebrow">Step 1 · Recurring habits across all problems</p>
          <h2 className="text-[24px] md:text-[28px] font-medium tracking-[-0.03em]">
            Your mistake <em className="font-serif-accent font-normal">memory.</em>
          </h2>
          <p className="text-[14px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Foresight groups identical C++ bugs across LeetCode and Codeforces so you can see
            which habits keep repeating and track each one until it takes 4 clean solves to clear.
          </p>
        </div>

        <button
          type="button"
          disabled={rebuilding}
          onClick={() => void handleRebuild()}
          className="fs-btn-secondary min-h-[40px]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${rebuilding ? "animate-spin" : ""}`} />
          <span>{rebuilding ? "Syncing..." : "Sync Memory"}</span>
        </button>
      </div>

      {/* Spacious Editorial Briefing (2-column asymmetric, NO boxes inside boxes) */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-10 pb-10 fs-rule-bottom">
        {/* Top Focus Habit */}
        <div className="space-y-3">
          <p className="fs-eyebrow" style={{ color: "var(--color-error)" }}>
            Priority habit to fix
          </p>
          {topBlocker ? (
            <>
              <h3 className="text-[26px] md:text-[32px] font-medium tracking-[-0.035em] leading-[1.08]">
                {getCategoryCoach(topBlocker.category_code, topBlocker.category_name).plainTitle}
              </h3>
              <p className="text-[14px] leading-relaxed max-w-xl" style={{ color: "var(--text-secondary)" }}>
                {getCategoryCoach(topBlocker.category_code, topBlocker.category_name).interviewImpact}
              </p>
              <div
                className="pt-3 pl-4 border-l-2 text-[13px] leading-relaxed"
                style={{ borderColor: "var(--accent-orange)", color: "var(--text-primary)" }}
              >
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] block mb-1" style={{ color: "var(--accent-peach)" }}>
                  Pre-submit check
                </span>
                {getCategoryCoach(topBlocker.category_code, topBlocker.category_name).checklistTip}
              </div>
            </>
          ) : (
            <p className="text-[14px] leading-relaxed max-w-lg" style={{ color: "var(--text-secondary)" }}>
              No recurring mistakes tracked yet. Open any submission in{" "}
              <strong style={{ color: "var(--text-primary)" }}>Submissions</strong>, run static
              analysis, and your repeating habits will appear here automatically.
            </p>
          )}
        </div>

        {/* Right: Quiet Snapshot + Topics + Simple Chart */}
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-6 pb-5 fs-rule-bottom">
            <div>
              <p className="fs-eyebrow">Active habits</p>
              <p className="text-[32px] font-medium tracking-[-0.04em] leading-none mt-1.5" style={{ color: activeHabitsCount > 0 ? "var(--color-error)" : "var(--text-primary)" }}>
                {activeHabitsCount}
              </p>
            </div>
            <div>
              <p className="fs-eyebrow">Improving / fixed</p>
              <p className="text-[32px] font-medium tracking-[-0.04em] leading-none mt-1.5" style={{ color: "var(--color-success)" }}>
                {progressCount}
              </p>
            </div>
          </div>

          {derivedTopicsToPractice.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="fs-eyebrow">Drill next</p>
                {onOpenKnowledgeMap && (
                  <button
                    type="button"
                    onClick={onOpenKnowledgeMap}
                    className="text-xs transition-colors hover:text-[#FFC3A0]"
                    style={{ color: "var(--accent-peach)" }}
                  >
                    Open Skill Map ↗
                  </button>
                )}
              </div>
              <p className="text-[13px] leading-relaxed capitalize" style={{ color: "var(--text-secondary)" }}>
                {derivedTopicsToPractice.join("  ·  ")}
              </p>
            </div>
          )}

          {categoryChartData.length > 0 && (
            <div className="space-y-3.5 pt-2">
              <p className="fs-eyebrow">Most frequent</p>
              {categoryChartData.map((entry) => {
                const widthPct = Math.max(8, Math.round((entry.count / maxCategoryCount) * 100));
                return (
                  <div key={entry.name} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-4 text-[13px]">
                      <span className="truncate" style={{ color: "var(--text-primary)" }}>
                        {entry.name}
                      </span>
                      <span
                        className="font-mono text-[11px] tabular-nums shrink-0"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {entry.count}x
                      </span>
                    </div>
                    <div className="w-full h-[5px] rounded-full bg-[#242322] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: entry.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Calm Horizontal Status Filter Tabs (zero rainbow pills!) */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pb-3 fs-rule-bottom">
        <button
          type="button"
          onClick={() => setLifecycleFilter("")}
          className="inline-flex items-center gap-2 text-[13px] pb-1.5 border-b transition-colors"
          style={{
            borderColor: lifecycleFilter === "" ? "var(--accent-orange)" : "transparent",
            color: lifecycleFilter === "" ? "var(--text-primary)" : "var(--text-muted)",
          }}
        >
          All Habits
        </button>
        {(Object.entries(LIFECYCLE_META) as Array<
          [LifecycleStatusCode, (typeof LIFECYCLE_META)[LifecycleStatusCode]]
        >).map(([code, meta]) => {
          const active = lifecycleFilter === code;
          return (
            <button
              key={code}
              type="button"
              onClick={() => setLifecycleFilter(active ? "" : code)}
              className="inline-flex items-center gap-1.5 text-[13px] pb-1.5 border-b transition-colors"
              style={{
                borderColor: active ? meta.color : "transparent",
                color: active ? "var(--text-primary)" : "var(--text-muted)",
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: meta.color, opacity: (summary[code] ?? 0) > 0 || active ? 1 : 0.35 }}
              />
              <span>
                {meta.label}: {summary[code] ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Pattern History Inspector (only when user clicks Inspect Pattern) */}
      {selectedDetail && (
        <div
          className="fs-enter rounded-xl border p-6 sm:p-7 space-y-5"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderColor: "var(--border-control)",
          }}
          aria-label="Fingerprint Inspector"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="fs-eyebrow" style={{ color: "var(--accent-peach)" }}>
                Pattern history
              </p>
              <h3 className="text-[20px] font-medium tracking-[-0.02em]">
                {getCategoryCoach(selectedDetail.category_code, selectedDetail.category_name).plainTitle}
              </h3>
              <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
                Seen <strong style={{ color: "var(--text-primary)" }}>{selectedDetail.occurrence_count} time(s)</strong>{" "}
                across <strong style={{ color: "var(--text-primary)" }}>{selectedDetail.distinct_problem_count} problem(s)</strong>{" "}
                · {selectedDetail.independent_clean_streak}/4 clean solves toward marking this fixed.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close fingerprint inspector"
              onClick={() => setSelectedDetail(null)}
              className="fs-circle-btn !w-9 !h-9"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            className="pl-4 py-1 border-l-2 text-[13px] leading-relaxed"
            style={{ borderColor: "var(--color-success)", color: "var(--text-secondary)" }}
          >
            <strong style={{ color: "var(--color-success)" }}>Rule to remember:</strong>{" "}
            {getCategoryCoach(selectedDetail.category_code, selectedDetail.category_name).checklistTip}
          </div>

          {selectedDetail.history_snapshots.length > 0 && (
            <div className="h-32">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={selectedDetail.history_snapshots}>
                  <CartesianGrid stroke="rgba(255, 255, 255, 0.05)" vertical={false} />
                  <XAxis
                    dataKey="window_date"
                    tick={{ fill: "#AAA69F", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: "#AAA69F", fontSize: 11 }}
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
                    dataKey="occurrences_in_window"
                    name="Occurrences"
                    fill="#FF9959"
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {selectedDetail.occurrences.length > 0 && (
            <div className="space-y-1.5 pt-3 fs-rule-top">
              <p className="fs-eyebrow mb-2">Where this happened</p>
              {selectedDetail.occurrences.map((occ) => (
                <div
                  key={occ.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 border-b text-[13px]"
                  style={{ borderColor: "var(--border-row)" }}
                >
                  <span>
                    <strong className="font-medium">{occ.problem_title}</strong>{" "}
                    <span className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
                      · {occ.platform.toUpperCase()} {occ.verdict}
                    </span>
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
                    {occ.start_line ? `Line ${occ.start_line}` : "General"}
                  </span>
                </div>
              ))}
            </div>
          )}

          {selectedDetail.normalized_ast_tokens.length > 0 && (
            <details className="pt-2">
              <summary
                className="font-mono text-[11px] uppercase tracking-[0.1em] hover:text-[#FFC3A0] transition-colors"
                style={{ color: "var(--text-muted)" }}
              >
                Technical code signature ({selectedDetail.normalized_ast_tokens.length} tokens)
              </summary>
              <div className="flex flex-wrap gap-1.5 mt-3">
                {selectedDetail.normalized_ast_tokens.slice(0, 12).map((tok, i) => (
                  <code
                    key={`${tok}-${i}`}
                    className="px-2 py-0.5 rounded bg-[#101010] border border-[#30302E] text-[11px]"
                    style={{ color: "var(--accent-peach)" }}
                  >
                    {tok}
                  </code>
                ))}
              </div>
            </details>
          )}
        </div>
      )}

      {/* Calm Hairline-Separated Habit List (replaces cramped 2-col boxed grid) */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((item) => (
            <div key={item} className="fs-skeleton h-20 w-full" />
          ))}
        </div>
      ) : fingerprints.length === 0 ? (
        <p className="text-[14px] py-4 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          No mistake patterns recorded yet. Analyze a C++ submission or click{" "}
          <strong style={{ color: "var(--text-primary)" }}>Sync Memory</strong> to group recurring
          bugs across your history.
        </p>
      ) : (
        <div className="divide-y" style={{ borderColor: "var(--border-row)" }}>
          {fingerprints.map((fp) => {
            const meta = LIFECYCLE_META[fp.lifecycle_status] ?? LIFECYCLE_META.newly_detected;
            const coach = getCategoryCoach(fp.category_code, fp.category_name);
            const progressPct = Math.min(100, Math.round((fp.independent_clean_streak / 4) * 100));
            return (
              <article
                key={fp.id}
                className="py-6 flex flex-col md:flex-row md:items-center justify-between gap-6"
              >
                <div className="space-y-2.5 min-w-0 flex-1 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em]"
                      style={{ color: meta.color }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      {meta.plainLabel}
                    </span>
                    <span className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {fp.occurrence_count}x across {fp.distinct_problem_count} problem(s)
                    </span>
                  </div>

                  <div>
                    <h3 className="text-[18px] font-medium tracking-[-0.015em]">
                      {coach.plainTitle}
                    </h3>
                    <p
                      className="text-[13px] mt-0.5 leading-relaxed"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {fp.title}
                    </p>
                  </div>

                  {/* Minimal single-line progress bar */}
                  <div className="flex items-center gap-3 pt-0.5 max-w-sm">
                    <div className="flex-1 h-[3px] rounded-full bg-[#242322] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(4, progressPct)}%`,
                          background:
                            fp.lifecycle_status === "resolved"
                              ? "var(--color-success)"
                              : "linear-gradient(90deg, #C2432F, #FFC3A0)",
                        }}
                      />
                    </div>
                    <span className="font-mono text-[11px] shrink-0" style={{ color: "var(--color-success)" }}>
                      {fp.independent_clean_streak}/4 clean
                    </span>
                  </div>
                </div>

                {/* Right-aligned quiet actions */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleInspect(fp.id)}
                    className="fs-btn-secondary min-h-[36px]"
                  >
                    Inspect Pattern
                  </button>
                  <button
                    type="button"
                    disabled={busyId === fp.id}
                    onClick={() => void handleAction(fp.id, "mark_revision")}
                    className="fs-btn-secondary min-h-[36px]"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5" />
                    <span>Revise</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === fp.id}
                    onClick={() => void handleAction(fp.id, "confirm")}
                    className="fs-btn-secondary min-h-[36px]"
                    style={{ color: "var(--color-success)" }}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Confirm</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === fp.id}
                    onClick={() => void handleAction(fp.id, "dismiss")}
                    className="fs-btn-secondary min-h-[36px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Dismiss</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
