import type { RecommendationItem, RecommendationListResponse } from "../types/recommendations";
import { apiRequest } from "./client";

export async function fetchRecommendations(options?: {
  status?: string;
  concept?: string;
  limit?: number;
}): Promise<RecommendationListResponse> {
  const params = new URLSearchParams();
  if (options?.status) params.set("status", options.status);
  if (options?.concept) params.set("concept", options.concept);
  if (options?.limit) params.set("limit", String(options.limit));
  const query = params.toString();
  return apiRequest<RecommendationListResponse>(
    `/api/recommendations/${query ? `?${query}` : ""}`,
    { method: "GET" }
  );
}

export async function refreshRecommendations(limit = 12): Promise<RecommendationListResponse> {
  return apiRequest<RecommendationListResponse>("/api/recommendations/refresh/", {
    method: "POST",
    body: JSON.stringify({ limit }),
  });
}

export async function submitRecommendationFeedback(
  id: number,
  action: "accept" | "dismiss" | "complete" | "reset"
): Promise<RecommendationItem> {
  return apiRequest<RecommendationItem>(`/api/recommendations/${id}/feedback/`, {
    method: "PATCH",
    body: JSON.stringify({ action }),
  });
}
