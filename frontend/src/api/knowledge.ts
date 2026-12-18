import type { ConceptDetailResponse, KnowledgeMapResponse } from "../types/knowledge";
import { apiRequest } from "./client";

export async function fetchKnowledgeMap(): Promise<KnowledgeMapResponse> {
  return apiRequest<KnowledgeMapResponse>("/api/knowledge/map/", { method: "GET" });
}

export async function recomputeKnowledgeMap(): Promise<KnowledgeMapResponse> {
  return apiRequest<KnowledgeMapResponse>("/api/knowledge/recompute/", { method: "POST" });
}

export async function fetchConceptDetail(slug: string): Promise<ConceptDetailResponse> {
  return apiRequest<ConceptDetailResponse>(`/api/knowledge/concepts/${slug}/`, { method: "GET" });
}
