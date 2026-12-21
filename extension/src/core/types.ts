export type NormalizedVerdict = "AC" | "WA" | "TLE" | "MLE" | "RE" | "CE" | "PARTIAL" | "UNKNOWN";

export type NormalizedLanguage = "cpp" | "python" | "java" | "javascript" | "other";

export interface ProblemMetadata {
  platform: string;
  external_id: string;
  title: string;
  problem_url: string;
  difficulty?: string;
  tags?: string[];
}

export interface CodeSnapshot {
  client_submission_uuid: string;
  source_code: string;
  raw_language: string;
  captured_at: string;
  problem: ProblemMetadata;
  is_contest_submission: boolean;
}

export interface ObservedVerdict {
  external_submission_id?: string;
  raw_verdict: string;
  runtime_ms: number | null;
  memory_kb: number | null;
  passed_test_count: number | null;
}

export interface NormalizedCapturePayload {
  client_submission_uuid: string;
  import_source: "browser_extension";
  platform: string;
  external_id: string;
  title: string;
  problem_url: string;
  difficulty: string;
  tags: string[];
  language: NormalizedLanguage;
  verdict: NormalizedVerdict;
  runtime_ms: number | null;
  memory_kb: number | null;
  passed_test_count: number | null;
  external_submission_id: string;
  is_contest_submission: boolean;
  source_code: string;
  submitted_at: string;
  auto_analyze: boolean;
}

export interface QueuedSubmission {
  id: string;
  ownerKey?: string;
  payload: NormalizedCapturePayload;
  retries: number;
  nextTryAt: number;
  lastError?: string;
  failedAt?: string;
  permanentFailure?: boolean;
}

export interface HistoryImportProgress {
  status: "idle" | "running" | "done" | "partial" | "error";
  message: string;
  fetchedCount: number;
  totalCount: number | null;
  pendingRetryCount: number;
  lastImportedAt: string | null;
}

export interface SyncStatusSummary {
  syncEnabled: boolean;
  paused: boolean;
  authenticated: boolean;
  username: string | null;
  apiBaseUrl: string;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  lastSyncedProblem: string | null;
  lastError: string | null;
  contestLockoutActive: boolean;
  historyImport?: HistoryImportProgress;
}
