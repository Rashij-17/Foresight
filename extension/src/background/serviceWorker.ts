import type { SyncStatusSummary } from "../core/types";
import { loginToForesight, logoutFromForesight } from "./authManager";
import { enqueueCapture, getSyncStatus, processSyncQueue } from "./syncQueue";

const SYNC_ALARM_NAME = "foresightSyncRetry";

function updateBadge(status: SyncStatusSummary, justSyncedCount = 0): void {
  if (!chrome.action?.setBadgeText) return;
  if (status.paused) {
    void chrome.action.setBadgeText({ text: "II" });
    void chrome.action.setBadgeBackgroundColor?.({ color: "#EBBE7D" });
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
    setTimeout(() => {
      void chrome.action.setBadgeText({ text: "" });
    }, 4000);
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
  chrome.alarms.create(SYNC_ALARM_NAME, { periodInMinutes: 1 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SYNC_ALARM_NAME) {
    void processSyncQueue();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  void (async () => {
    try {
      switch (message?.type) {
        case "GET_SYNC_STATUS": {
          sendResponse(await getSyncStatus());
          return;
        }
        case "LOGIN": {
          await loginToForesight({
            apiBaseUrl: message.apiBaseUrl,
            identifier: message.identifier,
            password: message.password,
          });
          await processSyncQueue();
          sendResponse({ ok: true, status: await getSyncStatus() });
          return;
        }
        case "LOGOUT": {
          await logoutFromForesight();
          sendResponse({ ok: true, status: await getSyncStatus() });
          return;
        }
        case "TOGGLE_PAUSE": {
          await chrome.storage.local.set({ syncPaused: Boolean(message.paused) });
          if (!message.paused) {
            await processSyncQueue();
          }
          sendResponse({ ok: true, status: await getSyncStatus() });
          return;
        }
        case "SET_CONTEST_LOCKOUT": {
          await chrome.storage.local.set({ contestLockoutActive: Boolean(message.active) });
          sendResponse({ ok: true });
          return;
        }
        case "ENQUEUE_CAPTURE": {
          await enqueueCapture(message.payload);
          const result = await processSyncQueue();
          const nextStatus = await getSyncStatus();
          updateBadge(nextStatus, result.synced);
          sendResponse({ ok: true, ...result, status: nextStatus });
          return;
        }
        case "RETRY_NOW": {
          const queueData = await chrome.storage.local.get(["syncQueue"]);
          const q = Array.isArray(queueData.syncQueue) ? queueData.syncQueue : [];
          await chrome.storage.local.set({
            syncQueue: q.map((item) => ({ ...item, nextTryAt: 0 })),
          });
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

  return true; // keep async message channel open
});
