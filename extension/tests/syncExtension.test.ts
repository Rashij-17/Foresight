import { beforeEach, describe, expect, it, vi } from "vitest";
import { LeetCodeAdapter } from "../src/adapters/leetcodeAdapter";
import { LocalMockAdapter } from "../src/adapters/localMockAdapter";
import { resolveAdapter } from "../src/adapters/registry";
import {
  loginToForesight,
  logoutFromForesight,
  refreshForesightToken,
} from "../src/background/authManager";
import { enqueueCapture, getSyncStatus, processSyncQueue } from "../src/background/syncQueue";
import { captureCodeSnapshot } from "../src/content/snapshotManager";
import { waitForVerdict } from "../src/content/verdictObserver";
import { normalizeCapturePayload } from "../src/core/normalizer";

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

describe("Foresight Sync Chrome MV3 Core", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    delete document.body.dataset.foresightMockJudge;
    delete document.body.dataset.contestActive;
  });

  it("resolves LocalMockAdapter on mock harness, LeetCodeAdapter on LeetCode, and ignores unrelated sites", () => {
    expect(resolveAdapter(document, "https://example.com/")).toBeNull();
    expect(resolveAdapter(document, "https://leetcode.com/problems/two-sum/")).toBeInstanceOf(
      LeetCodeAdapter
    );

    document.body.dataset.foresightMockJudge = "true";
    const resolved = resolveAdapter(document, "http://localhost:4173/");
    expect(resolved).toBeInstanceOf(LocalMockAdapter);
  });

  it("extracts LeetCode metadata, detects contest lockout, and parses verdicts accurately", () => {
    const adapter = new LeetCodeAdapter();
    expect(adapter.matchesDocument(document, "https://leetcode.com/problems/two-sum/")).toBe(true);
    expect(
      adapter.matchesDocument(document, "https://leetcode.com/contest/weekly-400/problems/foo/")
    ).toBe(true);
    expect(adapter.matchesDocument(document, "https://leetcode.com/problemset/all/")).toBe(false);

    window.history.pushState({}, "", "/problems/two-sum/");
    expect(adapter.isLiveContest(document)).toBe(false);

    document.body.innerHTML = `
      <div class="text-title-large"><a href="/problems/two-sum/">1. Two Sum</a></div>
      <div class="text-difficulty-easy">Easy</div>
      <a href="/tag/array/">Array</a>
      <a href="/tag/hash-table/">Hash Table</a>
      <button data-cy="lang-select">C++</button>
      <div class="monaco-editor">
        <div class="view-lines">
          <div class="view-line" style="top: 19px">    return {};</div>
          <div class="view-line" style="top: 0px">class Solution {</div>
        </div>
      </div>
      <div class="submission-panel">
        <span data-e2e-locator="submission-result">Accepted</span>
        <span>Runtime 0 ms</span>
        <span>Memory 12.5 MB</span>
        <span>57 / 57 testcases passed</span>
      </div>
    `;

    const meta = adapter.extractProblemMetadata(document);
    expect(meta.platform).toBe("leetcode");
    expect(meta.external_id).toBe("two-sum");
    expect(meta.title).toBe("Two Sum");
    expect(meta.difficulty).toBe("easy");
    expect(meta.tags).toEqual(["array", "hash table"]);
    expect(meta.problem_url).toBe("https://leetcode.com/problems/two-sum/");

    // Ordered vertically by style.top
    expect(adapter.readEditorCode(document)).toBe("class Solution {\n    return {};");
    expect(adapter.readSelectedLanguage(document)).toBe("C++");

    const resultEl = document.querySelector('[data-e2e-locator="submission-result"]') as HTMLElement;
    const verdict = adapter.parseVerdict(resultEl);
    expect(verdict).not.toBeNull();
    expect(verdict?.raw_verdict).toBe("Accepted");
    expect(verdict?.runtime_ms).toBe(0);
    expect(verdict?.memory_kb).toBe(12800);
    expect(verdict?.passed_test_count).toBe(57);

    // Contest path triggers lockout
    window.history.pushState({}, "", "/contest/weekly-400/problems/two-sum/");
    expect(adapter.isLiveContest(document)).toBe(true);
    window.history.pushState({}, "", "/");
  });

  it("ignores stale pre-submit verdict and pending states on LeetCode", () => {
    window.history.pushState({}, "", "/problems/two-sum/submissions/12345/");
    document.body.innerHTML = `<span data-e2e-locator="submission-result">Wrong Answer</span>`;

    const adapter = new LeetCodeAdapter();
    adapter.capturePriorVerdictSignature(document);

    const el = document.querySelector('[data-e2e-locator="submission-result"]') as HTMLElement;
    expect(adapter.parseVerdict(el)).toBeNull(); // stale pre-submit verdict ignored

    el.textContent = "Judging...";
    expect(adapter.parseVerdict(el)).toBeNull(); // pending state ignored

    el.textContent = "Time Limit Exceeded";
    const fresh = adapter.parseVerdict(el);
    expect(fresh?.raw_verdict).toBe("Time Limit Exceeded");
    expect(fresh?.external_submission_id).toBe("12345");
    expect(fresh?.runtime_ms).toBeNull();
    window.history.pushState({}, "", "/");
  });

  it("captures snapshot on submit, correlates verdict, and preserves null vs 0", async () => {
    document.body.dataset.foresightMockJudge = "true";
    document.body.dataset.contestActive = "false";
    document.body.innerHTML = `
      <select id="mock-problem-select">
        <option value="two-sum" selected data-platform="leetcode" data-url="https://leetcode.com/problems/two-sum/" data-difficulty="1000" data-tags="arrays,hashing">Two Sum</option>
      </select>
      <select id="mock-language-select"><option value="cpp" selected>C++20</option></select>
      <textarea id="mock-code-editor">int main(){ return 0; }</textarea>
      <button id="mock-submit-btn">Submit</button>
      <div id="mock-verdict-banner"></div>
    `;

    const adapter = new LocalMockAdapter();
    const snapshot = captureCodeSnapshot(adapter, document);
    expect(snapshot).not.toBeNull();
    expect(snapshot?.source_code).toBe("int main(){ return 0; }");
    expect(snapshot?.is_contest_submission).toBe(false);

    const banner = document.getElementById("mock-verdict-banner")!;
    const verdictPromise = waitForVerdict(adapter, document, 2000);

    // Simulate async judge response with runtime=0 (explicit zero) & missing memory (null)
    setTimeout(() => {
      banner.dataset.submissionId = "mock-101";
      banner.dataset.verdict = "WA";
      banner.dataset.runtimeMs = "0";
      banner.dataset.memoryKb = "";
      banner.dataset.passedTests = "4";
    }, 10);

    const observed = await verdictPromise;
    expect(observed).not.toBeNull();

    const payload = normalizeCapturePayload(snapshot!, observed!);
    expect(payload.runtime_ms).toBe(0);
    expect(payload.memory_kb).toBeNull();
    expect(payload.passed_test_count).toBe(4);
    expect(payload.verdict).toBe("WA");
    expect(payload.import_source).toBe("browser_extension");
  });

  it("resolves immediately if verdict was already rendered before observer attached", async () => {
    document.body.dataset.foresightMockJudge = "true";
    document.body.innerHTML = `
      <div id="mock-verdict-banner" data-submission-id="mock-202" data-verdict="AC" data-runtime-ms="12" data-memory-kb="4096" data-passed-tests="15"></div>
    `;
    const adapter = new LocalMockAdapter();
    const observed = await waitForVerdict(adapter, document, 500);
    expect(observed).not.toBeNull();
    expect(observed?.raw_verdict).toBe("AC");
    expect(observed?.external_submission_id).toBe("mock-202");
  });

  it("queues offline submissions, prevents duplicates, backs off on network failure, and syncs on retry", async () => {
    const storageMock = createChromeStorageMock({
      apiBaseUrl: "http://127.0.0.1:8000",
      accessToken: "jwt-acc",
      refreshToken: "jwt-ref",
      username: "rashij",
      userId: 1,
      syncEnabled: true,
      syncPaused: false,
    });
    vi.stubGlobal("chrome", { storage: storageMock });

    const payload = {
      client_submission_uuid: "uuid-abc-123",
      import_source: "browser_extension" as const,
      platform: "leetcode",
      external_id: "two-sum",
      title: "Two Sum",
      problem_url: "https://leetcode.com/problems/two-sum/",
      difficulty: "1000",
      tags: ["arrays"],
      language: "cpp" as const,
      verdict: "WA" as const,
      runtime_ms: 0,
      memory_kb: null,
      passed_test_count: 3,
      external_submission_id: "mock-1",
      is_contest_submission: false,
      source_code: "int main(){return 0;}",
      submitted_at: "2026-12-18T12:00:00Z",
      auto_analyze: true,
    };

    expect(await enqueueCapture(payload, 1000)).toBe(1);
    // Enqueuing same client_submission_uuid again does not duplicate
    expect(await enqueueCapture(payload, 1000)).toBe(1);

    // Offline / network failure keeps item in queue with backoff
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("Network offline"));
    const failRes = await processSyncQueue(1000);
    expect(failRes).toEqual({ synced: 0, remaining: 1, failed: 0 });

    // Respects pause toggle
    await storageMock.local.set({ syncPaused: true });
    const pausedRes = await processSyncQueue(20_000);
    expect(pausedRes).toEqual({ synced: 0, remaining: 1, failed: 0 });

    // Resume and retry after backoff window elapses
    await storageMock.local.set({ syncPaused: false });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ created: true }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );
    const okRes = await processSyncQueue(25_000);
    expect(okRes).toEqual({ synced: 1, remaining: 0, failed: 0 });

    const status = await getSyncStatus();
    expect(status.pendingCount).toBe(0);
    expect(status.lastSyncedProblem).toBe("Two Sum (WA)");
  });

  it("prevents concurrent refresh races, discards refresh after logout, and keeps session on 503 (C-01)", async () => {
    const storageMock = createChromeStorageMock({
      apiBaseUrl: "http://127.0.0.1:8000",
      accessToken: "old-acc",
      refreshToken: "old-ref",
      username: "alice",
      userId: 10,
      syncEnabled: true,
      syncPaused: false,
    });
    vi.stubGlobal("chrome", { storage: storageMock });

    let refreshCount = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      refreshCount += 1;
      await new Promise((r) => setTimeout(r, 20));
      return new Response(JSON.stringify({ access: "new-acc", refresh: "new-ref" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const [a, b, c] = await Promise.all([
      refreshForesightToken(),
      refreshForesightToken(),
      refreshForesightToken(),
    ]);
    expect(refreshCount).toBe(1);
    expect([a, b, c]).toEqual(["new-acc", "new-acc", "new-acc"]);
    expect(storageMock.store.refreshToken).toBe("new-ref");

    // Transient 503 must NOT log the user out
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Service Unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      })
    );
    expect(await refreshForesightToken()).toBeNull();
    expect(storageMock.store.accessToken).toBe("new-acc");

    // Logout during in-flight refresh discards rotated tokens
    let resolveRefresh!: (resp: Response) => void;
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveRefresh = resolve;
        })
    );
    const inFlight = refreshForesightToken();
    await logoutFromForesight();
    resolveRefresh(
      new Response(JSON.stringify({ access: "stale-acc", refresh: "stale-ref" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    expect(await inFlight).toBeNull();
    expect(storageMock.store.accessToken).toBeNull();
    expect(storageMock.store.refreshToken).toBeNull();
  });

  it("isolates queued submissions across logout and account switching (H-11)", async () => {
    const storageMock = createChromeStorageMock({
      apiBaseUrl: "http://127.0.0.1:8000",
      syncEnabled: true,
      syncPaused: false,
    });
    vi.stubGlobal("chrome", { storage: storageMock });

    const payloadA = {
      client_submission_uuid: "uuid-user-a-1",
      import_source: "browser_extension" as const,
      platform: "leetcode",
      external_id: "two-sum",
      title: "Two Sum",
      problem_url: "https://leetcode.com/problems/two-sum/",
      difficulty: "easy",
      tags: ["array"],
      language: "cpp" as const,
      verdict: "WA" as const,
      runtime_ms: 10,
      memory_kb: 1024,
      passed_test_count: 5,
      external_submission_id: "sub-a-1",
      is_contest_submission: false,
      source_code: "int main(){return 0;}",
      submitted_at: "2026-12-19T10:00:00Z",
      auto_analyze: true,
    };

    // Login as User A and queue offline submission
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: { id: 101, username: "demo_alice" },
          tokens: { access: "acc-alice", refresh: "ref-alice" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    await loginToForesight({
      apiBaseUrl: "http://127.0.0.1:8000",
      identifier: "demo_alice",
      password: "pw",
    });
    expect(await enqueueCapture(payloadA, 1000)).toBe(1);

    // Logout User A -> queue preserved safely, scoped to User A
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Logged out" }), { status: 200 })
    );
    await logoutFromForesight();
    expect((await getSyncStatus()).pendingCount).toBe(0);

    // Login as User B -> User A's submission must NEVER sync under User B
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: { id: 202, username: "demo_bob" },
          tokens: { access: "acc-bob", refresh: "ref-bob" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    await loginToForesight({
      apiBaseUrl: "http://127.0.0.1:8000",
      identifier: "demo_bob",
      password: "pw",
    });
    expect((await getSyncStatus()).pendingCount).toBe(0);
    const bobSync = await processSyncQueue(2000);
    expect(bobSync).toEqual({ synced: 0, remaining: 0, failed: 0 });
    expect(fetchSpy).toHaveBeenCalledTimes(1); // Only login call, zero sync-capture calls!

    // Switch back to User A -> User A's unsynced submission IS preserved and syncs under User A
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: "Logged out" }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: { id: 101, username: "demo_alice" },
            tokens: { access: "acc-alice-2", refresh: "ref-alice-2" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ created: true }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        })
      );

    await logoutFromForesight();
    await loginToForesight({
      apiBaseUrl: "http://127.0.0.1:8000",
      identifier: "demo_alice",
      password: "pw",
    });
    expect((await getSyncStatus()).pendingCount).toBe(1);
    const aliceSync = await processSyncQueue(3000);
    expect(aliceSync).toEqual({ synced: 1, remaining: 0, failed: 0 });
  });
});
