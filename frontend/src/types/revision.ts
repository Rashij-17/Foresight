import type { ProblemSummary } from "./submissions";

export type RevisionTriggerType =
  | "failed_problem"
  | "recurring_mistake"
  | "decaying_concept";

export type RevisionStatus = "due" | "scheduled" | "mastered" | "snoozed";

export type RevisionOutcome = "clean" | "hint" | "failed";

export interface RevisionItem {
  id: number;
  trigger_type: RevisionTriggerType;
  item_key: string;
  title: string;
  reason: string;
  problem: ProblemSummary | null;
  fingerprint_id: number | null;
  concept_slug: string | null;
  concept_name: string | null;
  status: RevisionStatus;
  interval_days: number;
  ease_factor: number;
  repetition_count: number;
  next_due_at: string;
  last_reviewed_at: string | null;
  last_outcome: RevisionOutcome | "";
  fsrs_stability: number | null;
  fsrs_difficulty: number | null;
  is_overdue: boolean;
  created_at: string;
  updated_at: string;
}

export interface RevisionQueueResponse {
  count: number;
  scheduler: string;
  initial_intervals_days: number[];
  summary: Record<RevisionStatus, number>;
  results: RevisionItem[];
}
