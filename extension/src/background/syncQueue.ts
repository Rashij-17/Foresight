import type {
  NormalizedCapturePayload,
  QueuedSubmission,
  SyncStatusSummary,
} from "../core/types";
import { getAuthState, refreshForesightToken } from "./authManager";

const BASE_BACKOFF_MS = 10_000;
const MAX_BACKOFF_MS = 15 * 60_000;
const FETCH_TIMEOUT_MS = 25_000;
const PROCESSING_LEASE_MS = 60_000;
export const MAX_RETRIES = 8;

let queueWriteChain: Promise<unknown> = Promise.resolve();

function withQueueLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = queueWriteChain.then(fn, fn);
  queueWriteChain = next.catch(() => undefined);
  return next;
}

export function computeBackoffMs(retries: number, jitterFactor = Math.random()): number {
  const exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, Math.max(0, retries - 1)));
  // Apply bounded ±20% jitter to avoid thundering-herd retries on backend recovery.
  const multiplier = 0.8 + Math.max(0, Math.min(1, jitterFactor)) * 0.4;
  return Math.round(Math.min(MAX_BACKOFF_MS, exp * multiplier));
}

function parseRetryAfterMs(resp: Response): number | null {
  const raw = resp.headers?.get?.("Retry-After");
  if (!raw) return null;
  const seconds = Number(raw.trim());
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.min(5 * 60_000, Math.max(5_000, Math.round(seconds * 1000)));
}

function isDuplicateItem(
  existing: QueuedSubmission[],
  ownerKey: string,
  payload: NormalizedCapturePayload
): boolean {
  return existing.some((item) => {
    if (item.ownerKey !== ownerKey) return false;
    if (item.id === payload.client_submission_uuid) return true;
    // Deduplicate identical platform submission IDs when available (e.g. refresh/multiple observers).
    if (
      payload.external_submission_id &&
      item.payload.external_submission_id &&
      item.payload.platform === payload.platform &&
      item.payload.external_submission_id === payload.external_submission_id
    ) {
      return true;
    }
    return false;
  });
}

export async function enqueueCapture(
  payload: NormalizedCapturePayload,
  nowMs = Date.now()
): Promise<number> {
  return withQueueLock(async () => {
    const auth = await getAuthState();
    if (!auth.ownerKey) {
      return 0;
    }

    const data = await chrome.storage.local.get(["syncQueue", "deadLetterQueue"]);
    const queue: QueuedSubmission[] = Array.isArray(data.syncQueue) ? data.syncQueue : [];
    const failed: QueuedSubmission[] = Array.isArray(data.deadLetterQueue)
      ? data.deadLetterQueue
      : [];

    if (
      isDuplicateItem(queue, auth.ownerKey, payload) ||
      isDuplicateItem(failed, auth.ownerKey, payload)
    ) {
      return queue.filter((item) => item.ownerKey === auth.ownerKey).length;
    }

    queue.push({
      id: payload.client_submission_uuid,
      ownerKey: auth.ownerKey,
      payload,
      retries: 0,
      nextTryAt: nowMs,
    });

    await chrome.storage.local.set({ syncQueue: queue });
    return queue.filter((item) => item.ownerKey === auth.ownerKey).length;
  });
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
  failed: number;
}> {
  const state = await chrome.storage.local.get([
    "syncQueue",
    "deadLetterQueue",
    "isProcessing",
    "processingStartedAt",
    "syncEnabled",
    "syncPaused",
  ]);

  const auth = await getAuthState();
  const allQueue: QueuedSubmission[] = Array.isArray(state.syncQueue) ? state.syncQueue : [];
  const allFailed: QueuedSubmission[] = Array.isArray(state.deadLetterQueue)
    ? state.deadLetterQueue
    : [];
  const ownedQueue = auth.ownerKey
    ? allQueue.filter((item) => item.ownerKey === auth.ownerKey)
    : [];
  const ownedFailed = auth.ownerKey
    ? allFailed.filter((item) => item.ownerKey === auth.ownerKey)
    : [];

  const startedAt = typeof state.processingStartedAt === "number" ? state.processingStartedAt : 0;
  const leaseActive = Boolean(state.isProcessing) && nowMs - startedAt < PROCESSING_LEASE_MS;

  if (leaseActive || state.syncEnabled === false || state.syncPaused === true) {
    return { synced: 0, remaining: ownedQueue.length, failed: ownedFailed.length };
  }

  if (!auth.accessToken || !auth.ownerKey || ownedQueue.length === 0) {
    return { synced: 0, remaining: ownedQueue.length, failed: ownedFailed.length };
  }

  const activeOwnerKey = auth.ownerKey;
  await chrome.storage.local.set({ isProcessing: true, processingStartedAt: nowMs });

  let synced = 0;
  const removedIds = new Set<string>();
  const updatedById = new Map<string, Partial<QueuedSubmission>>();
  const movedToDeadLetter: QueuedSubmission[] = [];
  let lastSyncedAt: string | null = null;
  let lastSyncedProblem: string | null = null;
  let lastError: string | null = null;
  let currentToken: string | null = auth.accessToken;
  let sessionEnded = false;

  try {
    for (const item of ownedQueue) {
      if (item.nextTryAt > nowMs) {
        continue;
      }

      // Guard against account switch or logout occurring mid-flush (H-11).
      const liveAuth = await getAuthState();
      if (!liveAuth.accessToken || liveAuth.ownerKey !== activeOwnerKey) {
        sessionEnded = true;
        break;
      }

      try {
        let resp = await sendCaptureToDjango(auth.apiBaseUrl, currentToken, item.payload);

        if (resp.status === 401) {
          const refreshed = await refreshForesightToken();
          const postRefreshAuth = await getAuthState();
          if (!refreshed || postRefreshAuth.ownerKey !== activeOwnerKey) {
            sessionEnded = true;
            break;
          }
          currentToken = refreshed;
          resp = await sendCaptureToDjango(auth.apiBaseUrl, currentToken, item.payload);
        }

        if (resp.ok) {
          removedIds.add(item.id);
          synced += 1;
          lastSyncedAt = new Date(nowMs).toISOString();
          lastSyncedProblem = `${item.payload.title} (${item.payload.verdict})`;
          lastError = null;
        } else if (
          resp.status >= 400 &&
          resp.status < 500 &&
          resp.status !== 401 &&
          resp.status !== 408 &&
          resp.status !== 429
        ) {
          // Permanent validation/rejection error -> move to dead-letter list (never silently lose).
          const body = (await resp.json().catch(() => ({}))) as { detail?: string };
          lastError = body.detail || `Rejected permanently (HTTP ${resp.status})`;
          removedIds.add(item.id);
          movedToDeadLetter.push({
            ...item,
            ownerKey: activeOwnerKey,
            lastError,
            failedAt: new Date(nowMs).toISOString(),
            permanentFailure: true,
          });
        } else if (resp.status === 401) {
          // Second 401 after refresh means session is no longer valid; pause flush cleanly.
          sessionEnded = true;
          break;
        } else {
          const nextRetries = item.retries + 1;
          const retryAfter = resp.status === 429 ? parseRetryAfterMs(resp) : null;
          lastError =
            resp.status === 429
              ? "Rate limited (429); retry scheduled."
              : `Server temporarily unavailable (HTTP ${resp.status}).`;

          if (nextRetries >= MAX_RETRIES) {
            removedIds.add(item.id);
            movedToDeadLetter.push({
              ...item,
              ownerKey: activeOwnerKey,
              retries: nextRetries,
              lastError: `${lastError} Max retries reached.`,
              failedAt: new Date(nowMs).toISOString(),
              permanentFailure: false,
            });
          } else {
            updatedById.set(item.id, {
              retries: nextRetries,
              nextTryAt: nowMs + (retryAfter ?? computeBackoffMs(nextRetries)),
              lastError,
            });
          }
          // Continue to remaining ready items (avoids head-of-line blocking on single bad item)
          // unless rate-limited globally (429).
          if (resp.status === 429) break;
        }
      } catch (err) {
        const nextRetries = item.retries + 1;
        lastError = err instanceof Error ? err.message : "Network offline; queued for retry.";
        if (nextRetries >= MAX_RETRIES) {
          removedIds.add(item.id);
          movedToDeadLetter.push({
            ...item,
            ownerKey: activeOwnerKey,
            retries: nextRetries,
            lastError: `${lastError} Max retries reached.`,
            failedAt: new Date(nowMs).toISOString(),
            permanentFailure: false,
          });
        } else {
          updatedById.set(item.id, {
            retries: nextRetries,
            nextTryAt: nowMs + computeBackoffMs(nextRetries),
            lastError,
          });
        }
        // Network error likely affects all items in this flush; wait for alarm retry.
        break;
      }
    }
  } finally {
    await withQueueLock(async () => {
      const latest = await chrome.storage.local.get(["syncQueue", "deadLetterQueue"]);
      const latestQueue: QueuedSubmission[] = Array.isArray(latest.syncQueue)
        ? latest.syncQueue
        : [];
      const latestDead: QueuedSubmission[] = Array.isArray(latest.deadLetterQueue)
        ? latest.deadLetterQueue
        : [];

      const mergedQueue = latestQueue
        .filter((q) => !(q.ownerKey === activeOwnerKey && removedIds.has(q.id)))
        .map((q) => {
          if (q.ownerKey === activeOwnerKey && updatedById.has(q.id)) {
            return { ...q, ...updatedById.get(q.id) };
          }
          return q;
        });

      const mergedDead = [...latestDead];
      for (const item of movedToDeadLetter) {
        if (!mergedDead.some((d) => d.ownerKey === item.ownerKey && d.id === item.id)) {
          mergedDead.push(item);
        }
      }

      const patch: Record<string, unknown> = {
        syncQueue: mergedQueue,
        deadLetterQueue: mergedDead,
        isProcessing: false,
        processingStartedAt: 0,
      };
      if (!sessionEnded) {
        if (lastSyncedAt) {
          patch.lastSyncedAt = lastSyncedAt;
          patch.lastSyncedProblem = lastSyncedProblem;
          if (movedToDeadLetter.length === 0) {
            patch.lastError = null;
          }
        } else if (lastError) {
          patch.lastError = lastError;
        }
      }
      await chrome.storage.local.set(patch);
    });
  }

  const finalAuth = await getAuthState();
  const finalData = await chrome.storage.local.get(["syncQueue", "deadLetterQueue"]);
  const finalQueue: QueuedSubmission[] = Array.isArray(finalData.syncQueue)
    ? finalData.syncQueue
    : [];
  const finalDead: QueuedSubmission[] = Array.isArray(finalData.deadLetterQueue)
    ? finalData.deadLetterQueue
    : [];
  const remaining = finalAuth.ownerKey
    ? finalQueue.filter((item) => item.ownerKey === finalAuth.ownerKey).length
    : 0;
  const failed = finalAuth.ownerKey
    ? finalDead.filter((item) => item.ownerKey === finalAuth.ownerKey).length
    : 0;

  return { synced, remaining, failed };
}

export async function requeueAllForCurrentUser(): Promise<number> {
  return withQueueLock(async () => {
    const auth = await getAuthState();
    if (!auth.ownerKey) return 0;

    const data = await chrome.storage.local.get(["syncQueue", "deadLetterQueue"]);
    const queue: QueuedSubmission[] = Array.isArray(data.syncQueue) ? data.syncQueue : [];
    const dead: QueuedSubmission[] = Array.isArray(data.deadLetterQueue)
      ? data.deadLetterQueue
      : [];

    const resetPending = queue.map((item) =>
      item.ownerKey === auth.ownerKey ? { ...item, nextTryAt: 0 } : item
    );
    const keepDead: QueuedSubmission[] = [];
    let moved = 0;

    for (const item of dead) {
      if (item.ownerKey === auth.ownerKey) {
        if (!resetPending.some((q) => q.ownerKey === auth.ownerKey && q.id === item.id)) {
          resetPending.push({
            ...item,
            retries: 0,
            nextTryAt: 0,
            failedAt: undefined,
            permanentFailure: undefined,
          });
          moved += 1;
        }
      } else {
        keepDead.push(item);
      }
    }

    await chrome.storage.local.set({
      syncQueue: resetPending,
      deadLetterQueue: keepDead,
      lastError: null,
    });
    return resetPending.filter((q) => q.ownerKey === auth.ownerKey).length + moved * 0;
  });
}

export async function getSyncStatus(): Promise<SyncStatusSummary> {
  const [auth, data] = await Promise.all([
    getAuthState(),
    chrome.storage.local.get([
      "syncEnabled",
      "syncPaused",
      "syncQueue",
      "deadLetterQueue",
      "lastSyncedAt",
      "lastSyncedProblem",
      "lastError",
      "contestLockoutActive",
      "lcHistoryImportState",
    ]),
  ]);

  const queue: QueuedSubmission[] = Array.isArray(data.syncQueue) ? data.syncQueue : [];
  const dead: QueuedSubmission[] = Array.isArray(data.deadLetterQueue) ? data.deadLetterQueue : [];
  const pendingCount = auth.ownerKey
    ? queue.filter((item) => item.ownerKey === auth.ownerKey).length
    : 0;
  const failedCount = auth.ownerKey
    ? dead.filter((item) => item.ownerKey === auth.ownerKey).length
    : 0;

  return {
    syncEnabled: data.syncEnabled !== false,
    paused: Boolean(data.syncPaused),
    authenticated: Boolean(auth.accessToken),
    username: auth.username,
    apiBaseUrl: auth.apiBaseUrl,
    pendingCount,
    failedCount,
    lastSyncedAt: (data.lastSyncedAt as string) || null,
    lastSyncedProblem: (data.lastSyncedProblem as string) || null,
    lastError: (data.lastError as string) || null,
    contestLockoutActive: Boolean(data.contestLockoutActive),
    historyImport: data.lcHistoryImportState as SyncStatusSummary["historyImport"],
  };
}
