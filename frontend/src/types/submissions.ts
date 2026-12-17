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
  sync_status: "idle" | "syncing" | "synced" | "error" | "manual_only";
  last_error: string;
  last_synced_submission_id: string;
  last_synced_at: string | null;
  profile_metadata: {
    rating?: number | null;
    max_rating?: number | null;
    rank?: string;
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
