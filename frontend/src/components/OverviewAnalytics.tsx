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

interface OverviewAnalyticsProps {
  onNavigate: (section: "integrations" | "submissions") => void;
}

const VERDICT_FILL: Record<string, string> = {
  AC: "#10b981",
  WA: "#f43f5e",
  TLE: "#f59e0b",
  MLE: "#fb923c",
  RE: "#ef4444",
  CE: "#a855f7",
  PARTIAL: "#38bdf8",
  UNKNOWN: "#64748b",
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
          <BarChart3 className="w-4 h-4 text-indigo-400" />
          <h2 className="text-sm font-semibold">Submission &amp; Verdict Analytics</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Analytics time window"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border text-xs"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <option value="">All Time</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
          </select>

          <select
            aria-label="Analytics platform filter"
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border text-xs"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
            }}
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
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 flex items-center gap-2 text-xs text-rose-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div
          className="rounded-xl border p-6 text-xs"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          Loading analytics...
        </div>
      ) : summary && summary.total_submissions === 0 ? (
        <div
          className="rounded-xl border p-6 space-y-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <p className="text-sm font-medium">No submissions recorded in this window yet</p>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Sync a real Codeforces handle or import C++ / CSV submissions to unlock verdict
            distributions, activity trends, and tag failure profiles.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate("integrations")}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-white"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              Connect Codeforces
            </button>
            <button
              type="button"
              onClick={() => onNavigate("submissions")}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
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
              <div
                className="rounded-xl border p-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Submissions (Acceptance Rate)
                </p>
                <p className="mt-1 text-lg font-semibold">
                  {summary.total_submissions}{" "}
                  <span className="text-xs font-normal text-indigo-400">
                    ({summary.submission_acceptance_rate ?? 0}% AC)
                  </span>
                </p>
              </div>

              <div
                className="rounded-xl border p-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Problems Solved / 1st-Try AC
                </p>
                <p className="mt-1 text-lg font-semibold">
                  {summary.distinct_problems_solved}/{summary.distinct_problems_attempted}{" "}
                  <span className="text-xs font-normal text-emerald-400">
                    ({summary.first_attempt_ac_rate ?? 0}% 1st-try)
                  </span>
                </p>
              </div>

              <div
                className="rounded-xl border p-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Source Code Coverage
                </p>
                <p className="mt-1 text-lg font-semibold">
                  {summary.source_attached_count} / {summary.total_submissions}
                </p>
              </div>

              <div
                className="rounded-xl border p-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Avg Runtime / Memory
                </p>
                <p className="mt-1 text-sm font-semibold">
                  {summary.avg_runtime_ms !== null
                    ? `${summary.avg_runtime_ms} ms (${summary.runtime_sample_count})`
                    : "Runtime unavailable"}
                </p>
                <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  {summary.avg_memory_kb !== null
                    ? `${summary.avg_memory_kb} KB (${summary.memory_sample_count})`
                    : "Memory unavailable"}
                </p>
              </div>
            </div>

            {/* Charts Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Verdict Distribution */}
              <div
                className="rounded-xl border p-4 space-y-3"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <h3 className="text-xs font-semibold uppercase tracking-wider">
                  Verdict Distribution
                </h3>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.verdict_distribution}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.35} />
                      <XAxis dataKey="verdict" stroke="#94a3b8" fontSize={11} />
                      <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#111827",
                          borderColor: "#334155",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                        {data.verdict_distribution.map((entry) => (
                          <Cell
                            key={entry.verdict}
                            fill={VERDICT_FILL[entry.verdict] ?? "#6366f1"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Daily Activity Timeline */}
              <div
                className="rounded-xl border p-4 space-y-3"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <h3 className="text-xs font-semibold uppercase tracking-wider">
                  Submission Timeline (Accepted vs. Non-AC)
                </h3>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.daily_timeline}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.35} />
                      <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                      <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#111827",
                          borderColor: "#334155",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="accepted" stackId="a" fill="#10b981" name="Accepted" />
                      <Bar
                        dataKey="failed"
                        stackId="a"
                        fill="#6366f1"
                        name="Non-AC"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Top Tags Breakdown */}
              {data.tag_breakdown.length > 0 && (
                <div
                  className="rounded-xl border p-4 space-y-3"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <h3 className="text-xs font-semibold uppercase tracking-wider">
                    Problem Tags (Accepted vs. Non-AC Attempts)
                  </h3>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.tag_breakdown} layout="vertical" margin={{ left: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.35} />
                        <XAxis type="number" allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                        <YAxis
                          type="category"
                          dataKey="tag"
                          width={100}
                          stroke="#94a3b8"
                          fontSize={11}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "#111827",
                            borderColor: "#334155",
                            fontSize: "12px",
                          }}
                        />
                        <Bar dataKey="accepted" stackId="t" fill="#10b981" name="Accepted" />
                        <Bar dataKey="failed" stackId="t" fill="#f43f5e" name="Non-AC" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Codeforces Contest Rating Progression */}
              <div
                className="rounded-xl border p-4 space-y-3"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <h3 className="text-xs font-semibold uppercase tracking-wider">
                  Codeforces Rating Progression
                </h3>
                {data.rating_history.length > 0 ? (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.rating_history}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.35} />
                        <XAxis dataKey="contest_id" stroke="#94a3b8" fontSize={11} />
                        <YAxis stroke="#94a3b8" fontSize={11} domain={["auto", "auto"]} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "#111827",
                            borderColor: "#334155",
                            fontSize: "12px",
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="new_rating"
                          stroke="#8b5cf6"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                          name="Rating"
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-xs py-8" style={{ color: "var(--text-secondary)" }}>
                    No contest rating history synced yet. Sync a Codeforces handle with rated
                    contests in <strong>Integrations</strong> to view your rating curve.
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
