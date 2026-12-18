import type { ProblemSummary } from "./submissions";

export type RecommendationStatus = "pending" | "accepted" | "completed" | "dismissed";

export interface RecommendationScoreBreakdown {
  mistake_match: number;
  weakness_urgency: number;
  difficulty_fit: number;
  content_sim: number;
  revision_priority: number;
  recency_penalty: number;
  prerequisite_boost: number;
  target_difficulty: number;
  weighted_total: number;
}

export interface RecommendationItem {
  id: number;
  problem: ProblemSummary;
  score: number;
  score_breakdown: RecommendationScoreBreakdown;
  target_concepts: string[];
  matched_fingerprint_ids: number[];
  prerequisite_redirect_from: string;
  reason: string;
  status: RecommendationStatus;
  generated_at: string;
  created_at: string;
}

export interface RecommendationListResponse {
  count: number;
  formula: string;
  ranking_weights: Record<string, number>;
  summary: Record<RecommendationStatus, number>;
  results: RecommendationItem[];
}
