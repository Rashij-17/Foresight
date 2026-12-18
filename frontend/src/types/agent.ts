export type AgentTriggerType =
  | "SUBMISSION_INGESTED"
  | "FEEDBACK_RECONCILE"
  | "MANUAL_RERUN";

export type AgentRunStatus = "running" | "completed" | "partial_failure" | "failed";

export interface AgentStepOutput {
  step: string;
  status: string;
  ms: number;
  [key: string]: unknown;
}

export interface AgentToolInvocation {
  tool: string;
  status: string;
  ms: number;
  detail: string;
}

export interface AgentRunSummary {
  recurrence_rate_30d?: number | null;
  recurring_mistakes?: number;
  under_revision_mistakes?: number;
  weak_concepts?: number;
  recommendations_count?: number;
  due_revisions?: number;
  warnings?: string[];
  steps_count?: number;
}

export interface AgentRunItem {
  id: number;
  submission_id: number | null;
  trigger_type: AgentTriggerType;
  status: AgentRunStatus;
  current_step: string;
  step_outputs: AgentStepOutput[];
  tool_invocations: AgentToolInvocation[];
  summary: AgentRunSummary;
  error_message: string;
  started_at: string;
  completed_at: string | null;
}

export interface AgentRunListResponse {
  count: number;
  latest: AgentRunItem | null;
  results: AgentRunItem[];
}
