import { useCallback, useEffect, useState } from "react";
import {
  BookmarkCheck,
  CheckCircle2,
  Fingerprint,
  RefreshCw,
  ShieldCheck,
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
import {
  getMistakeFingerprintDetail,
  listMistakeFingerprints,
  rebuildMistakeFingerprints,
  updateMistakeFingerprint,
} from "../api/analysis";
import type {
  LifecycleStatusCode,
  MistakeFingerprintDetail,
  MistakeFingerprintItem,
} from "../types/analysis";

const LIFECYCLE_META: Record<
  LifecycleStatusCode,
  { label: string; color: string; bg: string; border: string }
> = {
  recurring: {
    label: "Recurring",
    color: "var(--color-error)",
    bg: "rgba(217, 142, 154, 0.13)",
    border: "rgba(217, 142, 154, 0.35)",
  },
  newly_detected: {
    label: "Newly Detected",
    color: "var(--color-warning)",
    bg: "rgba(226, 184, 131, 0.13)",
    border: "rgba(226, 184, 131, 0.35)",
  },
  under_revision: {
    label: "Under Revision",
    color: "var(--accent-primary)",
    bg: "rgba(167, 139, 250, 0.13)",
    border: "rgba(167, 139, 250, 0.35)",
  },
  improving: {
    label: "Improving",
    color: "var(--color-info)",
    bg: "rgba(126, 165, 214, 0.13)",
    border: "rgba(126, 165, 214, 0.35)",
  },
  resolved: {
    label: "Resolved",
    color: "var(--color-success)",
    bg: "rgba(131, 201, 180, 0.13)",
    border: "rgba(131, 201, 180, 0.35)",
  },
  insufficient_evidence: {
    label: "Insufficient Evidence",
    color: "var(--text-secondary)",
    bg: "rgba(145, 153, 173, 0.13)",
    border: "rgba(145, 153, 173, 0.30)",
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
}

export function MistakeMemorySection({ refreshSignal, onError }: MistakeMemorySectionProps) {
  const [fingerprints, setFingerprints] = useState<MistakeFingerprintItem[]>([]);
  const [summary, setSummary] = useState<Record<LifecycleStatusCode, number>>(EMPTY_SUMMARY);
  const [lifecycleFilter, setLifecycleFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [rebuilding, setRebuilding] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<MistakeFingerprintDetail | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadFingerprints = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listMistakeFingerprints({
        lifecycle_status: lifecycleFilter || undefined,
      });
      setFingerprints(res.results ?? []);
      setSummary({ ...EMPTY_SUMMARY, ...(res.summary ?? {}) });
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

  async function handleAction(
    id: number,
    action: "confirm" | "dismiss" | "mark_revision"
  ) {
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

  return (
    <section
      className="aurora-card p-5 sm:p-6 space-y-4"
      aria-label="Personal Mistake Memory Fingerprints"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Fingerprint className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
          <div>
            <h2 className="font-display text-sm font-semibold">
              Personal Mistake Memory &amp; Fingerprints
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
              Cross-platform pattern memory with anti-premature-resolution tracking (2+ clean
              distinct problems → Improving; 4+ over 14d → Resolved)
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={rebuilding}
          onClick={() => void handleRebuild()}
          className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${rebuilding ? "animate-spin" : ""}`} />
          <span>{rebuilding ? "Syncing Memory..." : "Sync Memory"}</span>
        </button>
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
          All Patterns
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
          className="aurora-elevated aurora-enter p-4 space-y-3 text-xs"
          aria-label="Fingerprint Inspector"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold">{selectedDetail.title}</h3>
              <p className="mt-0.5 font-mono text-[11px]" style={{ color: "var(--text-secondary)" }}>
                Pattern: {selectedDetail.algorithmic_pattern} • {selectedDetail.occurrence_count}{" "}
                submission(s) across {selectedDetail.distinct_problem_count} problem(s) • Clean
                streak: {selectedDetail.independent_clean_streak}/4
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

          {selectedDetail.normalized_ast_tokens.length > 0 && (
            <div className="space-y-1">
              <span className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                Canonical AST Structural Tokens
              </span>
              <div className="flex flex-wrap gap-1.5">
                {selectedDetail.normalized_ast_tokens.slice(0, 18).map((tok, i) => (
                  <code
                    key={`${tok}-${i}`}
                    className="px-2 py-0.5 rounded bg-[#0D1117]/70 text-[10px]"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    {tok}
                  </code>
                ))}
              </div>
            </div>
          )}

          {selectedDetail.history_snapshots.length > 0 && (
            <div className="h-36 pt-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={selectedDetail.history_snapshots}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(145, 153, 173, 0.12)" />
                  <XAxis
                    dataKey="window_date"
                    tick={{ fill: "#9199AD", fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: "#9199AD", fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#161B26",
                      border: "1px solid rgba(167, 139, 250, 0.35)",
                      borderRadius: "10px",
                      fontSize: "11px",
                    }}
                  />
                  <Bar
                    dataKey="occurrences_in_window"
                    name="Occurrences"
                    fill="#A78BFA"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {selectedDetail.occurrences.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: "var(--border-subtle)" }}>
              <span className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                Linked Cross-Platform Occurrences
              </span>
              {selectedDetail.occurrences.map((occ) => (
                <div
                  key={occ.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 bg-[#0D1117]/40"
                >
                  <span>
                    <strong>{occ.problem_title}</strong> ({occ.platform.toUpperCase()} •{" "}
                    {occ.verdict})
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: "var(--text-secondary)" }}>
                    {occ.start_line ? `Line ${occ.start_line}` : "No line"} •{" "}
                    {Math.round(occ.confidence * 100)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Fingerprint List */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[1, 2].map((item) => (
            <div key={item} className="aurora-skeleton h-28 w-full" />
          ))}
        </div>
      ) : fingerprints.length === 0 ? (
        <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          No mistake fingerprints stored yet. Analyze C++ submissions or click{" "}
          <strong style={{ color: "var(--text-primary)" }}>Sync Memory</strong> to build your
          longitudinal pattern memory.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {fingerprints.map((fp) => {
            const meta = LIFECYCLE_META[fp.lifecycle_status] ?? LIFECYCLE_META.newly_detected;
            return (
              <article
                key={fp.id}
                className="aurora-elevated p-4 space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="px-2.5 py-0.5 rounded-full border text-[11px] font-semibold"
                      style={{
                        color: meta.color,
                        backgroundColor: meta.bg,
                        borderColor: meta.border,
                      }}
                    >
                      {meta.label}
                    </span>
                    <span className="font-mono text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      x{fp.occurrence_count} • {fp.distinct_problem_count} problem(s)
                    </span>
                  </div>

                  <div>
                    <h3 className="font-display text-xs font-semibold">{fp.title}</h3>
                    <p
                      className="text-[11px] font-mono mt-0.5"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {fp.category_code} • {fp.algorithmic_pattern}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span
                      className="px-2 py-0.5 rounded-md border"
                      style={{
                        borderColor: "var(--border-subtle)",
                        color: "var(--color-success)",
                      }}
                    >
                      Clean streak: {fp.independent_clean_streak}/4
                    </span>
                    {fp.related_concepts.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-md bg-[#0D1117]/60"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {tag}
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
