import type { HistoryImportProgress, SyncStatusSummary } from "../core/types";
import { getAuthState, loginToForesight, logoutFromForesight, refreshForesightToken } from "./authManager";
import {
  enqueueCapture,
  getSyncStatus,
  processSyncQueue,
  requeueAllForCurrentUser,
} from "./syncQueue";

const SYNC_ALARM_NAME = "foresightSyncRetry";
const CLEAR_BADGE_ALARM = "foresightClearBadge";
const PRIVILEGED_TYPES = new Set([
  "LOGIN",
  "LOGOUT",
  "TOGGLE_PAUSE",
  "RETRY_NOW",
  "IMPORT_LEETCODE_HISTORY",
  "RETRY_LEETCODE_HISTORY_IMPORT",
]);
const LC_HISTORY_CHUNK_SIZE = 500;
const LC_PENDING_HISTORY_KEY = "lcPendingHistoryImport";
const LC_HISTORY_STATE_KEY = "lcHistoryImportState";

interface PendingHistoryImport {
  ownerKey: string;
  username: string;
  completeness: "complete" | "partial";
  sourceNote: string;
  problems: Array<Record<string, unknown>>;
}

async function saveHistoryState(patch: Partial<HistoryImportProgress>): Promise<HistoryImportProgress> {
  const existing = await chrome.storage.local.get([LC_HISTORY_STATE_KEY]);
  const prev: HistoryImportProgress = (existing[LC_HISTORY_STATE_KEY] as HistoryImportProgress) ?? {
    status: "idle",
    message: "",
    fetchedCount: 0,
    totalCount: null,
    pendingRetryCount: 0,
    lastImportedAt: null,
  };
  const next: HistoryImportProgress = { ...prev, ...patch };
  await chrome.storage.local.set({ [LC_HISTORY_STATE_KEY]: next });
  return next;
}

async function uploadHistoryInChunks(pending: PendingHistoryImport): Promise<HistoryImportProgress> {
  const auth = await getAuthState();
  if (!auth.accessToken || !auth.ownerKey || auth.ownerKey !== pending.ownerKey) {
    return saveHistoryState({
      status: "error",
      message: "Sign in to the same Foresight account to resume import.",
      pendingRetryCount: pending.problems.length,
    });
  }

  let token: string | null = auth.accessToken;
  const remaining = [...pending.problems];
  let uploadedTotal = 0;
  let topicsTotal = 0;
  let finalCompleteness: "complete" | "partial" = pending.completeness;

  while (remaining.length > 0) {
    const chunk = remaining.slice(0, LC_HISTORY_CHUNK_SIZE);
    const isLast = remaining.length <= LC_HISTORY_CHUNK_SIZE;
    await saveHistoryState({
      status: "running",
      message: `Uploading ${uploadedTotal + chunk.length} / ${uploadedTotal + remaining.length} to Foresight...`,
      fetchedCount: uploadedTotal + chunk.length,
      totalCount: uploadedTotal + remaining.length,
    });

    const postChunk = async (bearer: string) =>
      fetch(`${auth.apiBaseUrl}/api/platforms/leetcode/import-history/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${bearer}`,
        },
        body: JSON.stringify({
          handle: pending.username,
          import_source: "extension_history",
          completeness: pending.completeness,
          source_note: pending.sourceNote,
          recompute_map: isLast,
          problems: chunk,
        }),
      });

    let resp: Response;
    try {
      resp = await postChunk(token);
      if (resp.status === 401) {
        const refreshed = await refreshForesightToken();
        if (!refreshed) {
          await chrome.storage.local.set({
            [LC_PENDING_HISTORY_KEY]: { ...pending, problems: remaining },
          });
          return saveHistoryState({
            status: "error",
            message: "Foresight session expired. Sign in and click Retry Import.",
            pendingRetryCount: remaining.length,
          });
        }
        token = refreshed;
        resp = await postChunk(token);
      }
    } catch {
      await chrome.storage.local.set({
        [LC_PENDING_HISTORY_KEY]: { ...pending, problems: remaining },
      });
      return saveHistoryState({
        status: "error",
        message: `Network interrupted. ${remaining.length} problems saved to retry.`,
        pendingRetryCount: remaining.length,
      });
    }

    if (!resp.ok) {
      const body = (await resp.json().catch(() => ({}))) as { detail?: string };
      await chrome.storage.local.set({
        [LC_PENDING_HISTORY_KEY]: { ...pending, problems: remaining },
      });
      return saveHistoryState({
        status: "error",
        message: body.detail || `Import failed (HTTP ${resp.status}). Retry saved.`,
        pendingRetryCount: remaining.length,
      });
    }

    const body = (await resp.json().catch(() => ({}))) as {
      summary?: {
        total_stored_solved_count?: number;
        total_topics_covered_count?: number;
        imported_solved_count?: number;
        topics_covered_count?: number;
        history_completeness?: "complete" | "partial";
      };
    };
    remaining.splice(0, chunk.length);
    uploadedTotal += chunk.length;
    if (body.summary) {
      topicsTotal = body.summary.total_topics_covered_count ?? body.summary.topics_covered_count ?? topicsTotal;
      if (body.summary.history_completeness === "partial") {
        finalCompleteness = "partial";
      }
    }
  }

  await chrome.storage.local.remove?.([LC_PENDING_HISTORY_KEY]);
  const msg =
    finalCompleteness === "complete"
      ? `Imported ${uploadedTotal} problems across ${topicsTotal} topics.`
      : `Imported ${uploadedTotal} problems across ${topicsTotal} topics (partial history).`;

  return saveHistoryState({
    status: finalCompleteness === "complete" ? "done" : "partial",
    message: msg,
    fetchedCount: uploadedTotal,
    totalCount: uploadedTotal,
    pendingRetryCount: 0,
    lastImportedAt: new Date().toISOString(),
  });
}

async function runLeetCodeHistoryImport(): Promise<HistoryImportProgress> {
  const auth = await getAuthState();
  if (!auth.accessToken || !auth.ownerKey) {
    return saveHistoryState({
      status: "error",
      message: "Sign in to Foresight before importing LeetCode history.",
    });
  }

  if (!chrome.tabs?.query || !chrome.tabs?.sendMessage) {
    return saveHistoryState({
      status: "error",
      message: "Chrome tabs messaging API unavailable in this environment.",
    });
  }

  const tabs = await chrome.tabs.query({
    url: ["https://leetcode.com/*", "https://www.leetcode.com/*"],
  });
  const targetTab = tabs.find((t) => t.active && t.id != null) ?? tabs.find((t) => t.id != null);
  if (!targetTab || targetTab.id == null) {
    return saveHistoryState({
      status: "error",
      message: "Open leetcode.com (signed in) in a tab, then click Import History.",
    });
  }

  await saveHistoryState({
    status: "running",
    message: "Reading solved problems from your LeetCode tab...",
    fetchedCount: 0,
    totalCount: null,
  });

  let bridgeResp: {
    ok?: boolean;
    message?: string;
    username?: string;
    completeness?: "complete" | "partial";
    partialReason?: string;
    problems?: Array<Record<string, unknown>>;
  };

  try {
    bridgeResp = await chrome.tabs.sendMessage(targetTab.id, {
      type: "START_LEETCODE_HISTORY_IMPORT",
    });
  } catch {
    return saveHistoryState({
      status: "error",
      message: "Refresh your open leetcode.com tab so Foresight Sync can connect, then retry.",
    });
  }

  if (!bridgeResp?.ok || !Array.isArray(bridgeResp.problems)) {
    return saveHistoryState({
      status: "error",
      message: bridgeResp?.message || "Could not read history from the LeetCode tab.",
    });
  }

  if (bridgeResp.problems.length === 0) {
    return saveHistoryState({
      status: "partial",
      message: "No solved LeetCode problems were found for this account.",
      fetchedCount: 0,
      totalCount: 0,
      pendingRetryCount: 0,
      lastImportedAt: new Date().toISOString(),
    });
  }

  return uploadHistoryInChunks({
    ownerKey: auth.ownerKey,
    username: bridgeResp.username || "",
    completeness: bridgeResp.completeness === "complete" ? "complete" : "partial",
    sourceNote:
      bridgeResp.partialReason ||
      (bridgeResp.completeness === "complete"
        ? "Imported solved problem list & metadata via Foresight Sync extension."
        : "Partial LeetCode history imported via Foresight Sync extension."),
    problems: bridgeResp.problems,
  });
}

function ensureSyncAlarm(): void {
  if (!chrome.alarms?.create) return;
  chrome.alarms.get?.(SYNC_ALARM_NAME, (existing) => {
    if (!existing) {
      chrome.alarms.create(SYNC_ALARM_NAME, { periodInMinutes: 1 });
    }
  });
}

function updateBadge(status: SyncStatusSummary, justSyncedCount = 0): void {
  if (!chrome.action?.setBadgeText) return;
  if (status.paused) {
    void chrome.action.setBadgeText({ text: "II" });
    void chrome.action.setBadgeBackgroundColor?.({ color: "#EBBE7D" });
    return;
  }
  if (status.failedCount > 0) {
    void chrome.action.setBadgeText({ text: "!" });
    void chrome.action.setBadgeBackgroundColor?.({ color: "#FF9076" });
    return;
  }
  if (status.pendingCount > 0) {
    void chrome.action.setBadgeText({ text: String(status.pendingCount) });
    void chrome.action.setBadgeBackgroundColor?.({ color: "#FF7753" });
    return;
  }
  if (justSyncedCount > 0) {
    void chrome.action.setBadgeText({ text: "OK" });
    void chrome.action.setBadgeBackgroundColor?.({ color: "#AFC999" });
    chrome.alarms?.create?.(CLEAR_BADGE_ALARM, { delayInMinutes: 0.25 });
    return;
  }
  void chrome.action.setBadgeText({ text: "" });
}

chrome.runtime.onInstalled.addListener(() => {
  void chrome.storage.local.get(["syncEnabled"], (res) => {
    if (res.syncEnabled === undefined) {
      void chrome.storage.local.set({ syncEnabled: true, syncPaused: false });
    }
  });
  ensureSyncAlarm();
});

chrome.runtime.onStartup?.addListener(() => {
  ensureSyncAlarm();
  void (async () => {
    const res = await processSyncQueue();
    updateBadge(await getSyncStatus(), res.synced);
  })();
});

// Ensure retry alarm exists even after MV3 worker restarts.
ensureSyncAlarm();

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SYNC_ALARM_NAME) {
    void (async () => {
      const res = await processSyncQueue();
      updateBadge(await getSyncStatus(), res.synced);
    })();
  } else if (alarm.name === CLEAR_BADGE_ALARM) {
    void (async () => {
      updateBadge(await getSyncStatus(), 0);
    })();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Reject messages from external extensions or unexpected senders (Step 9).
  if (sender?.id && chrome.runtime?.id && sender.id !== chrome.runtime.id) {
    sendResponse({ ok: false, error: "Unauthorized sender." });
    return false;
  }

  const msgType = typeof message?.type === "string" ? message.type : "";
  // Privileged auth/control commands are allowed ONLY from extension UI (popup), never content scripts.
  if (PRIVILEGED_TYPES.has(msgType) && sender?.tab) {
    sendResponse({ ok: false, error: "Action restricted to extension popup." });
    return false;
  }

  void (async () => {
    try {
      switch (msgType) {
        case "GET_SYNC_STATUS": {
          sendResponse(await getSyncStatus());
          return;
        }
        case "LOGIN": {
          if (
            typeof message.apiBaseUrl !== "string" ||
            typeof message.identifier !== "string" ||
            typeof message.password !== "string"
          ) {
            sendResponse({ ok: false, error: "Invalid login payload." });
            return;
          }
          await loginToForesight({
            apiBaseUrl: message.apiBaseUrl,
            identifier: message.identifier,
            password: message.password,
          });
          const loginResult = await processSyncQueue();
          const loginStatus = await getSyncStatus();
          updateBadge(loginStatus, loginResult.synced);
          sendResponse({ ok: true, status: loginStatus });
          return;
        }
        case "LOGOUT": {
          await logoutFromForesight();
          const logoutStatus = await getSyncStatus();
          updateBadge(logoutStatus);
          sendResponse({ ok: true, status: logoutStatus });
          return;
        }
        case "TOGGLE_PAUSE": {
          await chrome.storage.local.set({ syncPaused: Boolean(message.paused) });
          let synced = 0;
          if (!message.paused) {
            synced = (await processSyncQueue()).synced;
          }
          const pauseStatus = await getSyncStatus();
          updateBadge(pauseStatus, synced);
          sendResponse({ ok: true, status: pauseStatus });
          return;
        }
        case "SET_CONTEST_LOCKOUT": {
          await chrome.storage.local.set({ contestLockoutActive: Boolean(message.active) });
          sendResponse({ ok: true });
          return;
        }
        case "ENQUEUE_CAPTURE": {
          if (!message.payload || typeof message.payload.client_submission_uuid !== "string") {
            sendResponse({ ok: false, error: "Invalid submission payload." });
            return;
          }
          await enqueueCapture(message.payload);
          const result = await processSyncQueue();
          const nextStatus = await getSyncStatus();
          updateBadge(nextStatus, result.synced);
          sendResponse({ ok: true, ...result, status: nextStatus });
          return;
        }
        case "RETRY_NOW": {
          await requeueAllForCurrentUser();
          const result = await processSyncQueue();
          const nextStatus = await getSyncStatus();
          updateBadge(nextStatus, result.synced);
          sendResponse({ ok: true, ...result, status: nextStatus });
          return;
        }
        case "LEETCODE_HISTORY_PROGRESS_UPDATE": {
          await saveHistoryState({
            status: "running",
            fetchedCount: Number(message.fetched ?? 0),
            totalCount: typeof message.total === "number" ? message.total : null,
            message: String(message.message ?? "Importing..."),
          });
          sendResponse({ ok: true });
          return;
        }
        case "IMPORT_LEETCODE_HISTORY": {
          const historyResult = await runLeetCodeHistoryImport();
          const nextStatus = await getSyncStatus();
          sendResponse({
            ok: historyResult.status === "done" || historyResult.status === "partial",
            historyImport: historyResult,
            status: nextStatus,
          });
          return;
        }
        case "RETRY_LEETCODE_HISTORY_IMPORT": {
          const stored = await chrome.storage.local.get([LC_PENDING_HISTORY_KEY]);
          const pending = stored[LC_PENDING_HISTORY_KEY] as PendingHistoryImport | undefined;
          const historyResult = pending
            ? await uploadHistoryInChunks(pending)
            : await runLeetCodeHistoryImport();
          const nextStatus = await getSyncStatus();
          sendResponse({
            ok: historyResult.status === "done" || historyResult.status === "partial",
            historyImport: historyResult,
            status: nextStatus,
          });
          return;
        }
        default:
          sendResponse({ ok: false, error: "Unknown message type" });
      }
    } catch (err) {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : "Extension service worker error",
      });
    }
  })();

  return true;
});
