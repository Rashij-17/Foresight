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
  created_at: string;
}

export interface SubmissionAnalysisResponse {
  submission_id: number;
  analysis_status: string;
  analysis: SubmissionAnalysisSummary | null;
  findings: SubmissionMistakeFinding[];
}
