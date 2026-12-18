import { useCallback, useEffect, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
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
  AC: "#AFC999",
  WA: "#FF9076",
  TLE: "#EBBE7D",
  MLE: "#D4A373",
  RE: "#C2432F",
  CE: "#FFC3A0",
  PARTIAL: "#D8C7B2",
  UNKNOWN: "#6B6862",
};

const TOOLTIP_STYLE = {
  backgroundColor: "#1B1A19",
  borderColor: "#474541",
  borderRadius: "8px",
  color: "#F6F2EA",
  fontSize: "12px",
  fontFamily: "var(--font-mono)",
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
    <section className="space-y-8 pt-10 fs-rule-top">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="fs-eyebrow mb-1.5">Performance ledger</p>
          <h2 className="text-[24px] md:text-[28px] font-medium tracking-[-0.03em]">
            Analytics &amp; <em className="font-serif-accent font-normal">progression.</em>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Analytics time window"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="fs-input px-3 py-2 text-xs min-h-[38px]"
          >
            <option value="">All Time</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
          </select>

          <select
            aria-label="Analytics platform filter"
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="fs-input px-3 py-2 text-xs min-h-[38px]"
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
            className="fs-btn-secondary min-h-[38px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="fs-enter rounded-lg border p-3.5 flex items-center gap-2.5 text-xs"
          style={{
            borderColor: "var(--color-error-border)",
            backgroundColor: "var(--color-error-soft)",
            color: "var(--color-error)",
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((slot) => (
              <div key={slot} className="space-y-2 py-3 fs-rule-bottom">
                <div className="fs-skeleton h-3 w-28" />
                <div className="fs-skeleton h-8 w-20" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="fs-skeleton h-64 w-full" />
            <div className="fs-skeleton h-64 w-full" />
          </div>
        </div>
      ) : summary && summary.total_submissions === 0 ? (
        <div className="fs-enter py-8 px-6 fs-surface flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-lg">
            <p className="text-[17px] font-medium tracking-[-0.015em]">
              No submissions recorded in this window yet
            </p>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Sync a Codeforces handle or import C++ / CSV submissions to unlock verdict
              distributions, activity trends, and tag failure profiles.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate("integrations")}
              className="fs-cta !py-2.5 !px-5 !text-xs !gap-3"
            >
              <span>Connect Codeforces</span>
              <span className="fs-arrow" aria-hidden="true">↗</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("submissions")}
              className="fs-btn-secondary"
            >
              Add Submission
            </button>
          </div>
        </div>
      ) : (
        data &&
        summary && (
          <>
            {/* Editorial Key Figures Strip (hairline rules, no boxy identical card clutter) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-6 pb-8 fs-rule-bottom">
              <div className="space-y-1">
                <p className="fs-eyebrow">Submissions</p>
                <p className="text-[32px] font-medium tracking-[-0.04em] leading-none pt-1">
                  <AnimatedNumber value={summary.total_submissions} />
                </p>
                <p className="font-mono text-[11px] pt-1" style={{ color: "var(--accent-peach)" }}>
                  {summary.submission_acceptance_rate ?? 0}% AC rate
                </p>
              </div>

              <div className="space-y-1">
                <p className="fs-eyebrow">Problems solved</p>
                <p className="text-[32px] font-medium tracking-[-0.04em] leading-none pt-1">
                  <AnimatedNumber value={summary.distinct_problems_solved} />
                  <span style={{ color: "var(--text-muted)" }}>
                    /<AnimatedNumber value={summary.distinct_problems_attempted} />
                  </span>
                </p>
                <p className="font-mono text-[11px] pt-1" style={{ color: "var(--color-success)" }}>
                  {summary.first_attempt_ac_rate ?? 0}% 1st-try AC
                </p>
              </div>

              <div className="space-y-1">
                <p className="fs-eyebrow">Source coverage</p>
                <p className="text-[32px] font-medium tracking-[-0.04em] leading-none pt-1">
                  <AnimatedNumber value={summary.source_attached_count} />
                  <span style={{ color: "var(--text-muted)" }}>
                    /<AnimatedNumber value={summary.total_submissions} />
                  </span>
                </p>
                <p className="font-mono text-[11px] pt-1" style={{ color: "var(--text-muted)" }}>
                  attached for AST
                </p>
              </div>

              <div className="space-y-1">
                <p className="fs-eyebrow">Avg runtime / memory</p>
                <p className="text-[20px] font-medium tracking-[-0.02em] leading-snug pt-2">
                  {summary.avg_runtime_ms !== null
                    ? `${summary.avg_runtime_ms} ms (${summary.runtime_sample_count})`
                    : "Runtime unavailable"}
                </p>
                <p className="font-mono text-[11px] pt-0.5" style={{ color: "var(--text-muted)" }}>
                  {summary.avg_memory_kb !== null
                    ? `${summary.avg_memory_kb} KB (${summary.memory_sample_count})`
                    : "Memory unavailable"}
                </p>
              </div>
            </div>

            {/* Asymmetric Editorial Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
              <div className="space-y-4">
                <div className="flex items-baseline justify-between gap-2 pb-2 fs-rule-bottom">
                  <h3 className="text-[17px] font-medium tracking-[-0.015em]">
                    Verdict Distribution
                  </h3>
                  <span className="fs-eyebrow">Breakdown</span>
                </div>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.verdict_distribution}>
                      <CartesianGrid
                        vertical={false}
                        stroke="rgba(255, 255, 255, 0.05)"
                      />
                      <XAxis
                        dataKey="verdict"
                        stroke="#AAA69F"
                        fontSize={11}
                        tickLine={false}
                        axisLine={{ stroke: "#30302E" }}
                      />
                      <YAxis
                        allowDecimals={false}
                        stroke="#AAA69F"
                        fontSize={11}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "rgba(255,195,160,0.05)" }} />
                      <Bar dataKey="count" radius={[3, 3, 0, 0]} animationDuration={480}>
                        {data.verdict_distribution.map((entry) => (
                          <Cell
                            key={entry.verdict}
                            fill={VERDICT_FILL[entry.verdict] ?? "#C2432F"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-baseline justify-between gap-2 pb-2 fs-rule-bottom">
                  <h3 className="text-[17px] font-medium tracking-[-0.015em]">
                    Submission Timeline
                  </h3>
                  <span className="fs-eyebrow">AC vs. Non-AC</span>
                </div>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.daily_timeline}>
                      <CartesianGrid
                        vertical={false}
                        stroke="rgba(255, 255, 255, 0.05)"
                      />
                      <XAxis
                        dataKey="date"
                        stroke="#AAA69F"
                        fontSize={11}
                        tickLine={false}
                        axisLine={{ stroke: "#30302E" }}
                      />
                      <YAxis
                        allowDecimals={false}
                        stroke="#AAA69F"
                        fontSize={11}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "rgba(255,195,160,0.05)" }} />
                      <Bar
                        dataKey="accepted"
                        stackId="a"
                        fill="#AFC999"
                        name="Accepted"
                        animationDuration={480}
                      />
                      <Bar
                        dataKey="failed"
                        stackId="a"
                        fill="#C2432F"
                        name="Non-AC"
                        radius={[3, 3, 0, 0]}
                        animationDuration={480}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {data.tag_breakdown.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-baseline justify-between gap-2 pb-2 fs-rule-bottom">
                    <h3 className="text-[17px] font-medium tracking-[-0.015em]">
                      Topic Weaknesses
                    </h3>
                    <span className="fs-eyebrow">Attempts by tag</span>
                  </div>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.tag_breakdown}
                        layout="vertical"
                        margin={{ left: 16, right: 8 }}
                      >
                        <CartesianGrid
                          horizontal={false}
                          stroke="rgba(255, 255, 255, 0.05)"
                        />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          stroke="#AAA69F"
                          fontSize={11}
                          tickLine={false}
                          axisLine={{ stroke: "#30302E" }}
                        />
                        <YAxis
                          type="category"
                          dataKey="tag"
                          width={100}
                          stroke="#BCB8B2"
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "rgba(255,195,160,0.05)" }} />
                        <Bar
                          dataKey="accepted"
                          stackId="t"
                          fill="#AFC999"
                          name="Accepted"
                          animationDuration={480}
                        />
                        <Bar
                          dataKey="failed"
                          stackId="t"
                          fill="#FF9076"
                          name="Non-AC"
                          radius={[0, 3, 3, 0]}
                          animationDuration={480}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="space-y-4">
                <div className="flex items-baseline justify-between gap-2 pb-2 fs-rule-bottom">
                  <h3 className="text-[17px] font-medium tracking-[-0.015em]">
                    Rating Progression
                  </h3>
                  <span className="fs-eyebrow">Codeforces</span>
                </div>
                {data.rating_history.length > 0 ? (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.rating_history}>
                        <CartesianGrid
                          vertical={false}
                          stroke="rgba(255, 255, 255, 0.05)"
                        />
                        <XAxis
                          dataKey="contest_id"
                          stroke="#AAA69F"
                          fontSize={11}
                          tickLine={false}
                          axisLine={{ stroke: "#30302E" }}
                        />
                        <YAxis
                          stroke="#AAA69F"
                          fontSize={11}
                          domain={["auto", "auto"]}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Line
                          type="monotone"
                          dataKey="new_rating"
                          stroke="#FF9959"
                          strokeWidth={2}
                          dot={{ r: 3, fill: "#FFC3A0", stroke: "#92301B", strokeWidth: 1.5 }}
                          activeDot={{ r: 5, fill: "#F6EEE2" }}
                          name="Rating"
                          animationDuration={550}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p
                    className="text-xs py-10 leading-relaxed"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    No contest rating history synced yet. Sync a Codeforces handle with rated
                    contests in{" "}
                    <button
                      type="button"
                      onClick={() => onNavigate("integrations")}
                      className="underline underline-offset-4 hover:text-[#FFC3A0] transition-colors"
                      style={{ color: "var(--text-primary)" }}
                    >
                      Integrations
                    </button>{" "}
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
