import type {
  MentorSessionItem,
  MentorSessionListResponse,
  MentorStatusResponse,
} from "../types/mentor";
import { apiRequest } from "./client";

export async function fetchMentorStatus(): Promise<MentorStatusResponse> {
  return apiRequest<MentorStatusResponse>("/api/mentor/status/", { method: "GET" });
}

export async function fetchMentorSessions(): Promise<MentorSessionListResponse> {
  return apiRequest<MentorSessionListResponse>("/api/mentor/sessions/", { method: "GET" });
}

export async function askMentor(payload: {
  submission_id?: number | null;
  fingerprint_id?: number | null;
  hint_level: 1 | 2 | 3;
  question?: string;
  prefer_template?: boolean;
}): Promise<MentorSessionItem> {
  return apiRequest<MentorSessionItem>("/api/mentor/ask/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
