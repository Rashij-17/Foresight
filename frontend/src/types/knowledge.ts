import type { MistakeFingerprintItem } from "./analysis";

export type DiagnosticStatusCode =
  | "INSUFFICIENT_DATA"
  | "LIMITED_PRACTICE"
  | "CONCEPTUAL_WEAKNESS"
  | "IMPLEMENTATION_WEAKNESS"
  | "PROFICIENT";

export interface ProblemScoreSample {
  problem_id: number;
  external_id: string;
  title: string;
  difficulty: number;
  attempts: number;
  first_ac_attempt: number | null;
  outcome_score: number;
  difficulty_weight: number;
  recency_decay: number;
  mistake_penalty: number;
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
}

export interface ConceptMasteryItem {
  id: number;
  slug: string;
  name: string;
  group_name: string;
  difficulty_tier: number;
  description: string;
  proficiency_score: number;
  evidence_confidence: number;
  diagnostic_status: DiagnosticStatusCode;
  attempts_count: number;
  distinct_problems_count: number;
  accepted_count: number;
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

export interface KnowledgeMapResponse {
  concept_count: number;
  formula_metadata: FormulaMetadata;
  summary: Record<DiagnosticStatusCode, number>;
  concepts: ConceptMasteryItem[];
}

export interface PrerequisiteDetail {
  slug: string;
  name: string;
  weight: number;
  proficiency_score: number;
  diagnostic_status: DiagnosticStatusCode;
}

export interface ConceptDetailResponse extends ConceptMasteryItem {
  prerequisite_details: PrerequisiteDetail[];
  related_fingerprints: MistakeFingerprintItem[];
}
