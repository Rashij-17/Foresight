import type { SyncStatusSummary } from "../core/types";
import { loginToForesight, logoutFromForesight } from "./authManager";
import {
  enqueueCapture,
  getSyncStatus,
  processSyncQueue,
  requeueAllForCurrentUser,
} from "./syncQueue";

const SYNC_ALARM_NAME = "foresightSyncRetry";
const CLEAR_BADGE_ALARM = "foresightClearBadge";
const PRIVILEGED_TYPES = new Set(["LOGIN", "LOGOUT", "TOGGLE_PAUSE", "RETRY_NOW"]);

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
