import type {
  AuthSessionPayload,
  MePayload,
  OnboardingPayload,
  UserProfile,
} from "../types/auth";
import { apiRequest, clearStoredTokens, setStoredTokens } from "./client";

export async function registerUser(input: {
  username: string;
  email: string;
  password: string;
}): Promise<AuthSessionPayload> {
  const data = await apiRequest<AuthSessionPayload>("/api/auth/register/", {
    method: "POST",
    auth: false,
    body: JSON.stringify(input),
  });
  setStoredTokens(data.tokens);
  return data;
}

export async function loginUser(input: {
  identifier: string;
  password: string;
}): Promise<AuthSessionPayload> {
  const data = await apiRequest<AuthSessionPayload>("/api/auth/login/", {
    method: "POST",
    auth: false,
    body: JSON.stringify(input),
  });
  setStoredTokens(data.tokens);
  return data;
}

export async function logoutUser(): Promise<void> {
  try {
    await apiRequest<{ detail: string }>("/api/auth/logout/", {
      method: "POST",
      body: JSON.stringify({}),
    });
  } catch {
    // Always clear client session state even if offline or token already expired.
  } finally {
    clearStoredTokens();
  }
}

export async function fetchMe(): Promise<MePayload> {
  return apiRequest<MePayload>("/api/auth/me/", { method: "GET" });
}

export async function completeOnboarding(input: OnboardingPayload): Promise<MePayload> {
  return apiRequest<MePayload>("/api/profile/onboarding/", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateProfile(
  patch: Partial<Omit<UserProfile, "id" | "updated_at">>
): Promise<UserProfile> {
  return apiRequest<UserProfile>("/api/profile/", {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}
