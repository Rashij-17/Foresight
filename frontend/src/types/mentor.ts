export interface RecommendedOllamaModel {
  id: string;
  size: string;
  note: string;
}

export interface MentorStatusResponse {
  ollama_available: boolean;
  active_provider: "ollama" | "template_fallback";
  default_model: string;
  recommended_models: RecommendedOllamaModel[];
  sessions_count: number;
}

export interface MentorSessionItem {
  id: number;
  submission_id: number | null;
  problem_title: string | null;
  fingerprint_id: number | null;
  hint_level: number;
  provider: "ollama" | "template_fallback" | string;
  model_name: string;
  is_fallback: boolean;
  user_question: string;
  guidance_text: string;
  evidence_used: string[];
  created_at: string;
}

export interface MentorSessionListResponse {
  count: number;
  results: MentorSessionItem[];
}
