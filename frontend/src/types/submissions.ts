import type { SubmissionAnalysisSummary, SubmissionMistakeFinding } from "./analysis";

export type PlatformId =
  | "codeforces"
  | "leetcode"
  | "codechef"
  | "geeksforgeeks"
  | "hackerrank"
  | "atcoder"
  | "other";

export type SubmissionVerdict =
  | "AC"
  | "WA"
  | "TLE"
  | "MLE"
  | "RE"
  | "CE"
  | "PARTIAL"
  | "UNKNOWN";

export type SubmissionLanguage = "cpp" | "python" | "java" | "javascript" | "other";

export interface PlatformAccount {
  id: number;
  platform: PlatformId;
  handle: string;
  include_sources_consent: boolean;
  has_api_credentials: boolean;
  sync_status: "idle" | "syncing" | "synced" | "partial" | "error" | "manual_only";
  last_error: string;
  last_synced_submission_id: string;
  last_synced_at: string | null;
  profile_metadata: {
    rating?: number | null;
    max_rating?: number | null;
    rank?: string;
    leetcode_total_solved?: number | null;
    leetcode_easy_solved?: number | null;
    leetcode_medium_solved?: number | null;
    leetcode_hard_solved?: number | null;
  };
  sync_metadata?: {
    history_completeness?: "complete" | "partial" | "none";
    imported_problems_count?: number;
    imported_solved_count?: number;
    imported_topics_count?: number;
    concept_nodes_covered_count?: number;
    untagged_problems_count?: number;
    missing_dates_count?: number;
    last_import_source?: string;
    last_history_import_at?: string;
    failed_rows_count?: number;
    last_import_error?: string;
    source_note?: string;
  };
  rating_history: Array<{
    contest_id: number;
    contest_name: string;
    rank: number;
    old_rating: number;
    new_rating: number;
    updated_at: number;
  }>;
}

export interface ProblemSummary {
  id: number;
  platform: PlatformId;
  external_id: string;
  title: string;
  canonical_url: string;
  difficulty_label: string;
  difficulty_numeric: number | null;
  constraints_summary: string;
  raw_tags: string[];
  solved_count: number | null;
}

export interface SubmissionItem {
  id: number;
  platform: PlatformId;
  external_submission_id: string;
  client_submission_uuid?: string | null;
  import_source: string;
  problem: ProblemSummary;
  raw_language: string;
  language: SubmissionLanguage;
  raw_verdict: string;
  verdict: SubmissionVerdict;
  passed_test_count: number | null;
  runtime_ms: number | null;
  memory_kb: number | null;
  attempt_sequence: number;
  is_contest_submission: boolean;
  has_source_code: boolean;
  analysis_status: "pending" | "metadata_only" | "analyzed" | "failed";
  submitted_at: string;
  created_at: string;
}

export interface SubmissionDetail extends SubmissionItem {
  source_code: string | null;
  source_code_sha256: string;
}

export interface SyncSummary {
  handle: string;
  fetched_count: number;
  created_count: number;
  skipped_duplicates: number;
  sources_attached: number;
  rating_entries: number;
  used_include_sources: boolean;
}

export interface BatchImportSummary {
  created_count: number;
  skipped_duplicates: number;
  error_count: number;
  errors: Array<{ row: number; error: string }>;
  created_submission_ids: number[];
}

export interface SyncCapturePayload {
  client_submission_uuid: string;
  import_source: "browser_extension" | "workspace" | "vscode_companion";
  platform?: PlatformId;
  problem_url?: string;
  external_id?: string;
  title?: string;
  difficulty?: string;
  tags?: string[];
  language: SubmissionLanguage;
  verdict: SubmissionVerdict;
  passed_test_count?: number | null;
  runtime_ms?: number | null;
  memory_kb?: number | null;
  is_contest_submission?: boolean;
  source_code?: string;
  auto_analyze?: boolean;
}

export interface SyncCaptureResponse {
  created: boolean;
  duplicate: boolean;
  coding_assistance_enabled: boolean;
  contest_lockout_active: boolean;
  submission: SubmissionDetail;
  analysis: SubmissionAnalysisSummary | null;
  findings: SubmissionMistakeFinding[];
}

export interface SyncStatusResponse {
  total_automated_captures: number;
  recent: SubmissionItem[];
}

export interface EvolutionAttemptBrief {
  id: number;
  attempt_sequence: number;
  verdict: SubmissionVerdict;
  language: SubmissionLanguage;
  runtime_ms: number | null;
  memory_kb: number | null;
  submitted_at: string;
}

export interface EvolutionFindingItem {
  category_code: string;
  category_name?: string;
  rule_code: string;
  epistemic_layer: string;
  explanation: string;
  start_line: number | null;
}

export interface ApproachAssessment {
  status: "improved" | "regressed" | "mixed" | "same" | "baseline";
  label: string;
  reasons: string[];
}

export interface NextSubmissionComparison {
  next_submission: EvolutionAttemptBrief;
  unified_diff: string[];
  diff_truncated?: boolean;
  lines_added: number;
  lines_removed: number;
  resolved_findings: EvolutionFindingItem[];
  persisting_findings: EvolutionFindingItem[];
  newly_introduced_findings: EvolutionFindingItem[];
  complexity_change: {
    previous_time: string | null;
    current_time: string | null;
    previous_space: string | null;
    current_space: string | null;
  } | null;
  summary_notes: string[];
  approach_assessment: ApproachAssessment;
}

export interface SubmissionEvolutionResponse {
  has_previous: boolean;
  previous_submission: EvolutionAttemptBrief | null;
  current_submission: EvolutionAttemptBrief;
  unified_diff: string[];
  lines_added: number;
  lines_removed: number;
  resolved_findings: EvolutionFindingItem[];
  persisting_findings: EvolutionFindingItem[];
  newly_introduced_findings: EvolutionFindingItem[];
  complexity_change: {
    previous_time: string | null;
    current_time: string | null;
    previous_space: string | null;
    current_space: string | null;
  } | null;
  summary_notes: string[];
  approach_assessment?: ApproachAssessment;
  mistake_pointers?: EvolutionFindingItem[];
  has_next?: boolean;
  next_comparison?: NextSubmissionComparison | null;
}
