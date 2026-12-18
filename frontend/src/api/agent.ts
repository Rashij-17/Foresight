import type { AgentRunItem, AgentRunListResponse, AgentTriggerType } from "../types/agent";
import { apiRequest } from "./client";

export async function fetchAgentRuns(): Promise<AgentRunListResponse> {
  return apiRequest<AgentRunListResponse>("/api/agent/runs/", { method: "GET" });
}

export async function triggerAgentRun(options?: {
  trigger_type?: AgentTriggerType;
  submission_id?: number | null;
}): Promise<AgentRunItem> {
  return apiRequest<AgentRunItem>("/api/agent/run/", {
    method: "POST",
    body: JSON.stringify({
      trigger_type: options?.trigger_type ?? "MANUAL_RERUN",
      submission_id: options?.submission_id ?? null,
    }),
  });
}
