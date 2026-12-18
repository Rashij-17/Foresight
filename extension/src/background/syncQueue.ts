import type {
  NormalizedCapturePayload,
  QueuedSubmission,
  SyncStatusSummary,
} from "../core/types";
import { getAuthState, refreshForesightToken } from "./authManager";

const BASE_BACKOFF_MS = 10_000;
const MAX_BACKOFF_MS = 15 * 60_000;
const FETCH_TIMEOUT_MS = 25_000;

export function computeBackoffMs(retries: number): number {
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, Math.max(0, retries - 1)));
}

export async function enqueueCapture(
  payload: NormalizedCapturePayload,
  nowMs = Date.now()
): Promise<number> {
  const data = await chrome.storage.local.get(["syncQueue"]);
  const queue: QueuedSubmission[] = Array.isArray(data.syncQueue) ? data.syncQueue : [];

  if (queue.some((item) => item.id === payload.client_submission_uuid)) {
    return queue.length;
  }

  queue.push({
    id: payload.client_submission_uuid,
    payload,
    retries: 0,
    nextTryAt: nowMs,
  });

  await chrome.storage.local.set({ syncQueue: queue });
  return queue.length;
}

async function sendCaptureToDjango(
  apiBaseUrl: string,
  accessToken: string,
  payload: NormalizedCapturePayload
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(`${apiBaseUrl}/api/submissions/sync-capture/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function processSyncQueue(nowMs = Date.now()): Promise<{
  synced: number;
  remaining: number;
}> {
  const state = await chrome.storage.local.get([
    "syncQueue",
    "isProcessing",
    "syncEnabled",
    "syncPaused",
  ]);

  if (state.isProcessing || state.syncEnabled === false || state.syncPaused === true) {
    const existing: QueuedSubmission[] = Array.isArray(state.syncQueue) ? state.syncQueue : [];
    return { synced: 0, remaining: existing.length };
  }

  const queue: QueuedSubmission[] = Array.isArray(state.syncQueue) ? state.syncQueue : [];
  if (queue.length === 0) {
    return { synced: 0, remaining: 0 };
  }

  const auth = await getAuthState();
  if (!auth.accessToken) {
    return { synced: 0, remaining: queue.length };
  }

  await chrome.storage.local.set({ isProcessing: true });

  let synced = 0;
  let remaining = [...queue];
  let lastSyncedAt: string | null = null;
  let lastSyncedProblem: string | null = null;
  let lastError: string | null = null;
  let currentToken: string | null = auth.accessToken;

  try {
    for (const item of queue) {
      if (item.nextTryAt > nowMs) {
        continue;
      }

      try {
        let resp = await sendCaptureToDjango(auth.apiBaseUrl, currentToken, item.payload);

        if (resp.status === 401) {
          const refreshed = await refreshForesightToken();
          if (refreshed) {
            currentToken = refreshed;
            resp = await sendCaptureToDjango(auth.apiBaseUrl, currentToken, item.payload);
          }
        }

        if (resp.ok) {
          remaining = remaining.filter((q) => q.id !== item.id);
          synced += 1;
          lastSyncedAt = new Date(nowMs).toISOString();
          lastSyncedProblem = `${item.payload.title} (${item.payload.verdict})`;
          lastError = null;
        } else if (resp.status >= 400 && resp.status < 500 && resp.status !== 401 && resp.status !== 429) {
          // Non-retryable client validation error: drop and record lastError cleanly
          const body = await resp.json().catch(() => ({}));
          lastError = body.detail || `Rejected (${resp.status})`;
          remaining = remaining.filter((q) => q.id !== item.id);
        } else {
          const nextRetries = item.retries + 1;
          lastError = `Server/Auth error (${resp.status}); scheduled retry.`;
          remaining = remaining.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  retries: nextRetries,
                  nextTryAt: nowMs + computeBackoffMs(nextRetries),
                  lastError: lastError ?? undefined,
                }
              : q
          );
          break;
        }
      } catch (err) {
        const nextRetries = item.retries + 1;
        lastError = err instanceof Error ? err.message : "Network offline; queued for retry.";
        remaining = remaining.map((q) =>
          q.id === item.id
            ? {
                ...q,
                retries: nextRetries,
                nextTryAt: nowMs + computeBackoffMs(nextRetries),
                lastError: lastError ?? undefined,
              }
            : q
        );
        break;
      }
    }
  } finally {
    const patch: Record<string, unknown> = {
      syncQueue: remaining,
      isProcessing: false,
    };
    if (lastSyncedAt) {
      patch.lastSyncedAt = lastSyncedAt;
      patch.lastSyncedProblem = lastSyncedProblem;
      patch.lastError = null;
    } else if (lastError) {
      patch.lastError = lastError;
    }
    await chrome.storage.local.set(patch);
  }

  return { synced, remaining: remaining.length };
}

export async function getSyncStatus(): Promise<SyncStatusSummary> {
  const [auth, data] = await Promise.all([
    getAuthState(),
    chrome.storage.local.get([
      "syncEnabled",
      "syncPaused",
      "syncQueue",
      "lastSyncedAt",
      "lastSyncedProblem",
      "lastError",
      "contestLockoutActive",
    ]),
  ]);

  const queue: QueuedSubmission[] = Array.isArray(data.syncQueue) ? data.syncQueue : [];
  return {
    syncEnabled: data.syncEnabled !== false,
    paused: Boolean(data.syncPaused),
    authenticated: Boolean(auth.accessToken),
    username: auth.username,
    apiBaseUrl: auth.apiBaseUrl,
    pendingCount: queue.length,
    lastSyncedAt: (data.lastSyncedAt as string) || null,
    lastSyncedProblem: (data.lastSyncedProblem as string) || null,
    lastError: (data.lastError as string) || null,
    contestLockoutActive: Boolean(data.contestLockoutActive),
  };
}
