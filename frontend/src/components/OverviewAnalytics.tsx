import { useCallback, useEffect, useState } from "react";
import { AlertCircle, BarChart3, RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fetchSubmissionAnalytics } from "../api/analytics";
import type { SubmissionAnalyticsPayload } from "../types/analytics";
import { AnimatedNumber } from "./ui/AnimatedNumber";

interface OverviewAnalyticsProps {
  onNavigate: (section: "integrations" | "submissions") => void;
}

const VERDICT_FILL: Record<string, string> = {
  AC: "#83C9B4",
  WA: "#D98E9A",
  TLE: "#E2B883",
  MLE: "#D4A373",
  RE: "#C97C8B",
  CE: "#A78BFA",
  PARTIAL: "#7EA5D6",
  UNKNOWN: "#6D758A",
};

const TOOLTIP_STYLE = {
  backgroundColor: "#161B26",
  borderColor: "rgba(167, 139, 250, 0.28)",
  borderRadius: "12px",
  color: "#E6EAF2",
  fontSize: "12px",
};

export function OverviewAnalytics({ onNavigate }: OverviewAnalyticsProps) {
  const [days, setDays] = useState<string>("");
  const [platform, setPlatform] = useState<string>("");
  const [data, setData] = useState<SubmissionAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchSubmissionAnalytics({
        days: days ? Number(days) : null,
        platform: platform || undefined,
      });
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load submission analytics.");
    } finally {
      setLoading(false);
    }
  }, [days, platform]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const summary = data?.summary;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
          <h2 className="font-display text-sm font-semibold">Submission &amp; Verdict Analytics</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Analytics time window"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="aurora-input px-3 py-1.5 text-xs"
          >
            <option value="">All Time</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
          </select>

          <select
            aria-label="Analytics platform filter"
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="aurora-input px-3 py-1.5 text-xs"
          >
            <option value="">All Platforms</option>
            <option value="codeforces">Codeforces</option>
            <option value="leetcode">LeetCode</option>
            <option value="atcoder">AtCoder</option>
            <option value="codechef">CodeChef</option>
            <option value="geeksforgeeks">GeeksforGeeks</option>
            <option value="hackerrank">HackerRank</option>
          </select>

          <button
            type="button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="aurora-enter rounded-xl border p-3.5 flex items-center gap-2.5 text-xs"
          style={{
            borderColor: "rgba(217, 142, 154, 0.35)",
            backgroundColor: "rgba(217, 142, 154, 0.10)",
            color: "var(--color-error)",
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((slot) => (
              <div key={slot} className="aurora-card p-4 space-y-2">
                <div className="aurora-skeleton h-3 w-28" />
                <div className="aurora-skeleton h-6 w-20" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="aurora-card p-4 h-64 aurora-skeleton" />
            <div className="aurora-card p-4 h-64 aurora-skeleton" />
          </div>
        </div>
      ) : summary && summary.total_submissions === 0 ? (
        <div className="aurora-card aurora-enter p-6 space-y-3">
          <p className="font-display text-sm font-semibold">
            No submissions recorded in this window yet
          </p>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Sync a real Codeforces handle or import C++ / CSV submissions to unlock verdict
            distributions, activity trends, and tag failure profiles.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onNavigate("integrations")}
              className="aurora-btn-primary px-3.5 py-2 text-xs"
            >
              Connect Codeforces
            </button>
            <button
              type="button"
              onClick={() => onNavigate("submissions")}
              className="aurora-btn-secondary px-3.5 py-2 text-xs font-medium"
            >
              Add Submission
            </button>
          </div>
        </div>
      ) : (
        data &&
        summary && (
          <>
            {/* KPI Summary Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="aurora-card aurora-card-interactive aurora-stagger-1 p-4">
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Submissions (Acceptance Rate)
                </p>
                <p className="font-display mt-1.5 text-xl font-bold">
                  <AnimatedNumber value={summary.total_submissions} />{" "}
                  <span className="text-xs font-medium" style={{ color: "var(--accent-primary)" }}>
                    ({summary.submission_acceptance_rate ?? 0}% AC)
                  </span>
                </p>
              </div>

              <div className="aurora-card aurora-card-interactive aurora-stagger-2 p-4">
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Problems Solved / 1st-Try AC
                </p>
                <p className="font-display mt-1.5 text-xl font-bold">
                  <AnimatedNumber value={summary.distinct_problems_solved} />/
                  <AnimatedNumber value={summary.distinct_problems_attempted} />{" "}
                  <span className="text-xs font-medium" style={{ color: "var(--color-success)" }}>
                    ({summary.first_attempt_ac_rate ?? 0}% 1st-try)
                  </span>
                </p>
              </div>

              <div className="aurora-card aurora-card-interactive aurora-stagger-3 p-4">
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Source Code Coverage
                </p>
                <p className="font-display mt-1.5 text-xl font-bold">
                  <AnimatedNumber value={summary.source_attached_count} /> /{" "}
                  <AnimatedNumber value={summary.total_submissions} />
                </p>
              </div>

              <div className="aurora-card aurora-card-interactive aurora-stagger-4 p-4">
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Avg Runtime / Memory
                </p>
                <p className="font-display mt-1.5 text-sm font-semibold">
                  {summary.avg_runtime_ms !== null
                    ? `${summary.avg_runtime_ms} ms (${summary.runtime_sample_count})`
                    : "Runtime unavailable"}
                </p>
                <p className="font-mono text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                  {summary.avg_memory_kb !== null
                    ? `${summary.avg_memory_kb} KB (${summary.memory_sample_count})`
                    : "Memory unavailable"}
                </p>
              </div>
            </div>

            {/* Charts Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="aurora-card p-5 space-y-3">
                <h3 className="font-display text-xs font-semibold uppercase tracking-wider">
                  Verdict Distribution
                </h3>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.verdict_distribution}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(145, 153, 173, 0.16)" />
                      <XAxis dataKey="verdict" stroke="#9199AD" fontSize={11} />
                      <YAxis allowDecimals={false} stroke="#9199AD" fontSize={11} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="count" radius={[6, 6, 0, 0]} animationDuration={420}>
                        {data.verdict_distribution.map((entry) => (
                          <Cell
                            key={entry.verdict}
                            fill={VERDICT_FILL[entry.verdict] ?? "#A78BFA"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="aurora-card p-5 space-y-3">
                <h3 className="font-display text-xs font-semibold uppercase tracking-wider">
                  Submission Timeline (Accepted vs. Non-AC)
                </h3>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.daily_timeline}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(145, 153, 173, 0.16)" />
                      <XAxis dataKey="date" stroke="#9199AD" fontSize={11} />
                      <YAxis allowDecimals={false} stroke="#9199AD" fontSize={11} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Bar
                        dataKey="accepted"
                        stackId="a"
                        fill="#83C9B4"
                        name="Accepted"
                        animationDuration={420}
                      />
                      <Bar
                        dataKey="failed"
                        stackId="a"
                        fill="#7EA5D6"
                        name="Non-AC"
                        radius={[6, 6, 0, 0]}
                        animationDuration={420}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {data.tag_breakdown.length > 0 && (
                <div className="aurora-card p-5 space-y-3">
                  <h3 className="font-display text-xs font-semibold uppercase tracking-wider">
                    Problem Tags (Accepted vs. Non-AC Attempts)
                  </h3>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.tag_breakdown} layout="vertical" margin={{ left: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(145, 153, 173, 0.16)" />
                        <XAxis type="number" allowDecimals={false} stroke="#9199AD" fontSize={11} />
                        <YAxis
                          type="category"
                          dataKey="tag"
                          width={100}
                          stroke="#9199AD"
                          fontSize={11}
                        />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Bar
                          dataKey="accepted"
                          stackId="t"
                          fill="#83C9B4"
                          name="Accepted"
                          animationDuration={420}
                        />
                        <Bar
                          dataKey="failed"
                          stackId="t"
                          fill="#D98E9A"
                          name="Non-AC"
                          radius={[0, 6, 6, 0]}
                          animationDuration={420}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="aurora-card p-5 space-y-3">
                <h3 className="font-display text-xs font-semibold uppercase tracking-wider">
                  Codeforces Rating Progression
                </h3>
                {data.rating_history.length > 0 ? (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.rating_history}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(145, 153, 173, 0.16)" />
                        <XAxis dataKey="contest_id" stroke="#9199AD" fontSize={11} />
                        <YAxis stroke="#9199AD" fontSize={11} domain={["auto", "auto"]} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Line
                          type="monotone"
                          dataKey="new_rating"
                          stroke="#A78BFA"
                          strokeWidth={2.25}
                          dot={{ r: 3, fill: "#A78BFA" }}
                          activeDot={{ r: 5 }}
                          name="Rating"
                          animationDuration={500}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-xs py-8 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    No contest rating history synced yet. Sync a Codeforces handle with rated
                    contests in <strong style={{ color: "var(--text-primary)" }}>Integrations</strong>{" "}
                    to view your rating curve.
                  </p>
                )}
              </div>
            </div>
          </>
        )
      )}
    </section>
  );
}
