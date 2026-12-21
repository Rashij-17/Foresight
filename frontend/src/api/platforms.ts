import type { PlatformAccount, PlatformId, SyncSummary } from "../types/submissions";
import { apiRequest } from "./client";

export interface LeetCodeHistoryImportSummary {
  imported_problems_count: number;
  imported_solved_count: number;
  total_stored_problems_count: number;
  total_stored_solved_count: number;
  created_problems_count: number;
  updated_problems_count: number;
  skipped_duplicates: number;
  detailed_submissions_created: number;
  topics_covered_count: number;
  total_topics_covered_count: number;
  concept_nodes_covered_count: number;
  untagged_problems_count: number;
  missing_dates_count: number;
  error_count: number;
  errors: Array<{ row: number; error: string }>;
  history_completeness: "complete" | "partial" | "none";
  message: string;
  profile_totals?: Record<string, number>;
}

export interface LeetCodeHistoryStatusResponse {
  connected: boolean;
  account: PlatformAccount | null;
  imported_problems_count: number;
  imported_solved_count: number;
  detailed_problems_count: number;
  unique_total_problems_count: number;
  reconciled_count: number;
  imported_topics_count: number;
  concept_nodes_covered_count: number;
  untagged_problems_count: number;
  missing_dates_count: number;
  history_completeness: "complete" | "partial" | "none";
  last_import_source: string;
  last_synced_at: string | null;
  failed_rows_count: number;
  last_import_error: string;
  source_note: string;
}

export async function listPlatformAccounts(): Promise<PlatformAccount[]> {
  return apiRequest<PlatformAccount[]>("/api/platforms/accounts/", { method: "GET" });
}

export async function connectPlatformAccount(input: {
  platform: PlatformId;
  handle: string;
  include_sources_consent?: boolean;
  api_key?: string;
  api_secret?: string;
}): Promise<PlatformAccount> {
  return apiRequest<PlatformAccount>("/api/platforms/accounts/", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function deletePlatformAccount(
  id: number,
  options: { purgeHistory?: boolean } = {}
): Promise<void> {
  const qs = options.purgeHistory ? "?purge_history=true" : "";
  await apiRequest<void>(`/api/platforms/accounts/${id}/${qs}`, { method: "DELETE" });
}

export async function syncPlatformAccount(
  id: number,
  options: { count?: number; include_sources?: boolean } = {}
): Promise<{ summary: SyncSummary; account: PlatformAccount }> {
  return apiRequest<{ summary: SyncSummary; account: PlatformAccount }>(
    `/api/platforms/accounts/${id}/sync/`,
    {
      method: "POST",
      body: JSON.stringify({
        count: options.count ?? 50,
        include_sources: options.include_sources ?? false,
      }),
    }
  );
}

export async function fetchLeetCodeHistoryStatus(): Promise<LeetCodeHistoryStatusResponse> {
  return apiRequest<LeetCodeHistoryStatusResponse>(
    "/api/platforms/leetcode/history-status/",
    { method: "GET" }
  );
}

export async function importLeetCodeHistoryFile(
  file: File,
  options: { handle?: string; completeness?: "complete" | "partial" } = {}
): Promise<{ summary: LeetCodeHistoryImportSummary; account: PlatformAccount | null }> {
  const fd = new FormData();
  fd.append("file", file);
  if (options.handle) fd.append("handle", options.handle);
  if (options.completeness) fd.append("completeness", options.completeness);
  return apiRequest("/api/platforms/leetcode/import-history/", {
    method: "POST",
    body: fd,
  });
}

export async function importLeetCodeHistoryText(
  text: string,
  format: "json" | "csv",
  options: { handle?: string; completeness?: "complete" | "partial" } = {}
): Promise<{ summary: LeetCodeHistoryImportSummary; account: PlatformAccount | null }> {
  if (format === "csv") {
    return apiRequest("/api/platforms/leetcode/import-history/", {
      method: "POST",
      body: JSON.stringify({
        csv_text: text,
        handle: options.handle ?? "",
        completeness: options.completeness ?? "partial",
      }),
    });
  }
  const parsed = JSON.parse(text) as unknown;
  const body = Array.isArray(parsed)
    ? {
        problems: parsed,
        handle: options.handle ?? "",
        completeness: options.completeness ?? "partial",
      }
    : {
        ...(parsed as Record<string, unknown>),
        ...(options.handle ? { handle: options.handle } : {}),
        ...(options.completeness ? { completeness: options.completeness } : {}),
      };
  return apiRequest("/api/platforms/leetcode/import-history/", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function syncLeetCodePublicRecent(
  accountId: number
): Promise<{ summary: LeetCodeHistoryImportSummary; account: PlatformAccount }> {
  return apiRequest(`/api/platforms/accounts/${accountId}/sync-leetcode-recent/`, {
    method: "POST",
  });
}

export async function parseProblemUrl(url: string): Promise<{
  platform: PlatformId;
  external_id: string;
  title_hint: string;
  canonical_url: string;
}> {
  return apiRequest("/api/platforms/parse-url/", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}
