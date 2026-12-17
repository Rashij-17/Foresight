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

const EMPTY_ANALYTICS = {
  summary: {
    total_submissions: 0,
    accepted_submissions: 0,
    submission_acceptance_rate: null,
    distinct_problems_attempted: 0,
    distinct_problems_solved: 0,
    distinct_solve_rate: null,
    first_attempt_total: 0,
    first_attempt_ac_count: 0,
    first_attempt_ac_rate: null,
    source_attached_count: 0,
    avg_runtime_ms: null,
    runtime_sample_count: 0,
    avg_memory_kb: null,
    memory_sample_count: 0,
  },
  verdict_distribution: [],
  platform_breakdown: [],
  language_breakdown: [],
  daily_timeline: [],
  tag_breakdown: [],
  rating_history: [],
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Foresight Phase 4 Shell, Submissions & Verdict Analytics", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders login screen when unauthenticated and logs in to onboarding", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        user: {
          id: 1,
          username: "rashij",
          email: "rashijohari17@gmail.com",
          onboarding_completed: false,
          date_joined: "2026-12-17T18:00:00Z",
        },
        profile: SAMPLE_PROFILE,
        tokens: { access: "acc-token", refresh: "ref-token" },
      })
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

  it("renders honest empty analytics state and updates Settings", async () => {
    localStorage.setItem("foresight_access_token", "acc-token");
    localStorage.setItem("foresight_refresh_token", "ref-token");

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/auth/me/")) {
        return Promise.resolve(
          jsonResponse({
            user: {
              id: 1,
              username: "rashij",
              email: "rashijohari17@gmail.com",
              onboarding_completed: true,
              date_joined: "2026-12-17T18:00:00Z",
            },
            profile: SAMPLE_PROFILE,
          })
        );
      }
      if (url.includes("/api/health/")) {
        return Promise.resolve(
          jsonResponse({
            status: "ok",
            service: "foresight-api",
            database: "ok",
            phase: 4,
            ai_mode: "deterministic_core",
          })
        );
      }
      if (url.includes("/api/submissions/analytics/")) {
        return Promise.resolve(jsonResponse(EMPTY_ANALYTICS));
      }
      if (url.includes("/api/profile/")) {
        return Promise.resolve(
          jsonResponse({ ...SAMPLE_PROFILE, daily_practice_target_minutes: 60 })
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Phase 4")).toBeInTheDocument();
      expect(screen.getByText("No submissions recorded in this window yet")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.change(screen.getByLabelText("Daily Target (min)"), {
      target: { value: "60" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Settings" }));

    await waitFor(() => {
      expect(screen.getByText("Profile settings saved.")).toBeInTheDocument();
    });
  });

  it("renders populated KPIs and Submissions distinguishing null Unavailable from 0 ms", async () => {
    localStorage.setItem("foresight_access_token", "acc-token");
    localStorage.setItem("foresight_refresh_token", "ref-token");

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/auth/me/")) {
        return Promise.resolve(
          jsonResponse({
            user: {
              id: 1,
              username: "rashij",
              email: "rashijohari17@gmail.com",
              onboarding_completed: true,
              date_joined: "2026-12-17T18:00:00Z",
            },
            profile: SAMPLE_PROFILE,
          })
        );
      }
      if (url.includes("/api/health/")) {
        return Promise.resolve(
          jsonResponse({
            status: "ok",
            service: "foresight-api",
            database: "ok",
            phase: 4,
            ai_mode: "deterministic_core",
          })
        );
      }
      if (url.includes("/api/submissions/analytics/")) {
        return Promise.resolve(
          jsonResponse({
            summary: {
              total_submissions: 2,
              accepted_submissions: 1,
              submission_acceptance_rate: 50.0,
              distinct_problems_attempted: 1,
              distinct_problems_solved: 1,
              distinct_solve_rate: 100.0,
              first_attempt_total: 1,
              first_attempt_ac_count: 0,
              first_attempt_ac_rate: 0.0,
              source_attached_count: 1,
              avg_runtime_ms: 15.0,
              runtime_sample_count: 2,
              avg_memory_kb: null,
              memory_sample_count: 0,
            },
            verdict_distribution: [
              { verdict: "AC", count: 1, percentage: 50.0 },
              { verdict: "WA", count: 1, percentage: 50.0 },
            ],
            platform_breakdown: [{ platform: "codeforces", total: 2, accepted: 1, non_accepted: 1 }],
            language_breakdown: [{ language: "cpp", total: 2, accepted: 1 }],
            daily_timeline: [{ date: "2026-12-17", total: 2, accepted: 1, failed: 1 }],
            tag_breakdown: [{ tag: "greedy", attempts: 2, accepted: 1, failed: 1 }],
            rating_history: [],
          })
        );
      }
      if (url.includes("/api/submissions/")) {
        return Promise.resolve(
          jsonResponse({
            count: 1,
            results: [
              {
                id: 10,
                platform: "codeforces",
                external_submission_id: "555",
                import_source: "codeforces_api",
                problem: {
                  id: 1,
                  platform: "codeforces",
                  external_id: "1900A",
                  title: "Cover in Water",
                  canonical_url: "https://codeforces.com/contest/1900/problem/A",
                  difficulty_label: "800",
                  difficulty_numeric: 800,
                  constraints_summary: "",
                  raw_tags: ["greedy"],
                  solved_count: null,
                },
                raw_language: "GNU C++20",
                language: "cpp",
                raw_verdict: "OK",
                verdict: "AC",
                passed_test_count: 5,
                runtime_ms: 0,
                memory_kb: null,
                attempt_sequence: 1,
                is_contest_submission: false,
                has_source_code: false,
                analysis_status: "metadata_only",
                submitted_at: "2026-12-17T18:00:00Z",
                created_at: "2026-12-17T18:00:00Z",
              },
            ],
          })
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText("15 ms (2)")).toBeInTheDocument();
      expect(screen.getByText("Memory unavailable")).toBeInTheDocument();
      expect(screen.getByText("Verdict Distribution")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Submissions" }));

    await waitFor(() => {
      expect(screen.getByText(/Cover in Water/)).toBeInTheDocument();
      expect(screen.getByText("0 ms")).toBeInTheDocument();
      expect(screen.getByText("Unavailable")).toBeInTheDocument();
    });
  });

  it("handles non-JSON HTML error responses cleanly without JSON SyntaxError", async () => {
    localStorage.setItem("foresight_access_token", "acc-token");
    localStorage.setItem("foresight_refresh_token", "ref-token");

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/auth/me/")) {
        return Promise.resolve(
          jsonResponse({
            user: {
              id: 1,
              username: "rashij",
              email: "rashijohari17@gmail.com",
              onboarding_completed: true,
              date_joined: "2026-12-17T18:00:00Z",
            },
            profile: SAMPLE_PROFILE,
          })
        );
      }
      if (url.includes("/api/health/")) {
        return Promise.resolve(
          jsonResponse({
            status: "ok",
            service: "foresight-api",
            database: "ok",
            phase: 4,
            ai_mode: "deterministic_core",
          })
        );
      }
      if (url.includes("/api/submissions/analytics/")) {
        return Promise.resolve(
          new Response("<!DOCTYPE html><html><body>404 Not Found</body></html>", {
            status: 404,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          })
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(<App />);
    await waitFor(() => {
      expect(
        screen.getByText(/Server returned HTTP 404 \(non-JSON response\)/i)
      ).toBeInTheDocument();
    });
  });

  it("renders Mistake Intelligence findings and supports user confirmation", async () => {
    localStorage.setItem("foresight_access_token", "acc-token");
    localStorage.setItem("foresight_refresh_token", "ref-token");

    const sampleFinding = {
      id: 77,
      submission_id: 10,
      problem_title: "Line Trip",
      problem_external_id: "1901A",
      platform: "codeforces",
      verdict: "WA",
      category_code: "INTEGER_OVERFLOW",
      category_name: "Integer Overflow",
      epistemic_layer: "INFERRED_ROOT_CAUSE",
      source_tool: "dsa_rule_engine",
      rule_code: "CPP_INT_MUL_OVERFLOW",
      confidence: 0.83,
      evidence_level: "high",
      start_line: 6,
      end_line: 6,
      evidence_payload: { snippet: "long long res = a * b;" },
      explanation: "Multiplying two 32-bit ints overflows before widening.",
      corrective_action: "Use 1LL * a * b.",
      user_feedback_status: "pending",
      reclassified_category_code: null,
      created_at: "2026-12-17T18:00:00Z",
    };

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/api/auth/me/")) {
        return Promise.resolve(
          jsonResponse({
            user: {
              id: 1,
              username: "rashij",
              email: "rashijohari17@gmail.com",
              onboarding_completed: true,
              date_joined: "2026-12-17T18:00:00Z",
            },
            profile: SAMPLE_PROFILE,
          })
        );
      }
      if (url.includes("/api/health/")) {
        return Promise.resolve(
          jsonResponse({
            status: "ok",
            service: "foresight-api",
            database: "ok",
            phase: 5,
            ai_mode: "deterministic_core",
          })
        );
      }
      if (url.includes("/api/submissions/analytics/")) {
        return Promise.resolve(jsonResponse(EMPTY_ANALYTICS));
      }
      if (url.includes("/api/analysis/taxonomy/")) {
        return Promise.resolve(
          jsonResponse({
            epistemic_layers: [],
            categories: [
              {
                id: 1,
                code: "INTEGER_OVERFLOW",
                name: "Integer Overflow",
                default_layer: "INFERRED_ROOT_CAUSE",
                is_verdict_category: false,
                description: "Overflow",
              },
            ],
          })
        );
      }
      if (url.includes("/api/mistakes/findings/77/feedback/") && init?.method === "PATCH") {
        return Promise.resolve(
          jsonResponse({
            ...sampleFinding,
            epistemic_layer: "USER_CONFIRMED",
            confidence: 1.0,
            user_feedback_status: "confirmed",
          })
        );
      }
      if (url.includes("/api/mistakes/findings/")) {
        return Promise.resolve(jsonResponse({ count: 1, results: [sampleFinding] }));
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Phase 5")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Mistake Intelligence" }));

    await waitFor(() => {
      expect(screen.getByText("long long res = a * b;")).toBeInTheDocument();
      expect(screen.getAllByText("Inferred Hypothesis").length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText("pending")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(screen.getAllByText("User Confirmed").length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText("confirmed")).toBeInTheDocument();
    });
  });
});
