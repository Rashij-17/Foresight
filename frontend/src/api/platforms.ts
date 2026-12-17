import type { PlatformAccount, PlatformId, SyncSummary } from "../types/submissions";
import { apiRequest } from "./client";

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

export async function deletePlatformAccount(id: number): Promise<void> {
  await apiRequest<void>(`/api/platforms/accounts/${id}/`, { method: "DELETE" });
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
