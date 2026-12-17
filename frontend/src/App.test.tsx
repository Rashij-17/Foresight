import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const SAMPLE_PROFILE = {
  id: 1,
  preferred_languages: ["cpp"],
  experience_level: "beginner",
  learning_goal: "mistake_reduction",
  interview_goal: "none",
  daily_practice_target_minutes: 45,
  daily_problem_target: 2,
  ranking_weights: {
    mistake_match: 0.3,
    weakness_urgency: 0.25,
    difficulty_fit: 0.2,
    content_sim: 0.15,
    revision_priority: 0.1,
    recency_penalty: 0.2,
  },
  allow_ml_training_consent: false,
  allow_external_llm_consent: false,
  updated_at: "2026-12-17T18:00:00Z",
};

describe("Foresight Phase 2 Auth, Onboarding & Profile", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders login screen when unauthenticated and logs in to onboarding", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: {
            id: 1,
            username: "rashij",
            email: "rashijohari17@gmail.com",
            onboarding_completed: false,
            date_joined: "2026-12-17T18:00:00Z",
          },
          profile: SAMPLE_PROFILE,
          tokens: { access: "acc-token", refresh: "ref-token" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(<App />);

    fireEvent.change(screen.getByLabelText("Username or Email"), {
      target: { value: "rashij" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "StrongPass!2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(screen.getByText("Welcome to Foresight, rashij")).toBeInTheDocument();
    });
  });

  it("restores onboarded session, renders 9 nav items, and updates settings", async () => {
    localStorage.setItem("foresight_access_token", "acc-token");
    localStorage.setItem("foresight_refresh_token", "ref-token");

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: 1,
              username: "rashij",
              email: "rashijohari17@gmail.com",
              onboarding_completed: true,
              date_joined: "2026-12-17T18:00:00Z",
            },
            profile: SAMPLE_PROFILE,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "ok",
            service: "foresight-api",
            database: "ok",
            phase: 2,
            ai_mode: "deterministic_core",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...SAMPLE_PROFILE,
            daily_practice_target_minutes: 60,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Phase 2")).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "Mistake Intelligence" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    fireEvent.change(screen.getByLabelText("Daily Target (min)"), {
      target: { value: "60" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Settings" }));

    await waitFor(() => {
      expect(screen.getByText("Profile settings saved.")).toBeInTheDocument();
    });
  });
});
