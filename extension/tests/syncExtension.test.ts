import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocalMockAdapter } from "../src/adapters/localMockAdapter";
import { resolveAdapter } from "../src/adapters/registry";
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

  it("resolves LocalMockAdapter only on mock harness and refuses external sites", () => {
    expect(resolveAdapter(document, "https://leetcode.com/problems/two-sum/")).toBeNull();

    document.body.dataset.foresightMockJudge = "true";
    const resolved = resolveAdapter(document, "http://localhost:4173/");
    expect(resolved).toBeInstanceOf(LocalMockAdapter);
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
    expect(failRes).toEqual({ synced: 0, remaining: 1 });

    // Respects pause toggle
    await storageMock.local.set({ syncPaused: true });
    const pausedRes = await processSyncQueue(20_000);
    expect(pausedRes).toEqual({ synced: 0, remaining: 1 });

    // Resume and retry after backoff window elapses
    await storageMock.local.set({ syncPaused: false });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ created: true }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );
    const okRes = await processSyncQueue(25_000);
    expect(okRes).toEqual({ synced: 1, remaining: 0 });

    const status = await getSyncStatus();
    expect(status.pendingCount).toBe(0);
    expect(status.lastSyncedProblem).toBe("Two Sum (WA)");
  });
});
