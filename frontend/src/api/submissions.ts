import type {
  BatchImportSummary,
  PlatformId,
  SubmissionDetail,
  SubmissionEvolutionResponse,
  SubmissionItem,
  SubmissionLanguage,
  SubmissionVerdict,
  SyncCapturePayload,
  SyncCaptureResponse,
  SyncStatusResponse,
} from "../types/submissions";
import { apiRequest } from "./client";

export async function listSubmissions(filters?: {
  platform?: string;
  verdict?: string;
  search?: string;
  has_source?: string;
}): Promise<{ count: number; results: SubmissionItem[] }> {
  const params = new URLSearchParams();
  if (filters?.platform) params.set("platform", filters.platform);
  if (filters?.verdict) params.set("verdict", filters.verdict);
  if (filters?.search) params.set("search", filters.search);
  if (filters?.has_source) params.set("has_source", filters.has_source);
  const query = params.toString();
  return apiRequest(`/api/submissions/${query ? `?${query}` : ""}`, { method: "GET" });
}

export async function getSubmissionDetail(id: number): Promise<SubmissionDetail> {
  return apiRequest<SubmissionDetail>(`/api/submissions/${id}/`, { method: "GET" });
}

export async function createManualSubmission(input: {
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
  source_code?: string;
}): Promise<{ created: boolean; duplicate: boolean; submission: SubmissionDetail }> {
  return apiRequest("/api/submissions/manual/", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function uploadSubmissionWithFile(
  formData: FormData
): Promise<{ created: boolean; duplicate: boolean; submission: SubmissionDetail }> {
  return apiRequest("/api/submissions/manual/", {
    method: "POST",
    body: formData,
  });
}

export async function attachSourceCode(
  submissionId: number,
  sourceCode: string
): Promise<SubmissionDetail> {
  return apiRequest<SubmissionDetail>(`/api/submissions/${submissionId}/attach-code/`, {
    method: "PATCH",
    body: JSON.stringify({ source_code: sourceCode }),
  });
}

export async function importCsvText(csvText: string): Promise<BatchImportSummary> {
  return apiRequest<BatchImportSummary>("/api/submissions/import-csv/", {
    method: "POST",
    body: JSON.stringify({ csv_text: csvText }),
  });
}

export async function importCsvFile(file: File): Promise<BatchImportSummary> {
  const fd = new FormData();
  fd.append("file", file);
  return apiRequest<BatchImportSummary>("/api/submissions/import-csv/", {
    method: "POST",
    body: fd,
  });
}

export async function importJsonSubmissions(
  submissions: unknown[]
): Promise<BatchImportSummary> {
  return apiRequest<BatchImportSummary>("/api/submissions/import-json/", {
    method: "POST",
    body: JSON.stringify({ submissions }),
  });
}

export async function syncCaptureSubmission(
  payload: SyncCapturePayload
): Promise<SyncCaptureResponse> {
  return apiRequest<SyncCaptureResponse>("/api/submissions/sync-capture/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getSyncStatus(): Promise<SyncStatusResponse> {
  return apiRequest<SyncStatusResponse>("/api/submissions/sync-status/", {
    method: "GET",
  });
}

export async function getSubmissionEvolution(
  submissionId: number
): Promise<SubmissionEvolutionResponse> {
  return apiRequest<SubmissionEvolutionResponse>(`/api/submissions/${submissionId}/evolution/`, {
    method: "GET",
  });
}
