import { useMemo, useRef, useState, type TouchEvent } from "react";
import type { MistakeFingerprintItem } from "../types/analysis";
import type { SubmissionItem } from "../types/submissions";
import { CopperArtwork } from "./CopperArtwork";
import { getHeroHeadingForCategory, VERDICT_META } from "./editorialMeta";

export interface HeroSlide {
  id: string;
  eyebrow: string;
  primary: string;
  accent: string;
  description: string;
  ctaLabel: string;
  artworkVariant: number;
  actionType: "patterns" | "submissions" | "integrations" | "practice";
  verdictFilter?: string;
}

interface HeroPatternSectionProps {
  fingerprints: MistakeFingerprintItem[];
  submissions: SubmissionItem[];
  loading: boolean;
  motionPaused: boolean;
  onAction: (slide: HeroSlide) => void;
}

export function HeroPatternSection({
  fingerprints,
  submissions,
  loading,
  motionPaused,
  onAction,
}: HeroPatternSectionProps) {
  const [index, setIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  const slides = useMemo<HeroSlide[]>(() => {
    const activeFps = fingerprints
      .filter((fp) => !fp.is_dismissed && fp.lifecycle_status !== "resolved")
      .sort((a, b) => {
        const rank = (s: string) =>
          s === "recurring" ? 3 : s === "newly_detected" ? 2 : s === "under_revision" ? 1 : 0;
        if (rank(b.lifecycle_status) !== rank(a.lifecycle_status)) {
          return rank(b.lifecycle_status) - rank(a.lifecycle_status);
        }
        return b.occurrence_count - a.occurrence_count;
      })
      .slice(0, 5);

    if (activeFps.length > 0) {
      const denom = Math.max(submissions.length, activeFps[0].occurrence_count);
      return activeFps.map((fp, i) => {
        const heading = getHeroHeadingForCategory(fp.category_code, fp.category_name);
        const isRecurring = fp.lifecycle_status === "recurring";
        const supporting =
          submissions.length > 0
            ? `Found in ${fp.occurrence_count} of your last ${denom} submissions across ${fp.distinct_problem_count} problem${fp.distinct_problem_count === 1 ? "" : "s"}.`
            : `Detected ${fp.occurrence_count} time${fp.occurrence_count === 1 ? "" : "s"} across ${fp.distinct_problem_count} problem${fp.distinct_problem_count === 1 ? "" : "s"}.`;
        return {
          id: `fp-${fp.id}`,
          eyebrow: isRecurring ? "Recurring pattern" : "Active pattern",
          primary: heading.primary,
          accent: heading.accent,
          description: supporting,
          ctaLabel: "Review attempts",
          artworkVariant: (heading.artworkVariant + i) % 5,
          actionType: "patterns",
        };
      });
    }

    // Derive honest slides from real submissions when no fingerprints exist yet
    if (submissions.length > 0) {
      const byVerdict = new Map<string, number>();
      for (const s of submissions) {
        if (s.verdict !== "AC") {
          byVerdict.set(s.verdict, (byVerdict.get(s.verdict) ?? 0) + 1);
        }
      }
      const verdictEntries = Array.from(byVerdict.entries()).sort((a, b) => b[1] - a[1]);
      if (verdictEntries.length > 0) {
        const built: HeroSlide[] = verdictEntries.slice(0, 4).map(([verdict, count], i) => {
          const map: Record<string, { primary: string; accent: string; variant: number }> = {
            WA: { primary: "Wrong", accent: "answers", variant: 0 },
            TLE: { primary: "Time limit", accent: "exceeded", variant: 1 },
            MLE: { primary: "Memory limit", accent: "exceeded", variant: 2 },
            RE: { primary: "Runtime", accent: "errors", variant: 4 },
            CE: { primary: "Compile", accent: "errors", variant: 3 },
          };
          const info = map[verdict] ?? {
            primary: VERDICT_META[verdict]?.label ?? verdict,
            accent: "attempts",
            variant: i % 5,
          };
          return {
            id: `verdict-${verdict}`,
            eyebrow: "Submission signal",
            primary: info.primary,
            accent: info.accent,
            description: `Seen in ${count} of your last ${submissions.length} submissions. Run static analysis to pinpoint root causes.`,
            ctaLabel: "Review attempts",
            artworkVariant: info.variant,
            actionType: "submissions",
            verdictFilter: verdict,
          };
        });
        return built;
      }

      return [
        {
          id: "all-clean",
          eyebrow: "Recent streak",
          primary: "Clean",
          accent: "submissions",
          description: `All ${submissions.length} recent submissions are accepted. Keep sharpening edge cases in practice.`,
          ctaLabel: "Open practice",
          artworkVariant: 3,
          actionType: "practice",
        },
      ];
    }

    // Honest zero-data welcome slide (no fake mistake numbers!)
    return [
      {
        id: "empty-start",
        eyebrow: "Diagnostic engine",
        primary: "Recurring",
        accent: "patterns",
        description: loading
          ? "Scanning your recent submissions and mistake fingerprints."
          : "Sync a coding platform or import C++ code to surface your recurring mistakes.",
        ctaLabel: "Connect platform",
        artworkVariant: 0,
        actionType: "integrations",
      },
    ];
  }, [fingerprints, submissions, loading]);

  const safeIndex = slides.length > 0 ? index % slides.length : 0;
  const current = slides[safeIndex];
  const hasMultiple = slides.length > 1;

  const goPrev = () => setIndex((prev) => (prev - 1 + slides.length) % slides.length);
  const goNext = () => setIndex((prev) => (prev + 1) % slides.length);

  const handleTouchStart = (e: TouchEvent<HTMLElement>) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: TouchEvent<HTMLElement>) => {
    if (touchStartX.current === null || !hasMultiple) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    if (Math.abs(delta) > 48) {
      if (delta < 0) goNext();
      else goPrev();
    }
    touchStartX.current = null;
  };

  const formatCounter = (n: number) => String(n).padStart(2, "0");

  return (
    <section
      className="relative isolate overflow-hidden fs-rule-bottom py-10 md:py-16 lg:py-[72px] min-h-[420px] md:min-h-[470px] flex flex-col justify-between"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      aria-label="Recurring mistake highlight"
    >
      {/* Signature Real-Time Molten Copper Generative Artwork */}
      <div
        className="relative md:absolute md:right-[-5%] md:top-0 w-[112%] left-[-6%] md:left-auto md:w-[68%] h-[220px] sm:h-[260px] md:h-full z-[-1] mb-2 md:mb-0"
        style={{
          maskImage: "linear-gradient(90deg, transparent 0%, #000 22%, #000 100%)",
          WebkitMaskImage: "linear-gradient(90deg, transparent 0%, #000 22%, #000 100%)",
        }}
      >
        <CopperArtwork
          variant={current.artworkVariant}
          paused={motionPaused}
          className="w-full h-full"
        />
      </div>

      {/* Left Editorial Copy */}
      <div className="relative z-10 max-w-2xl">
        <div
          className="inline-flex items-center gap-2.5 fs-eyebrow"
          style={{ color: "#ff946f" }}
        >
          <svg
            width="23"
            height="18"
            viewBox="0 0 23 18"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M0 9H5L8 2L13 16L16 9H23"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="fs-wave-path"
            />
          </svg>
          <span>{current.eyebrow}</span>
        </div>

        <div key={current.id} className="fs-enter">
          <h1 className="fs-hero-title mt-6 md:mt-7 mb-5 md:mb-6">
            {current.primary}
            <br />
            <em>{current.accent}.</em>
          </h1>

          <p
            className="text-[15px] md:text-base leading-relaxed max-w-md mb-7 md:mb-8"
            style={{ color: "var(--text-secondary)" }}
          >
            {current.description}
          </p>

          <button
            type="button"
            onClick={() => onAction(current)}
            className="fs-cta min-h-[44px]"
          >
            <span>{current.ctaLabel}</span>
            <span className="fs-arrow" aria-hidden="true">
              ↗
            </span>
          </button>
        </div>
      </div>

      {/* Bottom-Right Pattern Controls */}
      <div className="relative md:absolute md:right-0 md:bottom-12 z-10 mt-8 md:mt-0 flex items-center justify-end gap-2.5">
        <span
          className="font-mono text-[11px] tracking-[0.14em] mr-2 tabular-nums"
          style={{ color: "var(--text-primary)" }}
        >
          {formatCounter(safeIndex + 1)} / {formatCounter(slides.length)}
        </span>
        <button
          type="button"
          className="fs-circle-btn"
          aria-label="Previous pattern"
          disabled={!hasMultiple}
          onClick={goPrev}
          style={{ opacity: hasMultiple ? 1 : 0.45 }}
        >
          ←
        </button>
        <button
          type="button"
          className="fs-circle-btn"
          aria-label="Next pattern"
          disabled={!hasMultiple}
          onClick={goNext}
          style={{ opacity: hasMultiple ? 1 : 0.45 }}
        >
          →
        </button>
      </div>
    </section>
  );
}
