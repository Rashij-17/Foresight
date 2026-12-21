import type {
  ConceptDetailResponse,
  KnowledgeMapResponse,
  KnowledgePlatformFilter,
} from "../types/knowledge";
import { apiRequest } from "./client";

function buildPlatformQuery(platform?: KnowledgePlatformFilter): string {
  if (!platform || platform === "all") return "";
  return `?platform=${encodeURIComponent(platform)}`;
}

export async function fetchKnowledgeMap(
  platform: KnowledgePlatformFilter = "all"
): Promise<KnowledgeMapResponse> {
  return apiRequest<KnowledgeMapResponse>(
    `/api/knowledge/map/${buildPlatformQuery(platform)}`,
    { method: "GET" }
  );
}

export async function recomputeKnowledgeMap(
  platform: KnowledgePlatformFilter = "all"
): Promise<KnowledgeMapResponse> {
  return apiRequest<KnowledgeMapResponse>(
    `/api/knowledge/recompute/${buildPlatformQuery(platform)}`,
    { method: "POST" }
  );
}

export async function fetchConceptDetail(
  slug: string,
  platform: KnowledgePlatformFilter = "all"
): Promise<ConceptDetailResponse> {
  return apiRequest<ConceptDetailResponse>(
    `/api/knowledge/concepts/${encodeURIComponent(slug)}/${buildPlatformQuery(platform)}`,
    { method: "GET" }
  );
}
