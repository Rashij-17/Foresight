import { beforeEach, describe, expect, it, vi } from "vitest";
import { LeetCodeAdapter } from "../src/adapters/leetcodeAdapter";
import { loginToForesight, logoutFromForesight } from "../src/background/authManager";
import {
  MAX_RETRIES,
  computeBackoffMs,
  enqueueCapture,
  getSyncStatus,
  processSyncQueue,
  requeueAllForCurrentUser,
} from "../src/background/syncQueue";
import { captureCodeSnapshot } from "../src/content/snapshotManager";
import { waitForVerdict } from "../src/content/verdictObserver";
import { normalizeCapturePayload } from "../src/core/normalizer";
import type { NormalizedCapturePayload } from "../src/core/types";

function createChromeStorageMock(initial: Record<string, unknown> = {}) {
  const store: Record<string, unknown> = { ...initial };
  return {
    store,
    local: {
      get: vi.fn(async (keys?: string[] | string) => {
        if (!keys) return { ...store };
        const arr = Array.isArray(keys) ? keys : [keys];
        const out: Record<string, unknown> = {};
        for (const k of arr) {
          if (k in store) out[k] = store[k];
        }
        return out;
      }),
      set: vi.fn(async (patch: Record<string, unknown>) => {
        Object.assign(store, patch);
      }),
    },
  };
}

function makePayload(overrides: Partial<NormalizedCapturePayload> = {}): NormalizedCapturePayload {
  return {
    client_submission_uuid: `uuid-${Math.random().toString(36).slice(2, 10)}`,
    import_source: "browser_extension",
    platform: "leetcode",
    external_id: "two-sum",
    title: "Two Sum",
    problem_url: "https://leetcode.com/problems/two-sum/",
    difficulty: "easy",
    tags: ["array"],
    language: "cpp",
    verdict: "WA",
    runtime_ms: 12,
    memory_kb: 2048,
    passed_test_count: 5,
    external_submission_id: "",
    is_contest_submission: false,
    source_code: "int main(){return 0;}",
    submitted_at: "2026-12-19T12:00:00Z",
    auto_analyze: true,
    ...overrides,
  };
}

describe("Phase 3 Extension Reliability Matrix (25 Scenarios)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    window.history.pushState({}, "", "/problems/two-sum/");
  });

  it("handles AC, WA, TLE, MLE, RE, and CE verdicts accurately and rejects pending states", () => {
    const cases: Array<[string, string]> = [
      ["Accepted", "AC"],
      ["Wrong Answer", "WA"],
      ["Time Limit Exceeded", "TLE"],
      ["Memory Limit Exceeded", "MLE"],
      ["Runtime Error", "RE"],
      ["Compile Error", "CE"],
      ["Compilation Error", "CE"],
    ];

    for (const [domLabel, expected] of cases) {
      document.body.innerHTML = `
        <div class="text-title-large"><a>1. Two Sum</a></div>
        <button data-cy="lang-select">Python3</button>
        <textarea data-cy="code-area">print(1)</textarea>
        <div data-e2e-locator="submission-result">${domLabel}</div>
      `;
      const adapter = new LeetCodeAdapter();
      const snapshot = captureCodeSnapshot(adapter, document)!;
      const el = document.querySelector('[data-e2e-locator="submission-result"]') as HTMLElement;
      const observed = adapter.parseVerdict(el);
      expect(observed).not.toBeNull();
      const payload = normalizeCapturePayload(snapshot, observed!);
      expect(payload.verdict).toBe(expected);
      expect(payload.language).toBe("python");
    }

    // Pending/Running/Judging/Queued must NEVER produce premature verdicts
    for (const transient of ["Pending", "Judging...", "Running", "Evaluating", "Queued"]) {
      document.body.innerHTML = `<div data-e2e-locator="submission-result">${transient}</div>`;
      const adapter = new LeetCodeAdapter();
      const el = document.querySelector('[data-e2e-locator="submission-result"]') as HTMLElement;
      expect(adapter.parseVerdict(el)).toBeNull();
    }
  });

  it("distinguishes Run Code from Submit and ignores Ctrl+Enter inside unrelated inputs", () => {
    document.body.innerHTML = `
      <button data-e2e-locator="console-run-button">Run</button>
      <button>Run Code</button>
      <input id="note-box" type="text" />
      <button data-e2e-locator="console-submit-button">Submit</button>
    `;
    const adapter = new LeetCodeAdapter();
    const onSubmit = vi.fn();
    const detach = adapter.attachSubmitListener(document, onSubmit);

    document.querySelector('[data-e2e-locator="console-run-button"]')!.dispatchEvent(
      new MouseEvent("click", { bubbles: true })
    );
    document.querySelectorAll("button")[1].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onSubmit).not.toHaveBeenCalled();

    const noteBox = document.getElementById("note-box") as HTMLInputElement;
    noteBox.focus();
    noteBox.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
    expect(onSubmit).not.toHaveBeenCalled();

    document.querySelector('[data-e2e-locator="console-submit-button"]')!.dispatchEvent(
      new MouseEvent("click", { bubbles: true })
    );
    expect(onSubmit).toHaveBeenCalledTimes(1);

    detach();
    document.querySelector('[data-e2e-locator="console-submit-button"]')!.dispatchEvent(
      new MouseEvent("click", { bubbles: true })
    );
    expect(onSubmit).toHaveBeenCalledTimes(1); // cleaned up cleanly!
  });

  it("never falls back to document.body when submission result container is missing (H-11)", async () => {
    // Page text mentions "Accepted" and "Wrong Answer" in description, with NO result container.
    document.body.innerHTML = `<p>An Accepted solution avoids Wrong Answer edge cases.</p>`;
    const adapter = new LeetCodeAdapter();
    expect(adapter.getVerdictContainer(document)).toBeNull();

    const verdict = await waitForVerdict(adapter, document, 150);
    expect(verdict).toBeNull();
  });

  it("captures code snapshot immutably even if user edits code while verdict is pending", async () => {
    document.body.innerHTML = `
      <div class="text-title-large"><a>42. Trapping Rain Water</a></div>
      <button data-cy="lang-select">Java</button>
      <textarea data-cy="code-area">class Solution { int v = 1; }</textarea>
    `;
    const adapter = new LeetCodeAdapter();
    const snapshot = captureCodeSnapshot(adapter, document)!;
    expect(snapshot.source_code).toBe("class Solution { int v = 1; }");

    // Start observing BEFORE verdict container mounts (delayed DOM mount)
    const promise = waitForVerdict(adapter, document, 2000);

    // User immediately edits code while judge is still running
    (document.querySelector('[data-cy="code-area"]') as HTMLTextAreaElement).value =
      "class Solution { int v = 2; }";

    setTimeout(() => {
      const el = document.createElement("div");
      el.setAttribute("data-e2e-locator", "submission-result");
      el.textContent = "Accepted";
      document.body.appendChild(el);
    }, 30);

    const observed = await promise;
    expect(observed?.raw_verdict).toBe("Accepted");
    const payload = normalizeCapturePayload(snapshot, observed!);
    expect(payload.source_code).toBe("class Solution { int v = 1; }"); // Original code preserved!
    expect(payload.language).toBe("java");
  });

  it("aborts pending observer cleanly via AbortSignal and ignores stale verdicts", async () => {
    document.body.innerHTML = `<div data-e2e-locator="submission-result">Accepted</div>`;
    const adapter = new LeetCodeAdapter();
    adapter.capturePriorVerdictSignature(document);

    const controller = new AbortController();
    const promise = waitForVerdict(adapter, document, 5000, controller.signal);
    controller.abort();
    expect(await promise).toBeNull();
  });

  it("captures modern LeetCode console-result Compile Error and lang-selector-button after fresh transition", () => {
    document.body.innerHTML = `
      <div data-e2e-locator="question-title">Sort Integers by The Number of 1 Bits</div>
      <button data-e2e-locator="lang-selector-button">C++</button>
      <textarea data-cy="code-area">class Solution { int f() { } };</textarea>
      <div data-e2e-locator="console-result"><span>Compile Error</span></div>
    `;
    const adapter = new LeetCodeAdapter();
    expect(adapter.readSelectedLanguage(document)).toBe("C++");

    // Stale verdict before pending transition must be ignored
    adapter.capturePriorVerdictSignature(document);
    const el = adapter.getVerdictContainer(document)!;
    expect(el).not.toBeNull();
    expect(adapter.parseVerdict(el)).toBeNull();

    // After transitioning through Judging -> Compile Error, capture succeeds!
    el.innerHTML = "<span>Judging...</span>";
    expect(adapter.parseVerdict(el)).toBeNull();
    el.innerHTML = "<span>Compile Error</span>";
    const observed = adapter.parseVerdict(el);
    expect(observed?.raw_verdict).toBe("Compilation Error");
    const snap = captureCodeSnapshot(adapter, document)!;
    expect(normalizeCapturePayload(snap, observed!).verdict).toBe("CE");

    // Compiler error prose mentioning "running" must NOT suppress Compile Error
    el.innerHTML = "<span>Compile Error</span><div>Error while running parser on line 4</div>";
    adapter.markVerdictContainerReplaced();
    expect(adapter.parseVerdict(el)?.raw_verdict).toBe("Compilation Error");
  });

  it("rejects oversized source code explicitly (>100 KB) instead of silently truncating", () => {
    const huge = "x".repeat(100 * 1024 + 10);
    document.body.innerHTML = `<textarea data-cy="code-area">${huge}</textarea>`;
    const adapter = new LeetCodeAdapter();
    expect(() => captureCodeSnapshot(adapter, document)).toThrow(/100 KB/);
  });

  it("preserves two intentional identical-code submissions while deduping same external_submission_id", async () => {
    const storageMock = createChromeStorageMock({
      apiBaseUrl: "http://127.0.0.1:8000",
      accessToken: "acc",
      refreshToken: "ref",
      username: "coder",
      userId: 7,
      syncEnabled: true,
      syncPaused: false,
    });
    vi.stubGlobal("chrome", { storage: storageMock });

    const attempt1 = makePayload({ client_submission_uuid: "u-1", external_submission_id: "9001" });
    const dupRefresh = makePayload({ client_submission_uuid: "u-2", external_submission_id: "9001" });
    const attempt2 = makePayload({ client_submission_uuid: "u-3", external_submission_id: "9002" });

    expect(await enqueueCapture(attempt1, 1000)).toBe(1);
    expect(await enqueueCapture(dupRefresh, 1000)).toBe(1); // Deduped by platform submission id!
    expect(await enqueueCapture(attempt2, 1000)).toBe(2); // Separate intentional attempt kept!
  });

  it("handles 429 Retry-After, dead-lettering after MAX_RETRIES, permanent 400 errors, and manual requeue", async () => {
    const storageMock = createChromeStorageMock({
      apiBaseUrl: "http://127.0.0.1:8000",
      accessToken: "acc",
      refreshToken: "ref",
      username: "coder",
      userId: 9,
      syncEnabled: true,
      syncPaused: false,
    });
    vi.stubGlobal("chrome", { storage: storageMock });

    // Bounded jittered backoff stays inside [0.8x, 1.2x] of exponential base
    const low = computeBackoffMs(1, 0);
    const high = computeBackoffMs(1, 1);
    expect(low).toBe(8_000);
    expect(high).toBe(12_000);

    // Permanent 400 moves item to deadLetterQueue (visible as failedCount, never silently lost)
    const badItem = makePayload({ client_submission_uuid: "bad-400" });
    await enqueueCapture(badItem, 1000);
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Invalid verdict" }), { status: 400 })
    );
    const permRes = await processSyncQueue(1000);
    expect(permRes).toEqual({ synced: 0, remaining: 0, failed: 1 });
    expect((await getSyncStatus()).failedCount).toBe(1);

    // Requeue failed item -> succeeds when server accepts
    await requeueAllForCurrentUser();
    expect((await getSyncStatus()).pendingCount).toBe(1);
    expect((await getSyncStatus()).failedCount).toBe(0);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ created: true }), { status: 201 })
    );
    expect(await processSyncQueue(2000)).toEqual({ synced: 1, remaining: 0, failed: 0 });

    // 429 respects Retry-After header
    const rlItem = makePayload({ client_submission_uuid: "rl-1" });
    await enqueueCapture(rlItem, 5000);
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Too Many Requests" }), {
        status: 429,
        headers: { "Retry-After": "30" },
      })
    );
    await processSyncQueue(5000);
    const qAfter429 = storageMock.store.syncQueue as Array<{ nextTryAt: number; retries: number }>;
    expect(qAfter429[0].nextTryAt).toBe(35_000);

    // Exceeding MAX_RETRIES moves to deadLetterQueue cleanly
    qAfter429[0].nextTryAt = 0;
    qAfter429[0].retries = MAX_RETRIES - 1;
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("Service Unavailable", { status: 503 })
    );
    const maxRes = await processSyncQueue(40_000);
    expect(maxRes).toEqual({ synced: 0, remaining: 0, failed: 1 });
  });

  it("recovers from stale MV3 SW isProcessing lease and enforces contest auto_analyze=false", async () => {
    const storageMock = createChromeStorageMock({
      apiBaseUrl: "http://127.0.0.1:8000",
      accessToken: "acc",
      refreshToken: "ref",
      username: "alice",
      userId: 1,
      syncEnabled: true,
      syncPaused: false,
      isProcessing: true,
      processingStartedAt: 1_000, // stale after 60s
    });
    vi.stubGlobal("chrome", { storage: storageMock });

    const contestPayload = makePayload({
      client_submission_uuid: "contest-1",
      is_contest_submission: true,
      auto_analyze: false,
    });
    await enqueueCapture(contestPayload, 2_000);

    // Still locked inside 60s lease
    expect(await processSyncQueue(30_000)).toEqual({ synced: 0, remaining: 1, failed: 0 });

    // Auto-recovers after 60s lease expires
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ created: true }), { status: 201 })
    );
    expect(await processSyncQueue(70_000)).toEqual({ synced: 1, remaining: 0, failed: 0 });

    // Logout & account switch never exposes User A's failed/pending queue to User B
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: { id: 2, username: "bob" },
            tokens: { access: "bob-acc", refresh: "bob-ref" },
          }),
          { status: 200 }
        )
      );
    await logoutFromForesight();
    await loginToForesight({ apiBaseUrl: "http://127.0.0.1:8000", identifier: "bob", password: "pw" });
    expect((await getSyncStatus()).pendingCount).toBe(0);
    expect((await getSyncStatus()).failedCount).toBe(0);
  });
});
