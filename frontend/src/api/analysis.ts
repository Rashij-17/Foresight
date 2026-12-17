import type {
  MistakeCategoryItem,
  SubmissionAnalysisResponse,
  SubmissionMistakeFinding,
} from "../types/analysis";
import { apiRequest } from "./client";

export async function fetchTaxonomy(): Promise<{
  epistemic_layers: Array<{ code: string; label: string }>;
  categories: MistakeCategoryItem[];
}> {
  return apiRequest("/api/analysis/taxonomy/", { method: "GET" });
}

export async function getSubmissionAnalysis(
  submissionId: number
): Promise<SubmissionAnalysisResponse> {
  return apiRequest<SubmissionAnalysisResponse>(`/api/submissions/${submissionId}/analysis/`, {
    method: "GET",
  });
}

export async function runSubmissionAnalysis(
  submissionId: number
): Promise<SubmissionAnalysisResponse> {
  return apiRequest<SubmissionAnalysisResponse>(`/api/submissions/${submissionId}/analyze/`, {
    method: "POST",
  });
}

export async function listMistakeFindings(filters?: {
  epistemic_layer?: string;
  category?: string;
  feedback_status?: string;
}): Promise<{ count: number; results: SubmissionMistakeFinding[] }> {
  const params = new URLSearchParams();
  if (filters?.epistemic_layer) params.set("epistemic_layer", filters.epistemic_layer);
  if (filters?.category) params.set("category", filters.category);
  if (filters?.feedback_status) params.set("feedback_status", filters.feedback_status);
  const query = params.toString();
  return apiRequest(`/api/mistakes/findings/${query ? `?${query}` : ""}`, { method: "GET" });
}

export async function submitFindingFeedback(
  findingId: number,
  action: "confirm" | "dismiss" | "reclassify",
  categoryCode?: string
): Promise<SubmissionMistakeFinding> {
  return apiRequest<SubmissionMistakeFinding>(`/api/mistakes/findings/${findingId}/feedback/`, {
    method: "PATCH",
    body: JSON.stringify({
      action,
      category_code: categoryCode ?? "",
    }),
  });
}
