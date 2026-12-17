import type { SubmissionVerdict } from "./submissions";

export interface AnalyticsSummary {
  total_submissions: number;
  accepted_submissions: number;
  submission_acceptance_rate: number | null;
  distinct_problems_attempted: number;
  distinct_problems_solved: number;
  distinct_solve_rate: number | null;
  first_attempt_total: number;
  first_attempt_ac_count: number;
  first_attempt_ac_rate: number | null;
  source_attached_count: number;
  avg_runtime_ms: number | null;
  runtime_sample_count: number;
  avg_memory_kb: number | null;
  memory_sample_count: number;
}

export interface SubmissionAnalyticsPayload {
  summary: AnalyticsSummary;
  verdict_distribution: Array<{
    verdict: SubmissionVerdict;
    count: number;
    percentage: number;
  }>;
  platform_breakdown: Array<{
    platform: string;
    total: number;
    accepted: number;
    non_accepted: number;
  }>;
  language_breakdown: Array<{
    language: string;
    total: number;
    accepted: number;
  }>;
  daily_timeline: Array<{
    date: string;
    total: number;
    accepted: number;
    failed: number;
  }>;
  tag_breakdown: Array<{
    tag: string;
    attempts: number;
    accepted: number;
    failed: number;
  }>;
  rating_history: Array<{
    handle: string;
    contest_id: number;
    contest_name: string;
    new_rating: number;
    old_rating: number;
    rank: number;
    updated_at: number;
  }>;
}
