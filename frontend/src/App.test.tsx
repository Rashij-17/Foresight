import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearStoredTokens, setStoredTokens } from "./api/client";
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
    clearStoredTokens();
    window.history.replaceState({}, "", "/");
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
    setStoredTokens({ access: "acc-token" });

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
    fireEvent.change(await screen.findByLabelText("Daily Target (min)"), {
      target: { value: "60" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Settings" }));

    await waitFor(() => {
      expect(screen.getByText("Profile settings saved.")).toBeInTheDocument();
    });
  });

  it("renders populated KPIs and Submissions distinguishing null Unavailable from 0 ms", async () => {
    setStoredTokens({ access: "acc-token" });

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
    setStoredTokens({ access: "acc-token" });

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
    setStoredTokens({ access: "acc-token" });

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

  it("captures practice workspace attempts with auto-analysis and supports contest lockout", async () => {
    setStoredTokens({ access: "fake-access" });

    const capturedPayloads: Array<Record<string, unknown>> = [];
    const baseSub = {
      id: 99,
      platform: "leetcode",
      external_submission_id: "ws-1",
      client_submission_uuid: "uuid-ws-1",
      import_source: "workspace",
      problem: {
        id: 50,
        platform: "leetcode",
        external_id: "two-sum",
        title: "Two Sum",
        canonical_url: "https://leetcode.com/problems/two-sum/",
        difficulty_label: "",
        difficulty_numeric: null,
        constraints_summary: "",
        raw_tags: [],
        solved_count: null,
      },
      raw_language: "cpp",
      language: "cpp",
      raw_verdict: "WA",
      verdict: "WA",
      passed_test_count: null,
      runtime_ms: null,
      memory_kb: null,
      attempt_sequence: 1,
      is_contest_submission: false,
      has_source_code: true,
      analysis_status: "analyzed",
      submitted_at: "2026-12-18T12:00:00Z",
      created_at: "2026-12-18T12:00:00Z",
      source_code: "int main() { int x; return 0; }",
      source_code_sha256: "abc",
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
      if (url.includes("/api/submissions/sync-capture/") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        capturedPayloads.push(body);
        const isContest = Boolean(body.is_contest_submission);
        return Promise.resolve(
          jsonResponse(
            {
              created: true,
              duplicate: false,
              coding_assistance_enabled: !isContest,
              contest_lockout_active: isContest,
              submission: {
                ...baseSub,
                is_contest_submission: isContest,
                analysis_status: isContest ? "pending" : "analyzed",
              },
              analysis: isContest
                ? null
                : {
                    id: 11,
                    analyzer_version: "phase5-v1",
                    tools_used: ["tree-sitter-cpp"],
                    tool_warnings: [],
                    estimated_time_complexity: "O(n)",
                    estimated_space_complexity: "O(1)",
                    complexity_reason: "Single pass",
                    ast_metrics: {},
                    analyzed_at: "2026-12-18T12:00:00Z",
                  },
              findings: [],
            },
            201
          )
        );
      }
      if (url.includes("/api/submissions/")) {
        return Promise.resolve(jsonResponse({ count: 1, results: [baseSub] }));
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Phase 5")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Submissions" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Practice Workspace/i })).toBeInTheDocument()
    );

    fireEvent.click(screen.getByRole("button", { name: /Practice Workspace/i }));
    expect(screen.getByLabelText("Foresight Practice Workspace")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Problem ID (e.g. two-sum)"), {
      target: { value: "two-sum" },
    });
    fireEvent.change(screen.getByPlaceholderText("Problem Title"), {
      target: { value: "Two Sum" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Capture Attempt & Auto-Analyze/i }));

    await waitFor(() => {
      expect(capturedPayloads).toHaveLength(1);
      expect(capturedPayloads[0].import_source).toBe("workspace");
      expect(capturedPayloads[0].auto_analyze).toBe(true);
      expect(screen.getByText(/0 finding\(s\) recorded/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText(/Live Contest Mode/i));
    fireEvent.click(screen.getByRole("button", { name: /Record Contest Attempt/i }));

    await waitFor(() => {
      expect(capturedPayloads).toHaveLength(2);
      expect(capturedPayloads[1].is_contest_submission).toBe(true);
      expect(capturedPayloads[1].auto_analyze).toBe(false);
      expect(screen.getByText(/analysis held \(live contest mode\)/i)).toBeInTheDocument();
    });
  });

  it("compares submission evolution across attempts and renders resolved findings and diff", async () => {
    setStoredTokens({ access: "fake-access" });

    const attemptTwo = {
      id: 202,
      platform: "leetcode",
      external_submission_id: "ws-2",
      import_source: "workspace",
      problem: {
        id: 50,
        platform: "leetcode",
        external_id: "two-sum",
        title: "Two Sum",
        canonical_url: "https://leetcode.com/problems/two-sum/",
        difficulty_label: "",
        difficulty_numeric: null,
        constraints_summary: "",
        raw_tags: [],
        solved_count: null,
      },
      raw_language: "cpp",
      language: "cpp",
      raw_verdict: "AC",
      verdict: "AC",
      passed_test_count: null,
      runtime_ms: 8,
      memory_kb: 1024,
      attempt_sequence: 2,
      is_contest_submission: false,
      has_source_code: true,
      analysis_status: "analyzed",
      submitted_at: "2026-12-18T12:05:00Z",
      created_at: "2026-12-18T12:05:00Z",
      source_code: "int main() { return 0; }",
      source_code_sha256: "def",
    };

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
            phase: 5,
            ai_mode: "deterministic_core",
          })
        );
      }
      if (url.includes("/api/submissions/analytics/")) {
        return Promise.resolve(jsonResponse(EMPTY_ANALYTICS));
      }
      if (url.includes("/api/submissions/202/evolution/")) {
        return Promise.resolve(
          jsonResponse({
            has_previous: true,
            previous_submission: {
              id: 201,
              attempt_sequence: 1,
              verdict: "WA",
              language: "cpp",
              runtime_ms: 12,
              memory_kb: 1024,
              submitted_at: "2026-12-18T12:00:00Z",
            },
            current_submission: {
              id: 202,
              attempt_sequence: 2,
              verdict: "AC",
              language: "cpp",
              runtime_ms: 8,
              memory_kb: 1024,
              submitted_at: "2026-12-18T12:05:00Z",
            },
            unified_diff: [
              "--- attempt#1 (WA)",
              "+++ attempt#2 (AC)",
              "@@ -1,1 +1,1 @@",
              "-int x;",
              "+int x = 0;",
            ],
            lines_added: 1,
            lines_removed: 1,
            resolved_findings: [
              {
                category_code: "UNINITIALIZED_VARIABLE",
                rule_code: "CPP_UNINIT_VAR",
                epistemic_layer: "STATIC_FINDING",
                explanation: "Local variable x initialized before use.",
                start_line: 1,
              },
            ],
            persisting_findings: [],
            newly_introduced_findings: [],
            complexity_change: {
              previous_time: "O(n^2)",
              current_time: "O(n)",
              previous_space: "O(1)",
              current_space: "O(n)",
            },
            summary_notes: ["Resolved 1 static finding(s) from Attempt #1."],
          })
        );
      }
      if (url.includes("/api/submissions/202/")) {
        return Promise.resolve(jsonResponse(attemptTwo));
      }
      if (url.includes("/api/analysis/submissions/202/")) {
        return Promise.resolve(jsonResponse({ submission_id: 202, analysis_status: "analyzed", analysis: null, findings: [] }));
      }
      if (url.includes("/api/submissions/")) {
        return Promise.resolve(jsonResponse({ count: 1, results: [attemptTwo] }));
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Phase 5")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Submissions" }));
    await waitFor(() => expect(screen.getByText(/Two Sum/)).toBeInTheDocument());

    fireEvent.click(screen.getByText(/Two Sum/));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Compare Evolution/i })).toBeInTheDocument()
    );

    fireEvent.click(screen.getByRole("button", { name: /Compare Evolution/i }));

    await waitFor(() => {
      expect(screen.getByLabelText("Submission Evolution Analysis")).toBeInTheDocument();
      expect(screen.getByText(/Resolved \(1\)/i)).toBeInTheDocument();
      expect(screen.getByText("UNINITIALIZED_VARIABLE")).toBeInTheDocument();
      expect(screen.getByText("+int x = 0;")).toBeInTheDocument();
    });
  });

  it("renders personal mistake memory fingerprints, inspector AST tokens, and revision transition", async () => {
    setStoredTokens({ access: "fake-access" });

    let currentLifecycle = "recurring";
    const sampleFp = {
      id: 11,
      category_code: "BOUNDARY_CONDITIONS",
      category_name: "Boundary Conditions",
      canonical_key: "BOUNDARY_CONDITIONS::INCLUSIVE_UPPER_BOUND_INDEXING",
      fingerprint_hash: "fp-hash-11",
      title: "Inclusive upper-bound loop / off-by-one array indexing",
      algorithmic_pattern: "INCLUSIVE_UPPER_BOUND_INDEXING",
      related_concepts: ["arrays", "binary-search"],
      verdict_contexts: ["WA", "RE"],
      lifecycle_status: "recurring",
      severity: "high",
      evidence_confidence: 0.85,
      occurrence_count: 2,
      distinct_problem_count: 2,
      independent_clean_streak: 1,
      manual_revision_marked: false,
      is_dismissed: false,
      user_note: "",
      first_seen_at: "2026-12-01T10:00:00Z",
      last_seen_at: "2026-12-18T10:00:00Z",
      last_clean_attempt_at: null,
      updated_at: "2026-12-18T10:00:00Z",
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
            phase: 6,
            ai_mode: "deterministic_core",
          })
        );
      }
      if (url.includes("/api/submissions/analytics/")) {
        return Promise.resolve(jsonResponse(EMPTY_ANALYTICS));
      }
      if (url.includes("/api/analysis/taxonomy/")) {
        return Promise.resolve(jsonResponse({ epistemic_layers: [], categories: [] }));
      }
      if (url.includes("/api/mistakes/findings/")) {
        return Promise.resolve(jsonResponse({ count: 0, results: [] }));
      }
      if (url.includes("/api/mistakes/fingerprints/11/") && init?.method === "PATCH") {
        currentLifecycle = "under_revision";
        return Promise.resolve(
          jsonResponse({
            ...sampleFp,
            lifecycle_status: currentLifecycle,
            manual_revision_marked: true,
            feature_vector: {},
            normalized_ast_tokens: ["NODE:for_statement", "<="],
            history_snapshots: [],
            occurrences: [],
          })
        );
      }
      if (url.includes("/api/mistakes/fingerprints/11/")) {
        return Promise.resolve(
          jsonResponse({
            ...sampleFp,
            lifecycle_status: currentLifecycle,
            feature_vector: {},
            normalized_ast_tokens: ["NODE:for_statement", "<="],
            history_snapshots: [
              {
                id: 1,
                window_date: "2026-12-18",
                occurrences_in_window: 2,
                independent_attempts_in_window: 0,
                lifecycle_status: currentLifecycle,
              },
            ],
            occurrences: [],
          })
        );
      }
      if (url.includes("/api/mistakes/fingerprints/")) {
        return Promise.resolve(
          jsonResponse({
            count: 1,
            summary: {
              recurring: currentLifecycle === "recurring" ? 1 : 0,
              under_revision: currentLifecycle === "under_revision" ? 1 : 0,
              newly_detected: 0,
              improving: 0,
              resolved: 0,
              insufficient_evidence: 0,
            },
            results: [{ ...sampleFp, lifecycle_status: currentLifecycle }],
          })
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Phase 6")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Mistake Intelligence" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Personal Mistake Memory Fingerprints")).toBeInTheDocument();
      expect(
        screen.getByText("Inclusive upper-bound loop / off-by-one array indexing")
      ).toBeInTheDocument();
      expect(screen.getByText("Recurring: 1")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Inspect Pattern/i }));
    await waitFor(() => {
      expect(screen.getByLabelText("Fingerprint Inspector")).toBeInTheDocument();
      expect(screen.getByText("NODE:for_statement")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /^Revise$/i }));
    await waitFor(() => {
      expect(screen.getByText("Under Revision: 1")).toBeInTheDocument();
    });
  });

  it("renders Knowledge Map concepts, documented Bayesian breakdown, and concept inspector", async () => {
    setStoredTokens({ access: "fake-access" });

    const sampleConcepts = [
      {
        id: 1,
        slug: "arrays",
        name: "Arrays & Prefix Techniques",
        group_name: "Tier 1 — Foundations",
        difficulty_tier: 1,
        description: "Contiguous indexing and prefix sums.",
        proficiency_score: 76.5,
        evidence_confidence: 0.78,
        diagnostic_status: "PROFICIENT",
        attempts_count: 8,
        distinct_problems_count: 6,
        accepted_count: 6,
        mistake_count: 0,
        recurring_fingerprint_count: 0,
        score_breakdown: {
          formula: "bayesian_smoothed_weighted_outcome",
          alpha0: 2.0,
          baseline: 0.35,
          weight_sum: 4.5,
          weighted_success_sum: 4.1,
          conceptual_errors: 0,
          implementation_errors: 0,
          problem_samples: [],
        },
        last_practiced_at: "2026-12-18T10:00:00Z",
        updated_at: "2026-12-18T10:00:00Z",
        prerequisites: [],
      },
      {
        id: 2,
        slug: "binary-search",
        name: "Binary Search & Search on Answer",
        group_name: "Tier 2 — Linear & Search Patterns",
        difficulty_tier: 2,
        description: "Monotonic predicate search and termination bounds.",
        proficiency_score: 48.2,
        evidence_confidence: 0.63,
        diagnostic_status: "IMPLEMENTATION_WEAKNESS",
        attempts_count: 6,
        distinct_problems_count: 4,
        accepted_count: 1,
        mistake_count: 3,
        recurring_fingerprint_count: 1,
        score_breakdown: {
          formula: "bayesian_smoothed_weighted_outcome",
          alpha0: 2.0,
          baseline: 0.35,
          weight_sum: 3.1,
          weighted_success_sum: 1.5,
          conceptual_errors: 0,
          implementation_errors: 3,
          problem_samples: [
            {
              problem_id: 10,
              external_id: "bs-1",
              title: "Search Lower Bound",
              difficulty: 1500,
              attempts: 2,
              first_ac_attempt: null,
              outcome_score: 0.0,
              difficulty_weight: 0.8889,
              recency_decay: 0.99,
              mistake_penalty: 0.25,
            },
          ],
        },
        last_practiced_at: "2026-12-18T10:00:00Z",
        updated_at: "2026-12-18T10:00:00Z",
        prerequisites: ["arrays"],
      },
    ];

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
            phase: 7,
            ai_mode: "deterministic_core",
          })
        );
      }
      if (url.includes("/api/submissions/analytics/")) {
        return Promise.resolve(jsonResponse(EMPTY_ANALYTICS));
      }
      if (url.includes("/api/knowledge/concepts/binary-search/")) {
        return Promise.resolve(
          jsonResponse({
            ...sampleConcepts[1],
            prerequisite_details: [
              {
                slug: "arrays",
                name: "Arrays & Prefix Techniques",
                weight: 1.0,
                proficiency_score: 76.5,
                diagnostic_status: "PROFICIENT",
              },
            ],
            related_fingerprints: [],
          })
        );
      }
      if (url.includes("/api/knowledge/map/")) {
        return Promise.resolve(
          jsonResponse({
            concept_count: 2,
            formula_metadata: {
              alpha0: 2.0,
              baseline_percent: 35.0,
              recency_lambda_per_day: 0.015,
              confidence_rule: "1 - exp(-0.25 * distinct_problems)",
            },
            summary: {
              PROFICIENT: 1,
              IMPLEMENTATION_WEAKNESS: 1,
              CONCEPTUAL_WEAKNESS: 0,
              LIMITED_PRACTICE: 0,
              INSUFFICIENT_DATA: 0,
            },
            concepts: sampleConcepts,
          })
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Phase 7")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Knowledge Map" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Dynamic Knowledge Map")).toBeInTheDocument();
      expect(screen.getByText("Binary Search & Search on Answer")).toBeInTheDocument();
      expect(screen.getByText("Implementation Weakness: 1")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Binary Search & Search on Answer"));

    await waitFor(() => {
      expect(screen.getByLabelText("Concept Proficiency Inspector")).toBeInTheDocument();
      expect(screen.getByText("Search Lower Bound")).toBeInTheDocument();
      expect(screen.getByText(/Arrays & Prefix Techniques: 77% \(PROFICIENT\)/i)).toBeInTheDocument();
    });
  });

  it("renders Phase 8 zero-LLM recommendations and supports dismiss feedback", async () => {
    setStoredTokens({ access: "fake-access" });

    const sampleRec = {
      id: 42,
      problem: {
        id: 77,
        platform: "leetcode",
        external_id: "koko-eating-bananas",
        title: "Koko Eating Bananas",
        canonical_url: "https://leetcode.com/problems/koko-eating-bananas/",
        difficulty_label: "medium",
        difficulty_numeric: 1400,
        constraints_summary: "",
        raw_tags: ["arrays", "binary search"],
        solved_count: null,
      },
      score: 0.78,
      score_breakdown: {
        mistake_match: 0.9,
        weakness_urgency: 0.8,
        difficulty_fit: 0.85,
        content_sim: 0.7,
        revision_priority: 0.75,
        recency_penalty: 0.0,
        prerequisite_boost: 0.0,
        target_difficulty: 1350,
        weighted_total: 0.78,
      },
      target_concepts: ["arrays", "binary-search"],
      matched_fingerprint_ids: [11],
      prerequisite_redirect_from: "",
      reason: "Targets your recurring Boundary Conditions pattern (3x across 2 problem(s)); matches your target difficulty zone (~1350) at 1400.",
      status: "pending",
      generated_at: "2026-12-18T12:00:00Z",
      created_at: "2026-12-18T12:00:00Z",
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
            phase: 8,
            ai_mode: "deterministic_core",
          })
        );
      }
      if (url.includes("/api/submissions/analytics/")) {
        return Promise.resolve(jsonResponse(EMPTY_ANALYTICS));
      }
      if (url.includes("/api/recommendations/42/feedback/") && init?.method === "PATCH") {
        return Promise.resolve(jsonResponse({ ...sampleRec, status: "dismissed" }));
      }
      if (url.includes("/api/recommendations/")) {
        return Promise.resolve(
          jsonResponse({
            count: 1,
            formula: "w1*MistakeMatch + w2*WeaknessUrgency + w3*DifficultyFit + w4*ContentSim + w5*RevisionPriority - w6*RecencyPenalty",
            ranking_weights: SAMPLE_PROFILE.ranking_weights,
            summary: { pending: 1, accepted: 0, completed: 0, dismissed: 0 },
            results: [sampleRec],
          })
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Phase 8")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Practice" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Personalized Problem Recommendations")).toBeInTheDocument();
      expect(screen.getByText("Koko Eating Bananas")).toBeInTheDocument();
      expect(screen.getByText(/Boundary Conditions pattern/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Dismiss Koko Eating Bananas" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Restore" })).toBeInTheDocument();
    });
  });

  it("renders Phase 9 SM-2 spaced revision queue and records clean review", async () => {
    setStoredTokens({ access: "fake-access" });

    const sampleRevItem = {
      id: 91,
      trigger_type: "failed_problem",
      item_key: "problem:77",
      title: "Binary Search Lower Bound",
      reason: "Last attempt ended in WA over 24h ago with no accepted solve yet.",
      problem: null,
      fingerprint_id: null,
      concept_slug: null,
      concept_name: null,
      status: "due",
      interval_days: 1,
      ease_factor: 2.5,
      repetition_count: 0,
      next_due_at: "2026-12-18T12:00:00Z",
      last_reviewed_at: null,
      last_outcome: "",
      fsrs_stability: null,
      fsrs_difficulty: null,
      is_overdue: true,
      created_at: "2026-12-17T12:00:00Z",
      updated_at: "2026-12-17T12:00:00Z",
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
            phase: 9,
            ai_mode: "deterministic_core",
          })
        );
      }
      if (url.includes("/api/submissions/analytics/")) {
        return Promise.resolve(jsonResponse(EMPTY_ANALYTICS));
      }
      if (url.includes("/api/revision/91/review/") && init?.method === "POST") {
        return Promise.resolve(
          jsonResponse({
            ...sampleRevItem,
            status: "scheduled",
            interval_days: 1,
            ease_factor: 2.6,
            repetition_count: 1,
          })
        );
      }
      if (url.includes("/api/revision/")) {
        return Promise.resolve(
          jsonResponse({
            count: 1,
            scheduler: "sm2_mvp_fsrs_ready",
            initial_intervals_days: [1, 3, 7, 14, 30],
            summary: { due: 1, scheduled: 0, mastered: 0, snoozed: 0 },
            results: [sampleRevItem],
          })
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Phase 9")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Practice" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Spaced Repetition Revision Queue")).toBeInTheDocument();
      expect(screen.getByText("Binary Search Lower Bound")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Clean solve for Binary Search Lower Bound" }));

    await waitFor(() => {
      expect(screen.getByText(/SM-2 spaced repetition · 0 due now/i)).toBeInTheDocument();
    });
  });

  it("triggers Phase 10 deterministic intelligence agent and inspects 10-step trace", async () => {
    setStoredTokens({ access: "fake-access" });

    const sampleRun = {
      id: 42,
      submission_id: null,
      trigger_type: "MANUAL_RERUN",
      status: "completed",
      current_step: "evaluate_improvement",
      step_outputs: [
        { step: "observe", status: "ok", ms: 1 },
        { step: "normalize", status: "ok", ms: 1 },
        { step: "static_analysis", status: "skipped", ms: 0 },
        { step: "classify", status: "ok", ms: 2 },
        { step: "fingerprint", status: "ok", ms: 4 },
        { step: "memory_update", status: "ok", ms: 2 },
        { step: "knowledge_update", status: "ok", ms: 6 },
        { step: "recommend", status: "ok", ms: 9 },
        { step: "revision_schedule", status: "ok", ms: 3 },
        { step: "evaluate_improvement", status: "ok", ms: 1 },
      ],
      tool_invocations: [],
      summary: {
        recurrence_rate_30d: 0.25,
        recurring_mistakes: 1,
        under_revision_mistakes: 0,
        weak_concepts: 2,
        recommendations_count: 12,
        due_revisions: 3,
        warnings: [],
        steps_count: 10,
      },
      error_message: "",
      started_at: "2026-12-18T12:00:00Z",
      completed_at: "2026-12-18T12:00:01Z",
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
            phase: 10,
            ai_mode: "deterministic_core",
          })
        );
      }
      if (url.includes("/api/submissions/analytics/")) {
        return Promise.resolve(jsonResponse(EMPTY_ANALYTICS));
      }
      if (url.includes("/api/agent/run/") && init?.method === "POST") {
        return Promise.resolve(jsonResponse(sampleRun, 201));
      }
      if (url.includes("/api/agent/runs/")) {
        return Promise.resolve(jsonResponse({ count: 0, latest: null, results: [] }));
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Phase 10")).toBeInTheDocument());
    expect(screen.getByLabelText("Deterministic Intelligence Agent")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Run full analysis/i }));

    await waitFor(() => {
      expect(screen.getByText(/#42 · completed/i)).toBeInTheDocument();
      expect(screen.getByText("evaluate_improvement")).toBeInTheDocument();
      expect(screen.getByText("25%")).toBeInTheDocument();
    });
  });

  it("renders Phase 11 Socratic AI Mentor with honest template fallback indicator", async () => {
    setStoredTokens({ access: "fake-access" });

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
            phase: 11,
            ai_mode: "deterministic_core",
          })
        );
      }
      if (url.includes("/api/submissions/analytics/")) {
        return Promise.resolve(jsonResponse(EMPTY_ANALYTICS));
      }
      if (url.includes("/api/mentor/status/")) {
        return Promise.resolve(
          jsonResponse({
            ollama_available: false,
            active_provider: "template_fallback",
            default_model: "qwen2.5-coder:1.5b",
            recommended_models: [],
            sessions_count: 0,
          })
        );
      }
      if (url.includes("/api/mentor/sessions/")) {
        return Promise.resolve(jsonResponse({ count: 0, results: [] }));
      }
      if (url.includes("/api/mentor/ask/") && init?.method === "POST") {
        return Promise.resolve(
          jsonResponse(
            {
              id: 5,
              submission_id: null,
              problem_title: null,
              fingerprint_id: null,
              hint_level: 2,
              provider: "template_fallback",
              model_name: "deterministic-template-v1",
              is_fallback: true,
              user_question: "Why WA on edge test?",
              guidance_text: "Level 2 — Check empty input and n=1 bounds.",
              evidence_used: ["Recurring pattern: Off-by-one loop bound (3x)"],
              created_at: "2026-12-19T12:00:00Z",
            },
            201
          )
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText("Phase 11")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Practice" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Socratic AI Mentor")).toBeInTheDocument();
      expect(screen.getByText(/Template fallback \(\$0\)/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("radio", { name: /Level 2/i }));
    fireEvent.change(
      screen.getByPlaceholderText(/Ask about your recurring mistake/i),
      { target: { value: "Why WA on edge test?" } }
    );
    fireEvent.click(screen.getByRole("button", { name: /Ask mentor/i }));

    await waitFor(() => {
      expect(screen.getByText(/Check empty input and n=1 bounds/i)).toBeInTheDocument();
      expect(screen.getByText(/Off-by-one loop bound/i)).toBeInTheDocument();
    });
  });

  it("allows clearing numeric target inputs without a sticky leading zero and strips 0120 to 120", async () => {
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

    const minutesInput = (await screen.findByLabelText(
      "Daily Practice Target (minutes)"
    )) as HTMLInputElement;

    fireEvent.change(minutesInput, { target: { value: "" } });
    expect(minutesInput.value).toBe("");

    fireEvent.change(minutesInput, { target: { value: "0120" } });
    expect(minutesInput.value).toBe("120");
  });

  it("serves the Foresight Sync extension download and installation instructions", async () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Extension" }));

    await waitFor(() => {
      expect(screen.getByText("Foresight Sync Browser Extension")).toBeInTheDocument();
    });

    const downloadLink = screen.getByRole("link", { name: /Download Extension/i });
    expect(downloadLink).toHaveAttribute("href", "/downloads/foresight-sync-v0.2.0-prod.zip");
    expect(downloadLink).toHaveAttribute("download", "foresight-sync-v0.3.1.zip");
    expect(screen.getByText("Installation Instructions")).toBeInTheDocument();
    expect(screen.getAllByText("chrome://extensions").length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: /Back to Sign In/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
    });
  });
});
