import type { RevisionItem, RevisionOutcome, RevisionQueueResponse } from "../types/revision";
import { apiRequest } from "./client";

export async function fetchRevisionQueue(statusFilter?: string): Promise<RevisionQueueResponse> {
  const params = new URLSearchParams();
  if (statusFilter) params.set("status", statusFilter);
  const query = params.toString();
  return apiRequest<RevisionQueueResponse>(`/api/revision/${query ? `?${query}` : ""}`, {
    method: "GET",
  });
}

export async function syncRevisionQueue(): Promise<RevisionQueueResponse> {
  return apiRequest<RevisionQueueResponse>("/api/revision/sync/", {
    method: "POST",
  });
}

export async function reviewRevisionItem(
  id: number,
  outcome: RevisionOutcome
): Promise<RevisionItem> {
  return apiRequest<RevisionItem>(`/api/revision/${id}/review/`, {
    method: "POST",
    body: JSON.stringify({ outcome }),
  });
}

export async function snoozeRevisionItem(id: number, days = 2): Promise<RevisionItem> {
  return apiRequest<RevisionItem>(`/api/revision/${id}/snooze/`, {
    method: "POST",
    body: JSON.stringify({ days }),
  });
}
