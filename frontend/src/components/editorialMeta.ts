import type { PlatformId, SubmissionVerdict } from "../types/submissions";

export const PLATFORM_SHORT: Record<PlatformId | string, string> = {
  codeforces: "CF",
  leetcode: "LC",
  atcoder: "AT",
  codechef: "CC",
  geeksforgeeks: "GFG",
  hackerrank: "HR",
  other: "OT",
};

export const VERDICT_META: Record<
  SubmissionVerdict | string,
  { label: string; shortLabel: string; color: string; bg: string; border: string }
> = {
  AC: {
    label: "Accepted",
    shortLabel: "AC",
    color: "var(--color-success)",
    bg: "var(--color-success-soft)",
    border: "var(--color-success-border)",
  },
  WA: {
    label: "Wrong Answer",
    shortLabel: "WA",
    color: "var(--color-error)",
    bg: "var(--color-error-soft)",
    border: "var(--color-error-border)",
  },
  TLE: {
    label: "Time Limit",
    shortLabel: "TLE",
    color: "var(--color-warning)",
    bg: "var(--color-warning-soft)",
    border: "var(--color-warning-border)",
  },
  MLE: {
    label: "Memory Limit",
    shortLabel: "MLE",
    color: "var(--color-warning)",
    bg: "var(--color-warning-soft)",
    border: "var(--color-warning-border)",
  },
  RE: {
    label: "Runtime Error",
    shortLabel: "RE",
    color: "#f28b82",
    bg: "rgba(242, 139, 130, 0.11)",
    border: "rgba(242, 139, 130, 0.32)",
  },
  CE: {
    label: "Compile Error",
    shortLabel: "CE",
    color: "var(--accent-peach)",
    bg: "var(--accent-soft)",
    border: "var(--border-accent)",
  },
  PARTIAL: {
    label: "Partial",
    shortLabel: "PT",
    color: "var(--color-info)",
    bg: "var(--color-info-soft)",
    border: "var(--color-info-border)",
  },
  UNKNOWN: {
    label: "Unknown",
    shortLabel: "?",
    color: "var(--text-muted)",
    bg: "rgba(170, 166, 159, 0.08)",
    border: "var(--border-subtle)",
  },
};

export interface EditorialHeadingPair {
  primary: string;
  accent: string;
  artworkVariant: number;
}

export const CATEGORY_HERO_HEADINGS: Record<string, EditorialHeadingPair> = {
  BOUNDARY_CONDITIONS: { primary: "Off-by-one", accent: "errors", artworkVariant: 0 },
  COMPLEXITY: { primary: "Time limit", accent: "exceeded", artworkVariant: 1 },
  INTEGER_OVERFLOW: { primary: "Integer", accent: "overflow", artworkVariant: 2 },
  EDGE_CASES: { primary: "Missing", accent: "edge cases", artworkVariant: 3 },
  INITIALIZATION: { primary: "Uninitialized", accent: "state", artworkVariant: 4 },
  ALGORITHM_SELECTION: { primary: "Algorithm", accent: "mismatch", artworkVariant: 1 },
  DATA_STRUCTURE_SELECTION: { primary: "Suboptimal", accent: "structures", artworkVariant: 3 },
  RECURSION: { primary: "Recursion", accent: "bounds", artworkVariant: 2 },
  MEMORY_MANAGEMENT: { primary: "Memory", accent: "overhead", artworkVariant: 2 },
  IMPLEMENTATION_ERROR: { primary: "Boundary", accent: "conditions", artworkVariant: 0 },
  LOGICAL_ERROR: { primary: "Logic", accent: "errors", artworkVariant: 4 },
  CONCEPTUAL_UNDERSTANDING: { primary: "Concept", accent: "gaps", artworkVariant: 3 },
};

export function getHeroHeadingForCategory(
  categoryCode: string,
  fallbackName?: string
): EditorialHeadingPair {
  const found = CATEGORY_HERO_HEADINGS[categoryCode];
  if (found) return found;
  if (fallbackName) {
    const words = fallbackName.trim().split(/\s+/);
    if (words.length >= 2) {
      return {
        primary: words.slice(0, -1).join(" "),
        accent: words[words.length - 1].toLowerCase(),
        artworkVariant: Math.abs(categoryCode.length) % 5,
      };
    }
    return {
      primary: fallbackName,
      accent: "patterns",
      artworkVariant: Math.abs(categoryCode.length) % 5,
    };
  }
  return { primary: "Recurring", accent: "patterns", artworkVariant: 0 };
}

export function formatRelativeTime(isoString: string): string {
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMonth = Math.round(diffDay / 30);
  if (diffMonth < 12) return `${diffMonth}mo ago`;
  return `${Math.round(diffMonth / 12)}y ago`;
}
