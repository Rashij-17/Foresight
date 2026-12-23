/**
 * Read-only MAIN-world helper for LeetCode pages.
 *
 * 1) Responds strictly on explicit submit events from the Foresight Sync content script
 *    so full Monaco editor buffers are captured accurately without keylogging.
 * 2) Responds strictly on explicit user-initiated historical import requests by calling
 *    LeetCode's own same-origin GraphQL endpoint inside the user's open browser tab.
 *
 * Privacy guarantee: NEVER reads document.cookie, NEVER accesses CSRF tokens, and
 * NEVER transmits any authentication credential or session cookie to Foresight.
 */

interface BridgeRequest {
  source: "foresight-sync-content";
  type: "READ_MONACO_CODE" | "READ_LEETCODE_HISTORY" | "CHECK_SUBMISSION_STATUS";
  requestId: string;
  submissionId?: string;
}

interface LeetCodeHistoryItem {
  numeric_id: string;
  slug: string;
  title: string;
  difficulty: string;
  tags: string[];
  status: "solved" | "attempted";
  solved: boolean;
  submitted_at?: string;
  language?: string;
  external_submission_id?: string;
  verdict?: string;
}

const HISTORY_PAGE_SIZE = 100;
const HISTORY_MAX_PAGES = 50;
const HISTORY_PACE_MS = 220;

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callSameOriginGraphql(
  query: string,
  variables: Record<string, unknown> = {}
): Promise<Record<string, unknown>> {
  const resp = await fetch("/graphql", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query, variables }),
  });

  if (resp.status === 401 || resp.status === 403) {
    throw new Error("AUTH_REQUIRED");
  }
  if (resp.status === 429) {
    throw new Error("RATE_LIMITED");
  }
  if (!resp.ok) {
    throw new Error(`HTTP_${resp.status}`);
  }
  const body = (await resp.json()) as {
    data?: Record<string, unknown>;
    errors?: Array<{ message?: string }>;
  };
  if (body.errors?.length && !body.data) {
    throw new Error(body.errors[0].message || "GRAPHQL_ERROR");
  }
  return body.data ?? {};
}

function postProgress(requestId: string, fetched: number, total: number | null, message: string): void {
  window.postMessage(
    {
      source: "foresight-sync-bridge",
      type: "LEETCODE_HISTORY_PROGRESS",
      requestId,
      fetched,
      total,
      message,
    },
    window.location.origin
  );
}

async function fetchLeetCodeHistory(requestId: string): Promise<Record<string, unknown>> {
  try {
    postProgress(requestId, 0, null, "Checking LeetCode sign-in...");
    const statusData = await callSameOriginGraphql(
      `query globalUserStatus { userStatus { isSignedIn username } }`
    );
    const userStatus = (statusData.userStatus ?? {}) as {
      isSignedIn?: boolean;
      username?: string;
    };

    if (!userStatus.isSignedIn || !userStatus.username) {
      return {
        ok: false,
        reason: "NOT_SIGNED_IN",
        message: "Please sign in to LeetCode in this browser tab, then retry import.",
      };
    }

    const username = userStatus.username;
    const collected = new Map<string, LeetCodeHistoryItem>();
    let totalReported: number | null = null;
    let partialReason = "";

    const listQuery = `
      query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
        problemsetQuestionList: questionList(
          categorySlug: $categorySlug
          limit: $limit
          skip: $skip
          filters: $filters
        ) {
          total: totalNum
          questions: data {
            questionFrontendId
            title
            titleSlug
            difficulty
            status
            topicTags {
              name
              slug
            }
          }
        }
      }
    `;

    // 1. Fetch all AC (solved) questions with gentle pagination pacing
    for (let page = 0; page < HISTORY_MAX_PAGES; page += 1) {
      const skip = page * HISTORY_PAGE_SIZE;
      let data: Record<string, unknown>;
      try {
        data = await callSameOriginGraphql(listQuery, {
          categorySlug: "",
          limit: HISTORY_PAGE_SIZE,
          skip,
          filters: { status: "AC" },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "FETCH_FAILED";
        partialReason =
          msg === "RATE_LIMITED"
            ? "LeetCode rate-limited pagination before all solved problems were fetched."
            : "Network interruption stopped pagination early.";
        break;
      }

      const ql = (data.problemsetQuestionList ?? {}) as {
        total?: number;
        questions?: Array<{
          questionFrontendId?: string;
          title?: string;
          titleSlug?: string;
          difficulty?: string;
          status?: string;
          topicTags?: Array<{ name?: string; slug?: string }>;
        }>;
      };
      if (typeof ql.total === "number") {
        totalReported = ql.total;
      }
      const questions = Array.isArray(ql.questions) ? ql.questions : [];
      if (questions.length === 0) break;

      for (const q of questions) {
        if (!q.titleSlug) continue;
        collected.set(q.titleSlug.toLowerCase(), {
          numeric_id: String(q.questionFrontendId ?? ""),
          slug: q.titleSlug.toLowerCase(),
          title: q.title || q.titleSlug,
          difficulty: String(q.difficulty ?? ""),
          tags: (q.topicTags ?? [])
            .map((t) => (t.name || t.slug || "").trim())
            .filter(Boolean),
          status: "solved",
          solved: true,
        });
      }

      postProgress(
        requestId,
        collected.size,
        totalReported,
        totalReported
          ? `Fetched ${collected.size} / ${totalReported} solved problems...`
          : `Fetched ${collected.size} solved problems...`
      );

      if (questions.length < HISTORY_PAGE_SIZE) break;
      if (totalReported !== null && skip + questions.length >= totalReported) break;
      await sleepMs(HISTORY_PACE_MS);
    }

    // 2. Non-fatal: fetch TRIED (attempted but unsolved) questions
    try {
      const triedData = await callSameOriginGraphql(listQuery, {
        categorySlug: "",
        limit: HISTORY_PAGE_SIZE,
        skip: 0,
        filters: { status: "TRIED" },
      });
      const triedQl = (triedData.problemsetQuestionList ?? {}) as {
        questions?: Array<{
          questionFrontendId?: string;
          title?: string;
          titleSlug?: string;
          difficulty?: string;
          topicTags?: Array<{ name?: string; slug?: string }>;
        }>;
      };
      for (const q of triedQl.questions ?? []) {
        const slug = (q.titleSlug || "").toLowerCase();
        if (!slug || collected.has(slug)) continue;
        collected.set(slug, {
          numeric_id: String(q.questionFrontendId ?? ""),
          slug,
          title: q.title || slug,
          difficulty: String(q.difficulty ?? ""),
          tags: (q.topicTags ?? [])
            .map((t) => (t.name || t.slug || "").trim())
            .filter(Boolean),
          status: "attempted",
          solved: false,
        });
      }
    } catch {
      // Optional enrichment only; ignore if LeetCode rejects TRIED filter
    }

    // 3. Non-fatal: enrich up to 20 most recent ACs with real timestamps & languages
    try {
      const recentData = await callSameOriginGraphql(
        `query recentAcSubmissions($username: String!, $limit: Int!) {
          recentAcSubmissionList(username: $username, limit: $limit) {
            id
            title
            titleSlug
            timestamp
            lang
          }
        }`,
        { username, limit: 20 }
      );
      const recent = Array.isArray(recentData.recentAcSubmissionList)
        ? (recentData.recentAcSubmissionList as Array<{
            id?: string;
            title?: string;
            titleSlug?: string;
            timestamp?: string | number;
            lang?: string;
          }>)
        : [];
      for (const item of recent) {
        const slug = (item.titleSlug || "").toLowerCase();
        if (!slug) continue;
        const tsNum = Number(item.timestamp);
        const iso =
          Number.isFinite(tsNum) && tsNum > 0
            ? new Date(tsNum * 1000).toISOString()
            : undefined;
        const existing = collected.get(slug);
        if (existing) {
          if (iso && (!existing.submitted_at || iso > existing.submitted_at)) {
            existing.submitted_at = iso;
          }
          if (item.lang && !existing.language) {
            existing.language = item.lang;
          }
          if (item.id && !existing.external_submission_id) {
            existing.external_submission_id = String(item.id);
            existing.verdict = "AC";
          }
        } else {
          collected.set(slug, {
            numeric_id: "",
            slug,
            title: item.title || slug,
            difficulty: "",
            tags: [],
            status: "solved",
            solved: true,
            submitted_at: iso,
            language: item.lang || "",
            external_submission_id: item.id ? String(item.id) : "",
            verdict: "AC",
          });
        }
      }
    } catch {
      // Optional recent timestamp enrichment; solved list remains valid
    }

    const isComplete =
      !partialReason &&
      (totalReported === null || collected.size >= totalReported);

    return {
      ok: true,
      username,
      completeness: isComplete ? "complete" : "partial",
      totalReported,
      partialReason,
      problems: Array.from(collected.values()),
    };
  } catch (err) {
    const code = err instanceof Error ? err.message : "UNKNOWN";
    return {
      ok: false,
      reason: code,
      message:
        code === "AUTH_REQUIRED"
          ? "Please sign in to LeetCode in this tab before importing."
          : code === "RATE_LIMITED"
            ? "LeetCode rate-limited the request. Please wait a minute and retry."
            : "Could not read LeetCode problem history from this tab.",
    };
  }
}

interface MonacoModel {
  getValue?: () => string;
  getLanguageId?: () => string;
  uri?: { toString?: () => string };
}

interface MonacoEditor {
  hasTextFocus?: () => boolean;
  hasWidgetFocus?: () => boolean;
  getModel?: () => MonacoModel | null;
}

interface MonacoGlobal {
  editor?: {
    getModels?: () => MonacoModel[];
    getEditors?: () => MonacoEditor[];
  };
}

function readActiveMonacoModel(): { code: string; language: string } | null {
  try {
    const w = window as unknown as { monaco?: MonacoGlobal };
    const editorApi = w.monaco?.editor;
    if (!editorApi) {
      return null;
    }

    // 1. Prefer the actively focused code editor instance if exposed.
    const editors = editorApi.getEditors?.();
    if (Array.isArray(editors) && editors.length > 0) {
      const focused =
        editors.find((ed) => ed?.hasTextFocus?.() || ed?.hasWidgetFocus?.()) ??
        editors.find((ed) => {
          const val = ed?.getModel?.()?.getValue?.() ?? "";
          return val.trim().length > 0;
        });
      const focusedModel = focused?.getModel?.();
      const focusedCode = typeof focusedModel?.getValue === "function" ? focusedModel.getValue() : "";
      if (focusedCode.trim()) {
        const language =
          typeof focusedModel?.getLanguageId === "function" ? focusedModel.getLanguageId() : "";
        return { code: focusedCode, language };
      }
    }

    // 2. Fallback: pick largest non-empty model (skipping obvious diff/readonly stubs).
    const models = editorApi.getModels?.();
    if (!Array.isArray(models) || models.length === 0) {
      return null;
    }
    const candidates = models.filter((m) => {
      const uri = (m?.uri?.toString?.() ?? "").toLowerCase();
      return !uri.includes("diff") && !uri.includes("testcase");
    });
    const pool = candidates.length > 0 ? candidates : models;
    const model = pool.reduce((best, cur) => {
      const bestLen = best?.getValue?.()?.length ?? 0;
      const curLen = cur?.getValue?.()?.length ?? 0;
      return curLen > bestLen ? cur : best;
    }, pool[0]);

    const code = typeof model?.getValue === "function" ? model.getValue() : "";
    const language = typeof model?.getLanguageId === "function" ? model.getLanguageId() : "";
    if (!code) return null;
    return { code, language };
  } catch {
    return null;
  }
}

async function checkLeetCodeSubmission(submissionId: string): Promise<Record<string, unknown>> {
  const cleanId = String(submissionId || "").trim();
  if (!/^\d+$/.test(cleanId)) {
    return { ok: false, reason: "INVALID_ID" };
  }
  try {
    const resp = await fetch(`/submissions/detail/${cleanId}/check/`, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (resp.status === 401 || resp.status === 403 || resp.status === 404) {
      return { ok: false, reason: `HTTP_${resp.status}` };
    }
    if (!resp.ok) {
      return { ok: false, reason: `HTTP_${resp.status}` };
    }
    const data = (await resp.json()) as {
      state?: string;
      status_msg?: string;
      total_correct?: number | null;
      total_testcases?: number | null;
      status_runtime?: string;
      status_memory?: string;
    };
    const state = String(data.state || "").toUpperCase();
    if (state !== "SUCCESS") {
      return { ok: true, state: state || "PENDING" };
    }

    const totalCorrect =
      typeof data.total_correct === "number" && Number.isFinite(data.total_correct)
        ? Math.trunc(data.total_correct)
        : null;
    const totalCases =
      typeof data.total_testcases === "number" && Number.isFinite(data.total_testcases)
        ? Math.trunc(data.total_testcases)
        : null;

    let rawStatus = String(data.status_msg || "").trim();
    // Strict all-testcases-passed gate: never mark Accepted if any testcase failed!
    if (
      /^accepted$/i.test(rawStatus) &&
      totalCases !== null &&
      totalCases > 0 &&
      (totalCorrect === null || totalCorrect < totalCases)
    ) {
      rawStatus = "Wrong Answer";
    }
    if (/output limit exceeded/i.test(rawStatus)) {
      rawStatus = "Wrong Answer";
    }

    let runtimeMs: number | null = null;
    const rtMatch = String(data.status_runtime || "").match(/(\d+)\s*ms/i);
    if (rtMatch) runtimeMs = Math.trunc(Number(rtMatch[1]));

    let memoryKb: number | null = null;
    const memMb = String(data.status_memory || "").match(/([\d.]+)\s*MB/i);
    const memKb = String(data.status_memory || "").match(/([\d.]+)\s*KB/i);
    if (memMb) memoryKb = Math.round(Number(memMb[1]) * 1024);
    else if (memKb) memoryKb = Math.round(Number(memKb[1]));

    return {
      ok: true,
      state: "SUCCESS",
      external_submission_id: cleanId,
      raw_verdict: rawStatus || (totalCases && totalCorrect === totalCases ? "Accepted" : "Wrong Answer"),
      passed_test_count: totalCorrect,
      total_test_count: totalCases,
      runtime_ms: runtimeMs,
      memory_kb: memoryKb,
    };
  } catch {
    return { ok: false, reason: "NETWORK_ERROR" };
  }
}

window.addEventListener("message", (event: MessageEvent) => {
  if (event.source !== window) return;
  const data = event.data as Partial<BridgeRequest> | null;
  if (
    !data ||
    data.source !== "foresight-sync-content" ||
    typeof data.requestId !== "string"
  ) {
    return;
  }

  if (data.type === "READ_MONACO_CODE") {
    const result = readActiveMonacoModel();
    window.postMessage(
      {
        source: "foresight-sync-bridge",
        type: "MONACO_CODE_RESULT",
        requestId: data.requestId,
        code: result?.code ?? "",
        language: result?.language ?? "",
      },
      window.location.origin
    );
    return;
  }

  if (data.type === "READ_LEETCODE_HISTORY") {
    const requestId = data.requestId;
    void fetchLeetCodeHistory(requestId).then((res) => {
      window.postMessage(
        {
          source: "foresight-sync-bridge",
          type: "LEETCODE_HISTORY_RESULT",
          requestId,
          result: res,
        },
        window.location.origin
      );
    });
    return;
  }

  if (data.type === "CHECK_SUBMISSION_STATUS") {
    const requestId = data.requestId;
    void checkLeetCodeSubmission(String(data.submissionId || "")).then((res) => {
      window.postMessage(
        {
          source: "foresight-sync-bridge",
          type: "SUBMISSION_STATUS_RESULT",
          requestId,
          result: res,
        },
        window.location.origin
      );
    });
  }
});
