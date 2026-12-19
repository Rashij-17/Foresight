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

let queueWriteChain: Promise<unknown> = Promise.resolve();

function withQueueLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = queueWriteChain.then(fn, fn);
  queueWriteChain = next.catch(() => undefined);
  return next;
}

export function computeBackoffMs(retries: number): number {
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, Math.max(0, retries - 1)));
}

export async function enqueueCapture(
  payload: NormalizedCapturePayload,
  nowMs = Date.now()
): Promise<number> {
  return withQueueLock(async () => {
    const auth = await getAuthState();
    if (!auth.ownerKey) {
      // Refuse to enqueue unowned submissions while signed out (prevents cross-account leak).
      const data = await chrome.storage.local.get(["syncQueue"]);
      const queue: QueuedSubmission[] = Array.isArray(data.syncQueue) ? data.syncQueue : [];
      return queue.length;
    }

    const data = await chrome.storage.local.get(["syncQueue"]);
    const queue: QueuedSubmission[] = Array.isArray(data.syncQueue) ? data.syncQueue : [];

    if (
      queue.some(
        (item) => item.id === payload.client_submission_uuid && item.ownerKey === auth.ownerKey
      )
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
}> {
  const state = await chrome.storage.local.get([
    "syncQueue",
    "isProcessing",
    "processingStartedAt",
    "syncEnabled",
    "syncPaused",
  ]);

  const auth = await getAuthState();
  const allQueue: QueuedSubmission[] = Array.isArray(state.syncQueue) ? state.syncQueue : [];
  const ownedQueue = auth.ownerKey
    ? allQueue.filter((item) => item.ownerKey === auth.ownerKey)
    : [];

  const startedAt = typeof state.processingStartedAt === "number" ? state.processingStartedAt : 0;
  const leaseActive = Boolean(state.isProcessing) && nowMs - startedAt < PROCESSING_LEASE_MS;

  if (leaseActive || state.syncEnabled === false || state.syncPaused === true) {
    return { synced: 0, remaining: ownedQueue.length };
  }

  if (!auth.accessToken || !auth.ownerKey || ownedQueue.length === 0) {
    return { synced: 0, remaining: ownedQueue.length };
  }

  const activeOwnerKey = auth.ownerKey;
  await chrome.storage.local.set({ isProcessing: true, processingStartedAt: nowMs });

  let synced = 0;
  const removedIds = new Set<string>();
  const updatedById = new Map<string, Partial<QueuedSubmission>>();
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
          resp.status !== 429
        ) {
          const body = (await resp.json().catch(() => ({}))) as { detail?: string };
          lastError = body.detail || `Rejected (${resp.status})`;
          removedIds.add(item.id);
        } else {
          const nextRetries = item.retries + 1;
          lastError = `Server/Auth error (${resp.status}); scheduled retry.`;
          updatedById.set(item.id, {
            retries: nextRetries,
            nextTryAt: nowMs + computeBackoffMs(nextRetries),
            lastError,
          });
          break;
        }
      } catch (err) {
        const nextRetries = item.retries + 1;
        lastError = err instanceof Error ? err.message : "Network offline; queued for retry.";
        updatedById.set(item.id, {
          retries: nextRetries,
          nextTryAt: nowMs + computeBackoffMs(nextRetries),
          lastError,
        });
        break;
      }
    }
  } finally {
    // Merge against latest stored queue under lock so concurrent enqueues are never lost.
    await withQueueLock(async () => {
      const latest = await chrome.storage.local.get(["syncQueue"]);
      const latestQueue: QueuedSubmission[] = Array.isArray(latest.syncQueue)
        ? latest.syncQueue
        : [];
      const mergedQueue = latestQueue
        .filter((q) => !(q.ownerKey === activeOwnerKey && removedIds.has(q.id)))
        .map((q) => {
          if (q.ownerKey === activeOwnerKey && updatedById.has(q.id)) {
            return { ...q, ...updatedById.get(q.id) };
          }
          return q;
        });

      const patch: Record<string, unknown> = {
        syncQueue: mergedQueue,
        isProcessing: false,
        processingStartedAt: 0,
      };
      if (!sessionEnded) {
        if (lastSyncedAt) {
          patch.lastSyncedAt = lastSyncedAt;
          patch.lastSyncedProblem = lastSyncedProblem;
          patch.lastError = null;
        } else if (lastError) {
          patch.lastError = lastError;
        }
      }
      await chrome.storage.local.set(patch);
    });
  }

  const finalAuth = await getAuthState();
  const finalData = await chrome.storage.local.get(["syncQueue"]);
  const finalQueue: QueuedSubmission[] = Array.isArray(finalData.syncQueue)
    ? finalData.syncQueue
    : [];
  const remaining = finalAuth.ownerKey
    ? finalQueue.filter((item) => item.ownerKey === finalAuth.ownerKey).length
    : 0;

  return { synced, remaining };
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
  const pendingCount = auth.ownerKey
    ? queue.filter((item) => item.ownerKey === auth.ownerKey).length
    : 0;

  return {
    syncEnabled: data.syncEnabled !== false,
    paused: Boolean(data.syncPaused),
    authenticated: Boolean(auth.accessToken),
    username: auth.username,
    apiBaseUrl: auth.apiBaseUrl,
    pendingCount,
    lastSyncedAt: (data.lastSyncedAt as string) || null,
    lastSyncedProblem: (data.lastSyncedProblem as string) || null,
    lastError: (data.lastError as string) || null,
    contestLockoutActive: Boolean(data.contestLockoutActive),
  };
}
