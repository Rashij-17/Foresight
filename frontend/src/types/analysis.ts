export type EpistemicLayerCode =
  | "CONFIRMED_VERDICT"
  | "STATIC_FINDING"
  | "INFERRED_ROOT_CAUSE"
  | "USER_CONFIRMED"
  | "CONCEPTUAL_GAP"
  | "OPTIMIZATION_OPPORTUNITY";

export interface MistakeCategoryItem {
  id: number;
  code: string;
  name: string;
  default_layer: EpistemicLayerCode;
  is_verdict_category: boolean;
  description: string;
}

export interface SubmissionAnalysisSummary {
  id: number;
  analyzer_version: string;
  tools_used: string[];
  tool_warnings: string[];
  estimated_time_complexity: string;
  estimated_space_complexity: string;
  complexity_reason: string;
  ast_metrics: Record<string, unknown>;
  analyzed_at: string;
}

export interface SubmissionMistakeFinding {
  id: number;
  submission_id: number;
  problem_title: string;
  problem_external_id: string;
  platform: string;
  verdict: string;
  category_code: string;
  category_name: string;
  epistemic_layer: EpistemicLayerCode;
  source_tool: string;
  rule_code: string;
  confidence: number;
  evidence_level: string;
  start_line: number | null;
  end_line: number | null;
  evidence_payload: Record<string, unknown>;
  explanation: string;
  corrective_action: string;
  user_feedback_status: "pending" | "confirmed" | "dismissed" | "reclassified";
  reclassified_category_code: string | null;
  fingerprint_id?: number | null;
  algorithmic_pattern?: string;
  ast_signature?: string;
  created_at: string;
}

export interface SubmissionAnalysisResponse {
  submission_id: number;
  analysis_status: string;
  analysis: SubmissionAnalysisSummary | null;
  findings: SubmissionMistakeFinding[];
}

export type LifecycleStatusCode =
  | "newly_detected"
  | "recurring"
  | "under_revision"
  | "improving"
  | "resolved"
  | "insufficient_evidence";

export interface MistakeHistorySnapshotItem {
  id: number;
  window_date: string;
  occurrences_in_window: number;
  independent_attempts_in_window: number;
  lifecycle_status: LifecycleStatusCode;
}

export interface MistakeFingerprintItem {
  id: number;
  category_code: string;
  category_name: string;
  canonical_key: string;
  fingerprint_hash: string;
  title: string;
  algorithmic_pattern: string;
  related_concepts: string[];
  verdict_contexts: string[];
  lifecycle_status: LifecycleStatusCode;
  severity: "low" | "medium" | "high" | "critical";
  evidence_confidence: number;
  occurrence_count: number;
  distinct_problem_count: number;
  independent_clean_streak: number;
  manual_revision_marked: boolean;
  is_dismissed: boolean;
  user_note: string;
  first_seen_at: string;
  last_seen_at: string;
  last_clean_attempt_at: string | null;
  updated_at: string;
}

export interface MistakeFingerprintDetail extends MistakeFingerprintItem {
  feature_vector: Record<string, number>;
  normalized_ast_tokens: string[];
  history_snapshots: MistakeHistorySnapshotItem[];
  occurrences: SubmissionMistakeFinding[];
}

export interface FingerprintListResponse {
  count: number;
  summary: Record<LifecycleStatusCode, number>;
  results: MistakeFingerprintItem[];
}
