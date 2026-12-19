import { useCallback, useEffect, useState } from "react";
import { AlertCircle, BookmarkCheck, CheckCircle2, RefreshCw } from "lucide-react";
import { listMistakeFingerprints, updateMistakeFingerprint } from "../api/analysis";
import { fetchKnowledgeMap } from "../api/knowledge";
import type { MistakeFingerprintItem } from "../types/analysis";
import type { ConceptMasteryItem } from "../types/knowledge";
import type { SyncCaptureResponse } from "../types/submissions";
import { getCategoryCoach } from "./mistakeCoachMeta";
import { MentorPanel } from "./MentorPanel";
import { PracticeWorkspacePanel } from "./PracticeWorkspacePanel";
import { RecommendationsSection } from "./RecommendationsSection";
import { RevisionQueueSection } from "./RevisionQueueSection";

interface PracticeViewProps {
  onOpenSubmissions: (submissionId?: number) => void;
  onOpenKnowledgeMap: () => void;
}

export function PracticeView({ onOpenSubmissions, onOpenKnowledgeMap }: PracticeViewProps) {
  const [fingerprints, setFingerprints] = useState<MistakeFingerprintItem[]>([]);
  const [weakConcepts, setWeakConcepts] = useState<ConceptMasteryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastCapture, setLastCapture] = useState<SyncCaptureResponse | null>(null);

  const loadPracticeData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [fpRes, kmRes] = await Promise.all([
        listMistakeFingerprints().catch(() => null),
        fetchKnowledgeMap().catch(() => null),
      ]);
      if (fpRes?.results) {
        setFingerprints(
          fpRes.results
            .filter((fp) => !fp.is_dismissed && fp.lifecycle_status !== "resolved")
            .sort((a, b) => {
              const rank = (s: string) =>
                s === "under_revision" ? 3 : s === "recurring" ? 2 : s === "newly_detected" ? 1 : 0;
              return rank(b.lifecycle_status) - rank(a.lifecycle_status);
            })
        );
      } else {
        setFingerprints([]);
      }
      if (kmRes?.concepts) {
        setWeakConcepts(
          kmRes.concepts
            .filter(
              (c) =>
                c.diagnostic_status === "CONCEPTUAL_WEAKNESS" ||
                c.diagnostic_status === "IMPLEMENTATION_WEAKNESS" ||
                c.diagnostic_status === "LIMITED_PRACTICE"
            )
            .sort((a, b) => a.proficiency_score - b.proficiency_score)
        );
      } else {
        setWeakConcepts([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load practice queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPracticeData();
  }, [loadPracticeData]);

  async function handleMarkRevision(id: number) {
    setBusyId(id);
    setError(null);
    try {
      await updateMistakeFingerprint(id, "mark_revision");
      await loadPracticeData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update revision state.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-10 fs-enter py-8 md:py-12">
      {/* Editorial Heading */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 fs-rule-bottom">
        <div className="space-y-3">
          <p className="fs-eyebrow">Targeted revision &amp; workspace</p>
          <h1 className="fs-page-title">
            Practice with
            <br />
            <em>purpose.</em>
          </h1>
          <p className="text-sm max-w-lg leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Your active revision queue built directly from recurring mistake fingerprints and weak
            topics in your Knowledge Map.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadPracticeData()}
          disabled={loading}
          className="fs-btn-secondary self-start md:self-auto min-h-[40px]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh queue</span>
        </button>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-lg border p-3.5 flex items-start gap-2.5 text-xs"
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

      {/* Personalized Zero-LLM Problem Recommendations (Phase 8) */}
      <RecommendationsSection />

      {/* SM-2 Spaced Repetition Revision Queue (Phase 9) */}
      <RevisionQueueSection />

      {/* Optional Local Socratic AI Mentor (Phase 11) */}
      <MentorPanel />

      {/* Active Revision Queue + Weak Topics Split */}
      <section className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-10">
        {/* LEFT: Mistake Patterns to Revise */}
        <div className="space-y-4">
          <div className="flex items-baseline justify-between gap-2 pb-2 fs-rule-bottom">
            <h2 className="text-[20px] font-medium tracking-[-0.025em]">Revision queue</h2>
            <span className="fs-eyebrow">{fingerprints.length} active</span>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="fs-skeleton h-24 w-full" />
              ))}
            </div>
          ) : fingerprints.length === 0 ? (
            <p className="text-sm py-6 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              No active mistake fingerprints to revise yet. Analyze a C++ submission or use the
              Practice Workspace below to start tracking recurring patterns.
            </p>
          ) : (
            <div className="divide-y" style={{ borderColor: "var(--border-row)" }}>
              {fingerprints.slice(0, 8).map((fp) => {
                const coach = getCategoryCoach(fp.category_code, fp.category_name);
                const pct = Math.min(100, Math.round((fp.independent_clean_streak / 4) * 100));
                const isRevising = fp.lifecycle_status === "under_revision";
                return (
                  <article key={fp.id} className="py-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{
                              backgroundColor: isRevising
                                ? "var(--accent-peach)"
                                : "var(--color-error)",
                            }}
                          />
                          <span className="fs-eyebrow">
                            {isRevising ? "Under revision" : fp.lifecycle_status.replace(/_/g, " ")}
                          </span>
                          <span className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
                            {fp.occurrence_count}x · {fp.distinct_problem_count} prob
                          </span>
                        </div>
                        <h3 className="text-[17px] font-medium tracking-[-0.015em]">
                          {coach.plainTitle}
                        </h3>
                        <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                          Pre-submit check: {coach.checklistTip}
                        </p>
                      </div>

                      {!isRevising ? (
                        <button
                          type="button"
                          disabled={busyId === fp.id}
                          onClick={() => void handleMarkRevision(fp.id)}
                          className="fs-btn-secondary shrink-0 min-h-[38px]"
                        >
                          <BookmarkCheck className="w-3.5 h-3.5" />
                          <span>Mark revision</span>
                        </button>
                      ) : (
                        <span
                          className="font-mono text-[11px] inline-flex items-center gap-1.5 pt-1"
                          style={{ color: "var(--color-success)" }}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Queued
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      <div
                        className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <span>Clean-solve streak</span>
                        <span style={{ color: "var(--color-success)" }}>
                          {fp.independent_clean_streak} / 4
                        </span>
                      </div>
                      <div className="w-full h-[3px] bg-[#242322] overflow-hidden rounded-full">
                        <div
                          className="h-full transition-all duration-500"
                          style={{
                            width: `${Math.max(4, pct)}%`,
                            background: "linear-gradient(90deg, #C2432F, #FFC3A0)",
                          }}
                        />
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT: Focus Topics from Knowledge Map */}
        <div className="space-y-4">
          <div className="flex items-baseline justify-between gap-2 pb-2 fs-rule-bottom">
            <h2 className="text-[20px] font-medium tracking-[-0.025em]">Focus topics</h2>
            <button
              type="button"
              onClick={onOpenKnowledgeMap}
              className="text-xs transition-colors hover:text-[#FFC3A0]"
              style={{ color: "var(--text-secondary)" }}
            >
              Skill map ↗
            </button>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="fs-skeleton h-14 w-full" />
              ))}
            </div>
          ) : weakConcepts.length === 0 ? (
            <p className="text-xs py-6 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              No flagged weak topics yet. Solve more distinct problems to populate your Bayesian
              topic diagnostics.
            </p>
          ) : (
            <div className="divide-y" style={{ borderColor: "var(--border-row)" }}>
              {weakConcepts.slice(0, 6).map((concept) => {
                const statusColor =
                  concept.diagnostic_status === "CONCEPTUAL_WEAKNESS"
                    ? "var(--color-error)"
                    : concept.diagnostic_status === "IMPLEMENTATION_WEAKNESS"
                      ? "var(--color-warning)"
                      : "var(--color-info)";
                return (
                  <button
                    key={concept.slug}
                    type="button"
                    onClick={onOpenKnowledgeMap}
                    className="fs-row"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-medium truncate">{concept.name}</p>
                      <p className="font-mono text-[10px] uppercase tracking-[0.08em] mt-0.5" style={{ color: statusColor }}>
                        {concept.diagnostic_status.replace(/_/g, " ")}
                      </p>
                    </div>
                    <span className="font-mono text-sm tabular-nums" style={{ color: "var(--accent-peach)" }}>
                      {Math.round(concept.proficiency_score)}%
                    </span>
                    <span className="fs-arrow text-sm" aria-hidden="true">
                      ↗
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Embedded Auto-Saved Practice Workspace */}
      <section className="space-y-4 pt-6 fs-rule-top">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="fs-eyebrow mb-1">Hands-on coding</p>
            <h2 className="text-[22px] font-medium tracking-[-0.025em]">
              Draft &amp; analyze <em className="font-serif-accent font-normal">attempts.</em>
            </h2>
          </div>
          {lastCapture && (
            <button
              type="button"
              onClick={() => onOpenSubmissions(lastCapture.submission.id)}
              className="text-xs underline underline-offset-4 hover:text-[#FFC3A0]"
              style={{ color: "var(--color-success)" }}
            >
              Inspect attempt #{lastCapture.submission.attempt_sequence} in Submissions ↗
            </button>
          )}
        </div>

        <PracticeWorkspacePanel
          onCaptured={(res) => setLastCapture(res)}
          onError={setError}
        />
      </section>
    </div>
  );
}
