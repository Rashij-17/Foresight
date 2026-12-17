export type NavSectionId =
  | "overview"
  | "submissions"
  | "mistakes"
  | "knowledge"
  | "recommendations"
  | "revision"
  | "mentor"
  | "integrations"
  | "settings";

export interface NavItem {
  id: NavSectionId;
  label: string;
  plannedPhase: string;
  summary: string;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Overview",
    plannedPhase: "Phase 1 (System Health) → Phase 4+",
    summary: "System diagnostics and longitudinal mistake recurrence overview.",
  },
  {
    id: "submissions",
    label: "Submissions",
    plannedPhase: "Phase 3–4",
    summary: "Normalized cross-platform submission history, code viewer, and C++ importer.",
  },
  {
    id: "mistakes",
    label: "Mistake Intelligence",
    plannedPhase: "Phase 5–6",
    summary: "Six-layer mistake findings, AST fingerprints, and personal memory lifecycle.",
  },
  {
    id: "knowledge",
    label: "Knowledge Map",
    plannedPhase: "Phase 7",
    summary: "18-concept DSA proficiency model with conceptual vs. implementation diagnostics.",
  },
  {
    id: "recommendations",
    label: "Recommendations",
    plannedPhase: "Phase 8",
    summary: "Zero-LLM content-based practice recommendations with explicit explanations.",
  },
  {
    id: "revision",
    label: "Revision",
    plannedPhase: "Phase 9",
    summary: "Spaced repetition queue targeting recurring mistakes and weak concepts.",
  },
  {
    id: "mentor",
    label: "AI Mentor",
    plannedPhase: "Phase 11 (Optional Local Ollama)",
    summary: "Evidence-grounded Socratic guidance via local Ollama with template fallback.",
  },
  {
    id: "integrations",
    label: "Integrations",
    plannedPhase: "Phase 3 & 14",
    summary: "Codeforces official API sync, optional authorized source keys, and file/CSV import.",
  },
  {
    id: "settings",
    label: "Settings",
    plannedPhase: "Phase 2",
    summary: "User profile, onboarding targets, ranking weights, and privacy consent controls.",
  },
];
