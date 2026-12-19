export type SupportedLanguage = "cpp" | "python" | "java" | "javascript";

export type ExperienceLevel = "beginner" | "intermediate" | "advanced" | "competitive";

export type LearningGoal =
  | "dsa_fundamentals"
  | "competitive_programming"
  | "interview_prep"
  | "mistake_reduction";

export type InterviewGoal = "none" | "internship" | "new_grad" | "experienced";

export interface RankingWeights {
  mistake_match: number;
  weakness_urgency: number;
  difficulty_fit: number;
  content_sim: number;
  revision_priority: number;
  recency_penalty: number;
}

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  onboarding_completed: boolean;
  date_joined: string;
}

export interface UserProfile {
  id: number;
  preferred_languages: SupportedLanguage[];
  experience_level: ExperienceLevel;
  learning_goal: LearningGoal;
  interview_goal: InterviewGoal;
  daily_practice_target_minutes: number;
  daily_problem_target: number;
  ranking_weights: RankingWeights;
  allow_ml_training_consent: boolean;
  allow_external_llm_consent: boolean;
  updated_at: string;
}

export interface AuthTokens {
  access: string;
  refresh?: string;
}

export interface AuthSessionPayload {
  user: AuthUser;
  profile: UserProfile;
  tokens: AuthTokens;
}

export interface MePayload {
  user: AuthUser;
  profile: UserProfile;
}

export interface OnboardingPayload {
  preferred_languages: SupportedLanguage[];
  experience_level: ExperienceLevel;
  learning_goal: LearningGoal;
  interview_goal: InterviewGoal;
  daily_practice_target_minutes: number;
  daily_problem_target: number;
}
