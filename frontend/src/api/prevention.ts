import { apiRequest } from "./client";

export interface PreSubmitAlert {
  fingerprint_id: number | null;
  category_code: string;
  category_name: string;
  match_type: "direct_code_pattern" | "concept_history" | "static_draft_check";
  risk: "high" | "moderate" | "low";
  line: number | null;
  occurrence_count: number;
  message: string;
  checklist_tip: string;
  is_confirmed_bug: boolean;
}

export interface PreSubmitCheckResponse {
  contest_lockout_active: boolean;
  risk_level: "low" | "moderate" | "high";
  static_findings_count: number;
  tools_used: string[];
  alert_count: number;
  alerts: PreSubmitAlert[];
}

export async function checkPreSubmitRisk(payload: {
  source_code: string;
  language: string;
  tags?: string[];
  is_contest_active: boolean;
}): Promise<PreSubmitCheckResponse> {
  return apiRequest<PreSubmitCheckResponse>("/api/prevention/check/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
