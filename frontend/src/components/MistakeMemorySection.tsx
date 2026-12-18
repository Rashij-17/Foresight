import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  Fingerprint,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
    bg: string;
    border: string;
  }
> = {
  recurring: {
    label: "Recurring",
    plainLabel: "Happening Repeatedly",
    color: "var(--color-error)",
    bg: "rgba(255, 144, 118, 0.11)",
    border: "rgba(255, 144, 118, 0.32)",
  },
  newly_detected: {
    label: "Newly Detected",
    plainLabel: "Watch Out (New)",
    color: "var(--color-warning)",
    bg: "rgba(235, 190, 125, 0.11)",
    border: "rgba(235, 190, 125, 0.32)",
  },
  under_revision: {
    label: "Under Revision",
    plainLabel: "Practicing Fix",
    color: "var(--accent-peach)",
    bg: "rgba(255, 119, 83, 0.11)",
    border: "rgba(255, 195, 160, 0.32)",
  },
  improving: {
    label: "Improving",
    plainLabel: "Getting Better",
    color: "var(--color-info)",
    bg: "rgba(216, 199, 178, 0.10)",
    border: "rgba(216, 199, 178, 0.28)",
  },
  resolved: {
    label: "Resolved",
    plainLabel: "Fixed / Mastered",
    color: "var(--color-success)",
    bg: "rgba(175, 201, 153, 0.11)",
    border: "rgba(175, 201, 153, 0.32)",
  },
  insufficient_evidence: {
    label: "Insufficient Evidence",
    plainLabel: "Needs More Attempts",
    color: "var(--text-muted)",
    bg: "rgba(170, 166, 159, 0.10)",
    border: "rgba(170, 166, 159, 0.25)",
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
    return Array.from(counts.values()).sort((a, b) => b.count - a.count).slice(0, 6);
  }, [fingerprints]);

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
    return Array.from(topics).slice(0, 6);
  }, [weakConcepts, fingerprints]);

  const activeHabitsCount =
    (summary.recurring ?? 0) + (summary.newly_detected ?? 0) + (summary.under_revision ?? 0);
  const progressCount = (summary.improving ?? 0) + (summary.resolved ?? 0);

  return (
    <section
      className="aurora-card p-5 sm:p-6 space-y-5"
      aria-label="Personal Mistake Memory Fingerprints"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Fingerprint className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
          <div>
            <h2 className="font-display text-sm font-semibold">
              Your Interview Mistake Coach &amp; Habit Tracker
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
              What repeatedly costs you accepted solutions in Google/Amazon/OpenAI-style rounds,
              which topics to drill next, and how close each habit is to being fixed.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={rebuilding}
          onClick={() => void handleRebuild()}
          className="aurora-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${rebuilding ? "animate-spin" : ""}`} />
          <span>{rebuilding ? "Syncing Memory..." : "Sync Memory"}</span>
        </button>
      </div>

      {/* 3-Card Plain-English Interview Coaching Briefing */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 text-xs">
        {/* Card 1: #1 Mistake Hurting Interviews */}
        <div
          className="aurora-elevated p-4 space-y-2 border"
          style={{
            borderColor: topBlocker
              ? "rgba(255, 144, 118, 0.30)"
              : "var(--border-subtle)",
          }}
        >
          <div className="flex items-center gap-1.5 font-semibold" style={{ color: "var(--color-error)" }}>
            <Target className="w-3.5 h-3.5" />
            <span>#1 Habit to Fix Before Interviews</span>
          </div>
          {topBlocker ? (
            <>
              <div className="font-display text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                {getCategoryCoach(topBlocker.category_code, topBlocker.category_name).plainTitle}
              </div>
              <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                {getCategoryCoach(topBlocker.category_code, topBlocker.category_name).interviewImpact}
              </p>
              <div className="pt-1 text-[11px] font-medium" style={{ color: "var(--color-warning)" }}>
                Pre-submit habit:{" "}
                {getCategoryCoach(topBlocker.category_code, topBlocker.category_name).checklistTip}
              </div>
            </>
          ) : (
            <p style={{ color: "var(--text-secondary)" }}>
              No recurring mistakes recorded yet. Submit or analyze a solution to build your
              personal interview habit briefing.
            </p>
          )}
        </div>

        {/* Card 2: Topics to Practice Next */}
        <div className="aurora-elevated p-4 space-y-2.5 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 font-semibold" style={{ color: "var(--accent-primary)" }}>
              <Sparkles className="w-3.5 h-3.5" />
              <span>Topics You Should Drill Next</span>
            </div>
            {derivedTopicsToPractice.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {derivedTopicsToPractice.map((topic) => (
                  <span
                    key={topic}
                    className="px-2.5 py-1 rounded-lg border text-[11px] font-medium capitalize"
                    style={{
                      borderColor: "rgba(255, 195, 160, 0.28)",
                      backgroundColor: "rgba(255, 119, 83, 0.08)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {topic}
                  </span>
                ))}
              </div>
            ) : (
              <p style={{ color: "var(--text-secondary)" }}>
                Solve and analyze problems across Arrays, Binary Search, Trees, or DP to unlock
                targeted topic focus areas.
              </p>
            )}
            <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Pick medium problems in these topics and verify edge cases before hitting submit.
            </p>
          </div>

          {onOpenKnowledgeMap && (
            <button
              type="button"
              onClick={onOpenKnowledgeMap}
              className="inline-flex items-center gap-1 text-[11px] font-semibold hover:underline self-start"
              style={{ color: "var(--accent-primary)" }}
            >
              <span>See full visual Skill Tree</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Card 3: Visual Breakdown Chart or Progress */}
        <div className="aurora-elevated p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: "var(--color-success)" }}>
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Improvement Snapshot</span>
            </span>
            <span className="font-mono text-[11px]" style={{ color: "var(--text-secondary)" }}>
              {activeHabitsCount} active • {progressCount} improving/fixed
            </span>
          </div>

          {categoryChartData.length > 0 ? (
            <div className="h-28 pt-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData} layout="vertical" margin={{ left: 4, right: 12 }}>
                  <CartesianGrid stroke="rgba(255, 255, 255, 0.05)" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} hide />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={95}
                    tick={{ fill: "#BCB8B2", fontSize: 10 }}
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
                  <Bar dataKey="count" name="Occurrences" radius={[0, 4, 4, 0]}>
                    {categoryChartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="pt-2 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              As you practice across problems, this chart highlights which coding mistakes appear
              most often vs. which ones you&rsquo;ve fixed.
            </p>
          )}
        </div>
      </div>

      {/* Lifecycle Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setLifecycleFilter("")}
          className="px-3 py-1 rounded-full border text-[11px] font-medium transition-colors"
          style={{
            borderColor: lifecycleFilter === "" ? "var(--accent-primary)" : "var(--border-subtle)",
            backgroundColor: lifecycleFilter === "" ? "var(--accent-soft)" : "var(--bg-elevated)",
            color: lifecycleFilter === "" ? "var(--accent-primary)" : "var(--text-secondary)",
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
              className="px-3 py-1 rounded-full border text-[11px] font-medium transition-colors"
              style={{
                borderColor: active ? meta.color : meta.border,
                backgroundColor: active ? meta.bg : "transparent",
                color: meta.color,
              }}
            >
              {meta.label}: {summary[code] ?? 0}
            </button>
          );
        })}
      </div>

      {/* Selected Fingerprint Inspector */}
      {selectedDetail && (
        <div
          className="aurora-elevated aurora-enter p-4 space-y-3 text-xs border"
          style={{ borderColor: "var(--border-accent)" }}
          aria-label="Fingerprint Inspector"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold">
                {getCategoryCoach(selectedDetail.category_code, selectedDetail.category_name).plainTitle}{" "}
                — Pattern History
              </h3>
              <p className="mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Seen <strong>{selectedDetail.occurrence_count} time(s)</strong> across{" "}
                <strong>{selectedDetail.distinct_problem_count} problem(s)</strong> •{" "}
                {selectedDetail.independent_clean_streak}/4 clean solves on new problems toward
                marking this fixed.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close fingerprint inspector"
              onClick={() => setSelectedDetail(null)}
              className="aurora-btn-secondary p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            className="rounded-xl p-3 border"
            style={{
              borderColor: "rgba(175, 201, 153, 0.28)",
              backgroundColor: "rgba(175, 201, 153, 0.06)",
            }}
          >
            <strong style={{ color: "var(--color-success)" }}>Interview Habit Rule:</strong>{" "}
            {getCategoryCoach(selectedDetail.category_code, selectedDetail.category_name).checklistTip}
          </div>

          {selectedDetail.history_snapshots.length > 0 && (
            <div className="h-32 pt-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={selectedDetail.history_snapshots}>
                  <CartesianGrid stroke="rgba(255, 255, 255, 0.05)" vertical={false} />
                  <XAxis
                    dataKey="window_date"
                    tick={{ fill: "#AAA69F", fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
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
                    dataKey="occurrences_in_window"
                    name="Mistakes on Date"
                    fill="#FF9959"
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {selectedDetail.occurrences.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: "var(--border-subtle)" }}>
              <span className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                Problems Where This Happened
              </span>
              {selectedDetail.occurrences.map((occ) => (
                <div
                  key={occ.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 bg-[#101010]/70"
                >
                  <span>
                    <strong>{occ.problem_title}</strong> ({occ.platform.toUpperCase()} •{" "}
                    {occ.verdict})
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: "var(--text-secondary)" }}>
                    {occ.start_line ? `Line ${occ.start_line}` : "General"}
                  </span>
                </div>
              ))}
            </div>
          )}

          {selectedDetail.normalized_ast_tokens.length > 0 && (
            <div className="space-y-1 pt-2 border-t" style={{ borderColor: "var(--border-subtle)" }}>
              <span className="text-[10px]" style={{ color: "var(--text-secondary)" }}>
                Code structure fingerprint (used to link similar bugs across platforms):
              </span>
              <div className="flex flex-wrap gap-1">
                {selectedDetail.normalized_ast_tokens.slice(0, 12).map((tok, i) => (
                  <code
                    key={`${tok}-${i}`}
                    className="px-2 py-0.5 rounded bg-[#101010] border border-[#30302E] text-[10px]"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    {tok}
                  </code>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Human-Readable Habit Cards */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[1, 2].map((item) => (
            <div key={item} className="aurora-skeleton h-32 w-full" />
          ))}
        </div>
      ) : fingerprints.length === 0 ? (
        <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          No mistake patterns recorded yet. Analyze C++ submissions or click{" "}
          <strong style={{ color: "var(--text-primary)" }}>Sync Memory</strong> to build your
          interview readiness tracker.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {fingerprints.map((fp) => {
            const meta = LIFECYCLE_META[fp.lifecycle_status] ?? LIFECYCLE_META.newly_detected;
            const coach = getCategoryCoach(fp.category_code, fp.category_name);
            const progressPct = Math.min(100, Math.round((fp.independent_clean_streak / 4) * 100));
            return (
              <article
                key={fp.id}
                className="aurora-elevated aurora-card-interactive p-4 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="px-2.5 py-0.5 rounded-full border text-[11px] font-semibold"
                      style={{
                        color: meta.color,
                        backgroundColor: meta.bg,
                        borderColor: meta.border,
                      }}
                    >
                      {meta.plainLabel}
                    </span>
                    <span className="font-mono text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      {fp.occurrence_count}x across {fp.distinct_problem_count} problem(s)
                    </span>
                  </div>

                  <div>
                    <h3 className="font-display text-sm font-semibold">{coach.plainTitle}</h3>
                    <p
                      className="text-xs mt-1 leading-relaxed"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {fp.title}
                    </p>
                  </div>

                  {/* Clean Streak Progress Bar */}
                  <div className="space-y-1">
                    <div
                      className="flex items-center justify-between text-[11px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <span>Clean solves after fixing</span>
                      <span className="font-mono" style={{ color: "var(--color-success)" }}>
                        {fp.independent_clean_streak}/4 problems
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#242322] overflow-hidden">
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
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    {(fp.related_concepts.length ? fp.related_concepts : coach.focusTopics)
                      .slice(0, 4)
                      .map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-md bg-[#101010]/80 border border-[#30302E] capitalize"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {tag.replace(/-/g, " ")}
                        </span>
                      ))}
                  </div>
                </div>

                <div
                  className="pt-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <button
                    type="button"
                    onClick={() => void handleInspect(fp.id)}
                    className="inline-flex items-center gap-1 font-medium hover:underline"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Inspect Pattern</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === fp.id}
                      onClick={() => void handleAction(fp.id, "mark_revision")}
                      className="aurora-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[10px]"
                    >
                      <BookmarkCheck className="w-3 h-3" />
                      <span>Revise</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === fp.id}
                      onClick={() => void handleAction(fp.id, "confirm")}
                      className="aurora-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[10px]"
                      style={{ color: "var(--color-success)" }}
                    >
                      <ShieldCheck className="w-3 h-3" />
                      <span>Confirm</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === fp.id}
                      onClick={() => void handleAction(fp.id, "dismiss")}
                      className="aurora-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[10px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Dismiss</span>
                    </button>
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
