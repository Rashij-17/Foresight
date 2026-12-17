import type { SubmissionAnalyticsPayload } from "../types/analytics";
import { apiRequest } from "./client";

export async function fetchSubmissionAnalytics(options?: {
  days?: number | null;
  platform?: string;
}): Promise<SubmissionAnalyticsPayload> {
  const params = new URLSearchParams();
  if (options?.days) params.set("days", String(options.days));
  if (options?.platform) params.set("platform", options.platform);
  const query = params.toString();
  return apiRequest<SubmissionAnalyticsPayload>(
    `/api/submissions/analytics/${query ? `?${query}` : ""}`,
    { method: "GET" }
  );
}
