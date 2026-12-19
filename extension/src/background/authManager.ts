export interface StoredAuthState {
  apiBaseUrl: string;
  accessToken: string | null;
  refreshToken: string | null;
  username: string | null;
  userId: number | null;
  ownerKey: string | null;
}

const DEFAULT_API_BASE = (
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) ||
  (typeof import.meta !== "undefined" && import.meta.env?.MODE === "production"
    ? ""
    : "http://127.0.0.1:8000")
).replace(/\/+$/, "");
const AUTH_TIMEOUT_MS = 15_000;

let inFlightRefresh: Promise<string | null> | null = null;
let authEpoch = 0;

export function normalizeApiBase(apiBaseUrl: string): string {
  return (apiBaseUrl || DEFAULT_API_BASE).trim().replace(/\/+$/, "");
}

export function buildOwnerKey(
  apiBaseUrl: string,
  userId: number | null,
  username: string | null
): string | null {
  const base = normalizeApiBase(apiBaseUrl).toLowerCase();
  if (userId !== null && Number.isFinite(userId)) {
    return `${base}::id:${userId}`;
  }
  if (username && username.trim()) {
    return `${base}::user:${username.trim().toLowerCase()}`;
  }
  return null;
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function getAuthState(): Promise<StoredAuthState> {
  const data = await chrome.storage.local.get([
    "apiBaseUrl",
    "accessToken",
    "refreshToken",
    "username",
    "userId",
    "ownerKey",
  ]);
  const rawStoredBase = ((data.apiBaseUrl as string) || "").trim();
  const isProdMode =
    typeof import.meta !== "undefined" && import.meta.env?.MODE === "production";
  const effectiveRawBase =
    isProdMode && rawStoredBase.startsWith("http://")
      ? DEFAULT_API_BASE
      : rawStoredBase || DEFAULT_API_BASE;
  const apiBaseUrl = normalizeApiBase(effectiveRawBase);
  const username = (data.username as string) || null;
  const userId = typeof data.userId === "number" ? data.userId : null;
  const storedOwner = (data.ownerKey as string) || null;
  const ownerKey = storedOwner || buildOwnerKey(apiBaseUrl, userId, username);
  return {
    apiBaseUrl,
    accessToken: (data.accessToken as string) || null,
    refreshToken: (data.refreshToken as string) || null,
    username,
    userId,
    ownerKey,
  };
}

export async function loginToForesight(input: {
  apiBaseUrl: string;
  identifier: string;
  password: string;
}): Promise<StoredAuthState> {
  const base = normalizeApiBase(input.apiBaseUrl);
  const res = await fetchWithTimeout(`${base}/api/auth/login/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ identifier: input.identifier, password: input.password }),
  });

  const body = (await res.json().catch(() => ({}))) as {
    detail?: string;
    tokens?: { access?: string; refresh?: string };
    user?: { id?: number; username?: string };
  };
  if (!res.ok) {
    throw new Error(body.detail || `Login failed (${res.status})`);
  }

  authEpoch += 1;
  inFlightRefresh = null;

  const userId = typeof body.user?.id === "number" ? body.user.id : null;
  const username = body.user?.username ?? input.identifier;
  const ownerKey = buildOwnerKey(base, userId, username);

  // If upgrading from a previous session that left untagged queue items, quarantine
  // them so they can never be uploaded under the newly logged-in account (H-11).
  const existing = await chrome.storage.local.get(["syncQueue", "ownerKey", "unassignedQueue"]);
  const currentQueue = Array.isArray(existing.syncQueue) ? existing.syncQueue : [];
  const prevOwner = (existing.ownerKey as string) || null;
  const keptQueue: Array<Record<string, unknown>> = [];
  const quarantined = Array.isArray(existing.unassignedQueue) ? [...existing.unassignedQueue] : [];
  for (const item of currentQueue) {
    if (item && typeof item === "object" && (item as { ownerKey?: string }).ownerKey) {
      keptQueue.push(item as Record<string, unknown>);
    } else if (prevOwner) {
      keptQueue.push({ ...(item as Record<string, unknown>), ownerKey: prevOwner });
    } else {
      quarantined.push(item);
    }
  }

  const nextState: StoredAuthState = {
    apiBaseUrl: base,
    accessToken: body.tokens?.access ?? null,
    refreshToken: body.tokens?.refresh ?? null,
    username,
    userId,
    ownerKey,
  };

  await chrome.storage.local.set({
    apiBaseUrl: nextState.apiBaseUrl,
    accessToken: nextState.accessToken,
    refreshToken: nextState.refreshToken,
    username: nextState.username,
    userId: nextState.userId,
    ownerKey: nextState.ownerKey,
    syncQueue: keptQueue,
    unassignedQueue: quarantined,
    syncEnabled: true,
    syncPaused: false,
    lastSyncedAt: null,
    lastSyncedProblem: null,
    lastError: null,
    contestLockoutActive: false,
    cfPendingSubmit: null,
    isProcessing: false,
    processingStartedAt: 0,
  });

  return nextState;
}

export async function refreshForesightToken(): Promise<string | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  const startEpoch = authEpoch;
  const promise = (async (): Promise<string | null> => {
    const state = await getAuthState();
    if (!state.refreshToken || startEpoch !== authEpoch) {
      return null;
    }

    let res: Response;
    try {
      res = await fetchWithTimeout(`${state.apiBaseUrl}/api/auth/refresh/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ refresh: state.refreshToken }),
      });
    } catch {
      // Transient offline/timeout: keep auth state intact.
      return null;
    }

    // Discard stale refresh result if logout/login ran while request was in flight.
    if (startEpoch !== authEpoch) {
      return null;
    }

    if (!res.ok) {
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        await clearAuthSession(state.ownerKey);
      }
      return null;
    }

    const body = (await res.json().catch(() => null)) as {
      access?: string;
      refresh?: string;
    } | null;

    if (startEpoch !== authEpoch || !body?.access) {
      return null;
    }

    const nextAccess = body.access;
    const nextRefresh = body.refresh ?? state.refreshToken;
    await chrome.storage.local.set({
      accessToken: nextAccess,
      refreshToken: nextRefresh,
    });
    return nextAccess;
  })();

  inFlightRefresh = promise;
  try {
    return await promise;
  } finally {
    if (inFlightRefresh === promise) {
      inFlightRefresh = null;
    }
  }
}

async function clearAuthSession(previousOwnerKey: string | null): Promise<void> {
  authEpoch += 1;
  inFlightRefresh = null;

  // Stamp any legacy untagged items with the outgoing account's ownerKey (or quarantine
  // them if owner is unknown) so they are preserved safely without cross-account upload.
  const data = await chrome.storage.local.get(["syncQueue", "unassignedQueue"]);
  const queue = Array.isArray(data.syncQueue) ? data.syncQueue : [];
  const quarantined = Array.isArray(data.unassignedQueue) ? [...data.unassignedQueue] : [];
  const preservedQueue: Array<Record<string, unknown>> = [];

  for (const item of queue) {
    if (item && typeof item === "object" && (item as { ownerKey?: string }).ownerKey) {
      preservedQueue.push(item as Record<string, unknown>);
    } else if (previousOwnerKey) {
      preservedQueue.push({ ...(item as Record<string, unknown>), ownerKey: previousOwnerKey });
    } else {
      quarantined.push(item);
    }
  }

  await chrome.storage.local.set({
    accessToken: null,
    refreshToken: null,
    username: null,
    userId: null,
    ownerKey: null,
    syncQueue: preservedQueue,
    unassignedQueue: quarantined,
    lastSyncedAt: null,
    lastSyncedProblem: null,
    lastError: null,
    contestLockoutActive: false,
    cfPendingSubmit: null,
    isProcessing: false,
    processingStartedAt: 0,
  });
}

export async function logoutFromForesight(): Promise<void> {
  const state = await getAuthState();
  // Bump epoch immediately so any in-flight refresh cannot restore tokens after logout.
  authEpoch += 1;
  inFlightRefresh = null;

  if (state.accessToken && state.refreshToken) {
    try {
      await fetchWithTimeout(`${state.apiBaseUrl}/api/auth/logout/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${state.accessToken}`,
        },
        body: JSON.stringify({ refresh: state.refreshToken }),
      });
    } catch {
      // Clear local tokens even when offline
    }
  }
  await clearAuthSession(state.ownerKey);
}
