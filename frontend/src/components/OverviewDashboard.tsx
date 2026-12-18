import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { listMistakeFingerprints } from "../api/analysis";
import type { HealthResponse } from "../api/health";
import { listSubmissions } from "../api/submissions";
import type { MistakeFingerprintItem } from "../types/analysis";
import type { AuthUser, UserProfile } from "../types/auth";
import type { NavSectionId } from "../types/navigation";
import type { SubmissionItem } from "../types/submissions";
import { formatRelativeTime, PLATFORM_SHORT, VERDICT_META } from "./editorialMeta";
import { AgentRunsPanel } from "./AgentRunsPanel";
import { HeroPatternSection, type HeroSlide } from "./HeroPatternSection";
import { OverviewAnalytics } from "./OverviewAnalytics";

interface OverviewDashboardProps {
  user: AuthUser;
  profile: UserProfile;
  health: HealthResponse | null;
  healthLoading: boolean;
  healthError: string | null;
  onRecheckHealth: () => void;
  motionPaused: boolean;
  onNavigate: (section: NavSectionId, opts?: { submissionId?: number; verdict?: string }) => void;
}

interface DayBucket {
  key: string;
  label: string;
  fullLabel: string;
  submissions: SubmissionItem[];
}

export function OverviewDashboard({
  user,
  profile,
  health,
  healthLoading,
  healthError,
  onRecheckHealth,
  motionPaused,
  onNavigate,
}: OverviewDashboardProps) {
  const [recentSubmissions, setRecentSubmissions] = useState<SubmissionItem[]>([]);
  const [fingerprints, setFingerprints] = useState<MistakeFingerprintItem[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [activityWindow, setActivityWindow] = useState<7 | 30>(7);
  const [selectedDay, setSelectedDay] = useState<DayBucket | null>(null);
  const [hoveredDayKey, setHoveredDayKey] = useState<string | null>(null);

  const loadOverviewFeeds = useCallback(async () => {
    setFeedLoading(true);
    try {
      const [subRes, fpRes] = await Promise.all([
        listSubmissions().catch(() => null),
        listMistakeFingerprints().catch(() => null),
      ]);
      if (subRes && Array.isArray(subRes.results)) {
        setRecentSubmissions(subRes.results);
      } else {
        setRecentSubmissions([]);
      }
      if (fpRes && Array.isArray(fpRes.results)) {
        setFingerprints(fpRes.results);
      } else {
        setFingerprints([]);
      }
    } finally {
      setFeedLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverviewFeeds();
  }, [loadOverviewFeeds]);

  const dayBuckets = useMemo<DayBucket[]>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const buckets: DayBucket[] = [];
    const map = new Map<string, DayBucket>();

    for (let offset = activityWindow - 1; offset >= 0; offset--) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
      const label =
        activityWindow === 7
          ? d.toLocaleDateString("en-US", { weekday: "short" })
          : String(d.getDate());
      const fullLabel = d.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      });
      const bucket: DayBucket = { key, label, fullLabel, submissions: [] };
      buckets.push(bucket);
      map.set(key, bucket);
    }

    for (const sub of recentSubmissions) {
      const dt = new Date(sub.submitted_at);
      if (Number.isNaN(dt.getTime())) continue;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
        dt.getDate()
      ).padStart(2, "0")}`;
      const target = map.get(key);
      if (target) {
        target.submissions.push(sub);
      }
    }

    return buckets;
  }, [recentSubmissions, activityWindow]);

  const maxCount = useMemo(
    () => Math.max(1, ...dayBuckets.map((b) => b.submissions.length)),
    [dayBuckets]
  );

  const totalInWindow = useMemo(
    () => dayBuckets.reduce((acc, b) => acc + b.submissions.length, 0),
    [dayBuckets]
  );

  const hoveredBucket = useMemo(
    () => dayBuckets.find((b) => b.key === hoveredDayKey) ?? null,
    [dayBuckets, hoveredDayKey]
  );

  const handleHeroAction = (slide: HeroSlide) => {
    if (slide.actionType === "patterns") {
      onNavigate("mistakes");
    } else if (slide.actionType === "submissions") {
      onNavigate("submissions", slide.verdictFilter ? { verdict: slide.verdictFilter } : undefined);
    } else if (slide.actionType === "practice") {
      onNavigate("recommendations");
    } else {
      onNavigate("integrations");
    }
  };

  return (
    <div className="space-y-0">
      {/* Signature Hero Section */}
      <HeroPatternSection
        fingerprints={fingerprints}
        submissions={recentSubmissions}
        loading={feedLoading}
        motionPaused={motionPaused}
        onAction={handleHeroAction}
      />

      {/* Asymmetric Two-Column Lower Section (60% Recent Submissions / 40% Activity Bars) */}
      <section className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-10 lg:gap-[6%] py-10">
        {/* LEFT: Recent Submissions */}
        <div>
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h2 className="text-[22px] md:text-[24px] font-medium tracking-[-0.03em]">
              Recent submissions
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("submissions")}
              className="text-[13px] transition-colors hover:text-[#FFC3A0] inline-flex items-center gap-1"
              style={{ color: "var(--text-secondary)" }}
            >
              <span>View all</span>
              <span aria-hidden="true">↗</span>
            </button>
          </div>

          {feedLoading ? (
            <div className="space-y-1">
              {[1, 2, 3, 4].map((slot) => (
                <div
                  key={slot}
                  className="py-4 flex items-center gap-4 border-b"
                  style={{ borderColor: "var(--border-row)" }}
                >
                  <div className="fs-skeleton h-4 w-7" />
                  <div className="fs-skeleton h-4 flex-1 max-w-[240px]" />
                  <div className="fs-skeleton h-4 w-20" />
                  <div className="fs-skeleton h-4 w-12" />
                </div>
              ))}
            </div>
          ) : recentSubmissions.length === 0 ? (
            <div className="py-8 fs-rule-bottom space-y-2">
              <p className="text-[14px]" style={{ color: "var(--text-secondary)" }}>
                No recent submissions yet. Connect Codeforces or paste a C++ solution to populate
                your stream.
              </p>
              <button
                type="button"
                onClick={() => onNavigate("submissions")}
                className="text-xs font-medium underline underline-offset-4 transition-colors hover:text-[#FFC3A0]"
                style={{ color: "var(--accent-peach)" }}
              >
                Open Submissions ↗
              </button>
            </div>
          ) : (
            <div>
              {recentSubmissions.slice(0, 6).map((sub) => {
                const vMeta = VERDICT_META[sub.verdict] ?? VERDICT_META.UNKNOWN;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onNavigate("submissions", { submissionId: sub.id })}
                    className="fs-row min-h-[54px]"
                  >
                    <span
                      className="font-mono text-[13px] w-8 shrink-0 hidden sm:inline"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {PLATFORM_SHORT[sub.platform] ?? sub.platform.slice(0, 2).toUpperCase()}
                    </span>
                    <span
                      className="font-medium text-[15px] flex-1 min-w-0 truncate"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {sub.problem.title}
                    </span>
                    <span
                      className="text-[12px] sm:text-[13px] shrink-0"
                      style={{ color: vMeta.color }}
                    >
                      {vMeta.label}
                    </span>
                    <span
                      className="font-mono text-[11px] shrink-0 w-16 text-right hidden sm:inline"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {formatRelativeTime(sub.submitted_at)}
                    </span>
                    <span
                      className="fs-arrow text-sm shrink-0"
                      style={{ color: "var(--text-secondary)" }}
                      aria-hidden="true"
                    >
                      ↗
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT: Coding Activity Bar Chart */}
        <div className="flex flex-col">
          <div className="flex items-baseline justify-between gap-3 mb-2">
            <h2 className="text-[22px] md:text-[24px] font-medium tracking-[-0.03em]">
              Attempts
            </h2>
            <div className="inline-flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.1em]">
              <button
                type="button"
                onClick={() => setActivityWindow(7)}
                className="transition-colors min-h-[32px]"
                style={{
                  color: activityWindow === 7 ? "var(--accent-peach)" : "var(--text-muted)",
                }}
              >
                {activityWindow === 7 ? "· 7d" : "7d"}
              </button>
              <button
                type="button"
                onClick={() => setActivityWindow(30)}
                className="transition-colors min-h-[32px]"
                style={{
                  color: activityWindow === 30 ? "var(--accent-peach)" : "var(--text-muted)",
                }}
              >
                {activityWindow === 30 ? "· 30d" : "30d"}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 mb-6">
            <span className="fs-eyebrow">
              Last {activityWindow} days · {totalInWindow} total
            </span>
            {hoveredBucket && (
              <span
                className="font-mono text-[11px]"
                style={{ color: "var(--accent-peach)" }}
              >
                {hoveredBucket.fullLabel}: {hoveredBucket.submissions.length}
              </span>
            )}
          </div>

          <div className="relative fs-bars-grid h-[156px] flex items-end justify-between gap-1.5 pt-6 pb-0 px-1 fs-rule-bottom">
            {dayBuckets.map((bucket, i) => {
              const count = bucket.submissions.length;
              const pct = count === 0 ? 0 : Math.max(12, Math.round((count / maxCount) * 86));
              const showLabel =
                activityWindow === 7 || i === 0 || i === dayBuckets.length - 1 || i % 6 === 0;
              return (
                <button
                  key={bucket.key}
                  type="button"
                  onClick={() => {
                    if (count > 0) setSelectedDay(bucket);
                  }}
                  onMouseEnter={() => setHoveredDayKey(bucket.key)}
                  onMouseLeave={() => setHoveredDayKey(null)}
                  onFocus={() => setHoveredDayKey(bucket.key)}
                  onBlur={() => setHoveredDayKey(null)}
                  aria-label={`${bucket.fullLabel} ${count} attempts`}
                  className="group relative flex-1 h-full flex flex-col justify-end items-center focus-visible:outline-offset-0"
                  style={{ cursor: count > 0 ? "pointer" : "default" }}
                >
                  {activityWindow === 7 && count > 0 && (
                    <span
                      className="font-mono text-[11px] mb-1.5 transition-colors group-hover:text-[#F6F2EA]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {count}
                    </span>
                  )}
                  <div
                    className={count > 0 ? "fs-bar w-full max-w-[34px]" : "w-full max-w-[34px]"}
                    style={{
                      height: count > 0 ? `${pct}%` : "2px",
                      backgroundColor: count === 0 ? "rgba(255,255,255,0.06)" : undefined,
                      animationDelay: `${Math.min(i * 22, 320)}ms`,
                    }}
                  />
                  {showLabel && (
                    <span
                      className="absolute top-[calc(100%+10px)] font-mono text-[10px] sm:text-[11px] whitespace-nowrap"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {bucket.label}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="h-8" />
        </div>
      </section>

      {/* Core Diagnostic Modules — Editorial Index */}
      <section className="py-10 fs-rule-top space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <p className="fs-eyebrow mb-1">Core modules</p>
            <h2 className="text-[22px] md:text-[24px] font-medium tracking-[-0.03em]">
              Explore your <em className="font-serif-accent font-normal">diagnostics.</em>
            </h2>
          </div>
        </div>

        <div className="divide-y" style={{ borderColor: "var(--border-row)" }}>
          {[
            {
              index: "01",
              title: "Mistake Intelligence",
              detail: "Six-layer C++ findings, recurring AST fingerprints, and habit lifecycle tracking.",
              target: "mistakes" as NavSectionId,
            },
            {
              index: "02",
              title: "Knowledge Map",
              detail: "18-concept DSA skill tree with Bayesian proficiency and prerequisite diagnostics.",
              target: "knowledge" as NavSectionId,
            },
            {
              index: "03",
              title: "Practice & Revision",
              detail: "Targeted revision queue from recurring mistakes plus auto-saved C++ workspace.",
              target: "recommendations" as NavSectionId,
            },
            {
              index: "04",
              title: "Platform Integrations",
              detail: "Official Codeforces API sync, authorized sources, and CSV bulk import.",
              target: "integrations" as NavSectionId,
            },
          ].map((mod) => (
            <button
              key={mod.index}
              type="button"
              onClick={() => onNavigate(mod.target)}
              className="fs-row py-5"
            >
              <span
                className="font-mono text-[11px] w-8 shrink-0"
                style={{ color: "var(--accent-peach)" }}
              >
                {mod.index}
              </span>
              <span
                className="font-medium text-[16px] w-48 sm:w-56 shrink-0"
                style={{ color: "var(--text-primary)" }}
              >
                {mod.title}
              </span>
              <span
                className="text-[13px] flex-1 min-w-0 truncate hidden md:inline"
                style={{ color: "var(--text-secondary)" }}
              >
                {mod.detail}
              </span>
              <span
                className="fs-arrow text-sm shrink-0 ml-auto"
                style={{ color: "var(--text-secondary)" }}
                aria-hidden="true"
              >
                ↗
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Full Existing Submission & Verdict Analytics (real API) */}
      <OverviewAnalytics
        onNavigate={(section) => onNavigate(section)}
      />

      {/* Deterministic 10-Step Intelligence Agent Trace (Phase 10) */}
      <AgentRunsPanel />

      {/* Editorial Learner Profile & System Health Strip */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-10 pt-10 mt-10 fs-rule-top pb-6">
        <div className="space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <p className="fs-eyebrow mb-1">Active targets</p>
              <h2 className="text-[20px] font-medium tracking-[-0.025em]">
                Profile · {user.username}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("settings")}
              className="fs-btn-secondary"
            >
              Edit Preferences
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 pt-2">
            <div>
              <p className="fs-eyebrow">Languages</p>
              <p className="text-[14px] font-medium uppercase mt-1">
                {profile.preferred_languages.join(", ")}
              </p>
            </div>
            <div>
              <p className="fs-eyebrow">Level</p>
              <p className="text-[14px] font-medium capitalize mt-1">
                {profile.experience_level}
              </p>
            </div>
            <div>
              <p className="fs-eyebrow">Daily goal</p>
              <p className="text-[14px] font-medium mt-1">
                {profile.daily_practice_target_minutes}m / {profile.daily_problem_target} prob
              </p>
            </div>
            <div>
              <p className="fs-eyebrow">Focus</p>
              <p className="text-[14px] font-medium capitalize mt-1">
                {profile.learning_goal.replace(/_/g, " ")}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <p className="fs-eyebrow mb-1">Backend diagnostics</p>
              <h2 className="text-[20px] font-medium tracking-[-0.025em]">System status</h2>
            </div>
            <button
              type="button"
              onClick={onRecheckHealth}
              disabled={healthLoading}
              className="fs-btn-secondary"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? "animate-spin" : ""}`} />
              <span>{healthLoading ? "Checking..." : "Re-check"}</span>
            </button>
          </div>

          {healthError && (
            <p className="text-xs leading-relaxed" style={{ color: "var(--color-warning)" }}>
              Backend unreachable: {healthError}
            </p>
          )}

          {health && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 pt-2">
              <div>
                <p className="fs-eyebrow">API</p>
                <p
                  className="text-[14px] font-medium uppercase mt-1 inline-flex items-center gap-1.5"
                  style={{
                    color:
                      health.status === "ok" ? "var(--color-success)" : "var(--color-warning)",
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      backgroundColor:
                        health.status === "ok" ? "var(--color-success)" : "var(--color-warning)",
                    }}
                  />
                  {health.status}
                </p>
              </div>
              <div>
                <p className="fs-eyebrow">Database</p>
                <p className="text-[14px] font-medium uppercase mt-1">{health.database}</p>
              </div>
              <div>
                <p className="fs-eyebrow">Build phase</p>
                <p className="text-[14px] font-medium mt-1">Phase {health.phase}</p>
              </div>
              <div>
                <p className="fs-eyebrow">Engine</p>
                <p className="font-mono text-[12px] mt-1.5" style={{ color: "var(--text-secondary)" }}>
                  {health.ai_mode}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Day Activity Modal */}
      {selectedDay && (
        <div
          className="fixed inset-0 z-50 fs-dialog-backdrop flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedDay.fullLabel} attempts`}
          onClick={() => setSelectedDay(null)}
        >
          <div
            className="fs-enter w-full max-w-lg rounded-2xl border p-6 sm:p-7 space-y-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-control)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <span className="fs-eyebrow">{selectedDay.fullLabel} / Attempts</span>
              <button
                type="button"
                aria-label="Close attempts modal"
                onClick={() => setSelectedDay(null)}
                className="fs-circle-btn !w-9 !h-9"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y" style={{ borderColor: "var(--border-row)" }}>
              {selectedDay.submissions.map((sub) => {
                const vMeta = VERDICT_META[sub.verdict] ?? VERDICT_META.UNKNOWN;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      setSelectedDay(null);
                      onNavigate("submissions", { submissionId: sub.id });
                    }}
                    className="fs-row"
                  >
                    <span className="font-mono text-xs w-8" style={{ color: "var(--text-muted)" }}>
                      {PLATFORM_SHORT[sub.platform] ?? sub.platform.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="font-medium text-sm flex-1 truncate">
                      {sub.problem.title}
                    </span>
                    <span className="text-xs" style={{ color: vMeta.color }}>
                      {vMeta.label}
                    </span>
                    <span className="fs-arrow text-sm" aria-hidden="true">
                      ↗
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
