import type { MistakeFingerprintItem } from "./analysis";
import type { PlatformId } from "./submissions";

export type KnowledgePlatformFilter = "all" | "leetcode" | "codeforces";

export type EvidenceMode = "none" | "historical_only" | "mixed" | "detailed";

export type DiagnosticStatusCode =
  | "INSUFFICIENT_DATA"
  | "LIMITED_PRACTICE"
  | "CONCEPTUAL_WEAKNESS"
  | "IMPLEMENTATION_WEAKNESS"
  | "PROFICIENT";

export interface DifficultyDistribution {
  easy: number;
  medium: number;
  hard: number;
  unknown: number;
}

export interface PlatformBreakdownEntry {
  solved: number;
  attempted: number;
  historical_only: number;
  detailed: number;
}

export interface NormalizedTopicStat {
  topic: string;
  count: number;
}

export interface ProblemScoreSample {
  problem_id: number;
  external_id: string;
  title: string;
  platform?: PlatformId;
  canonical_url?: string;
  difficulty: number;
  difficulty_label?: string;
  attempts: number;
  first_ac_attempt: number | null;
  outcome_score: number;
  difficulty_weight: number;
  recency_decay: number;
  mistake_penalty: number;
  source_mode?: "detailed" | "reconciled";
  last_practiced_at?: string | null;
}

export interface ConceptScoreBreakdown {
  formula: string;
  alpha0: number;
  baseline: number;
  weight_sum: number;
  weighted_success_sum: number;
  conceptual_errors: number;
  implementation_errors: number;
  problem_samples: ProblemScoreSample[];
  evidence_mode?: EvidenceMode;
  proficiency_available?: boolean;
  unique_solved_count?: number;
  unique_attempted_count?: number;
  detailed_solved_count?: number;
  detailed_attempted_count?: number;
  historical_only_solved_count?: number;
  historical_only_count?: number;
  accuracy_percent?: number | null;
  first_attempt_ac_rate?: number | null;
  has_sufficient_attempt_history?: boolean;
  platform_breakdown?: Record<string, PlatformBreakdownEntry>;
  difficulty_distribution?: DifficultyDistribution;
  verdict_breakdown?: Record<string, number>;
  normalized_topics?: NormalizedTopicStat[];
}

export interface ConceptMasteryItem {
  id: number;
  slug: string;
  name: string;
  group_name: string;
  difficulty_tier: number;
  description: string;
  proficiency_score: number;
  proficiency_available?: boolean;
  evidence_mode?: EvidenceMode;
  evidence_confidence: number;
  diagnostic_status: DiagnosticStatusCode;
  attempts_count: number;
  distinct_problems_count: number;
  accepted_count: number;
  unique_solved_count?: number;
  unique_attempted_count?: number;
  historical_only_solved_count?: number;
  accuracy_percent?: number | null;
  first_attempt_ac_rate?: number | null;
  has_sufficient_attempt_history?: boolean;
  platform_breakdown?: Record<string, PlatformBreakdownEntry>;
  difficulty_distribution?: DifficultyDistribution;
  verdict_breakdown?: Record<string, number>;
  mistake_count: number;
  recurring_fingerprint_count: number;
  score_breakdown: ConceptScoreBreakdown;
  last_practiced_at: string | null;
  updated_at: string;
  prerequisites: string[];
}

export interface FormulaMetadata {
  alpha0: number;
  baseline_percent: number;
  recency_lambda_per_day: number;
  confidence_rule: string;
}

export interface KnowledgeCoverageSummary {
  platform_filter: string;
  available_platforms: string[];
  total_unique_solved: number;
  total_unique_attempted: number;
  historical_only_problems_count: number;
  detailed_problems_count: number;
  untagged_problems_count: number;
  topics_with_coverage_count: number;
}

export interface KnowledgeMapResponse {
  concept_count: number;
  platform_filter?: KnowledgePlatformFilter | string;
  coverage_summary?: KnowledgeCoverageSummary;
  formula_metadata: FormulaMetadata;
  summary: Record<DiagnosticStatusCode, number>;
  concepts: ConceptMasteryItem[];
}

export interface PrerequisiteDetail {
  slug: string;
  name: string;
  weight: number;
  proficiency_score: number;
  proficiency_available?: boolean;
  unique_solved_count?: number;
  diagnostic_status: DiagnosticStatusCode;
}

export interface KnowledgeQuestionItem {
  problem_id: number;
  external_id: string;
  numeric_id: string;
  title: string;
  platform: PlatformId;
  canonical_url: string;
  difficulty_label: string;
  difficulty_numeric: number | null;
  difficulty_band: "easy" | "medium" | "hard" | "unknown";
  status: "solved" | "attempted";
  source_mode: "detailed" | "historical" | "reconciled";
  raw_tags: string[];
  normalized_topics: string[];
  attempts_count: number | null;
  first_ac_attempt: number | null;
  last_practiced_at: string | null;
  language: string;
  verdicts: string[];
  mistake_count: number;
}

export interface ConceptRecommendationItem {
  id: number;
  problem_id: number;
  platform: PlatformId;
  title: string;
  difficulty_label: string;
  canonical_url: string;
  reason: string;
  score: number;
}

export interface ConceptDetailResponse extends ConceptMasteryItem {
  platform_filter?: string;
  prerequisite_details: PrerequisiteDetail[];
  related_fingerprints: MistakeFingerprintItem[];
  total_questions_count?: number;
  questions?: KnowledgeQuestionItem[];
  recommendations?: ConceptRecommendationItem[];
}
