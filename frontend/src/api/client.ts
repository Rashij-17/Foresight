import type { AuthTokens } from "../types/auth";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");
const LEGACY_ACCESS_KEY = "foresight_access_token";
const LEGACY_REFRESH_KEY = "foresight_refresh_token";
const SESSION_HINT_KEY = "foresight_has_session";
const AUTH_TRANSPORT_HEADER = "X-Foresight-Auth-Transport";

// Access token lives strictly in memory to limit XSS token exfiltration (C-04).
// The rotating refresh token lives in an HttpOnly cookie managed by the backend.
let memoryAccessToken: string | null = null;
let inFlightRefresh: Promise<string | null> | null = null;
let authEpoch = 0;

type SessionExpiredListener = () => void;
const sessionExpiredListeners = new Set<SessionExpiredListener>();

function safeStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore restricted storage contexts.
  }
}

function safeStorageRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore restricted storage contexts.
  }
}

function purgeLegacyTokens(): void {
  safeStorageRemove(LEGACY_ACCESS_KEY);
  safeStorageRemove(LEGACY_REFRESH_KEY);
}

// Clear any pre-Phase-1 localStorage JWTs as soon as the module loads.
purgeLegacyTokens();

export class ApiError extends Error {
  status: number;
  details: unknown;

  constructor(message: string, status: number, details: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

export function onSessionExpired(listener: SessionExpiredListener): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function notifySessionExpired(): void {
  for (const listener of sessionExpiredListeners) {
    listener();
  }
}

export function hasSessionHint(): boolean {
  return Boolean(memoryAccessToken) || safeStorageGet(SESSION_HINT_KEY) === "1";
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export function getStoredTokens(): AuthTokens | null {
  if (!memoryAccessToken) {
    return null;
  }
  return { access: memoryAccessToken };
}

export function setStoredTokens(tokens: AuthTokens): void {
  authEpoch += 1;
  memoryAccessToken = tokens.access;
  purgeLegacyTokens();
  safeStorageSet(SESSION_HINT_KEY, "1");
}

export function clearStoredTokens(): void {
  authEpoch += 1;
  memoryAccessToken = null;
  inFlightRefresh = null;
  purgeLegacyTokens();
  safeStorageRemove(SESSION_HINT_KEY);
}

function extractErrorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (typeof record.detail === "string") {
      return record.detail;
    }
    const firstKey = Object.keys(record)[0];
    if (firstKey) {
      const val = record[firstKey];
      if (Array.isArray(val) && typeof val[0] === "string") {
        return `${firstKey}: ${val[0]}`;
      }
      if (typeof val === "string") {
        return `${firstKey}: ${val}`;
      }
    }
  }
  return `Request failed with HTTP ${status}`;
}

export async function refreshAccessToken(): Promise<string | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  const startEpoch = authEpoch;
  const promise = (async (): Promise<string | null> => {
    try {
      const res = await fetch(`${API_BASE}/api/auth/refresh/`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          [AUTH_TRANSPORT_HEADER]: "cookie",
        },
        body: JSON.stringify({}),
      });

      // Discard result if user logged out or switched session while refresh was in flight.
      if (startEpoch !== authEpoch) {
        return null;
      }

      if (!res.ok) {
        // Clear session only for definitive auth rejections, not transient 5xx/429 outages.
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          clearStoredTokens();
          notifySessionExpired();
        }
        return null;
      }

      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("application/json")) {
        return null;
      }

      const data = (await res.json().catch(() => null)) as { access?: string } | null;
      if (startEpoch !== authEpoch || !data?.access) {
        return null;
      }

      memoryAccessToken = data.access;
      safeStorageSet(SESSION_HINT_KEY, "1");
      return data.access;
    } catch {
      // Transient network error: preserve session hint so user isn't forcibly logged out.
      return null;
    }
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

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { auth?: boolean; _retried?: boolean } = {}
): Promise<T> {
  const { auth = true, _retried = false, headers, ...rest } = options;
  const requestHeaders = new Headers(headers);
  requestHeaders.set("Accept", "application/json");
  requestHeaders.set(AUTH_TRANSPORT_HEADER, "cookie");

  const isFormData = typeof FormData !== "undefined" && rest.body instanceof FormData;
  if (rest.body && !isFormData && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }

  const startEpoch = authEpoch;
  if (auth && memoryAccessToken) {
    requestHeaders.set("Authorization", `Bearer ${memoryAccessToken}`);
  }

  let response: Response;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId =
    controller && !rest.signal
      ? setTimeout(() => controller.abort(), 45_000)
      : null;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...rest,
      signal: rest.signal ?? controller?.signal,
      credentials: "include",
      headers: requestHeaders,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiError(
        "The server is taking too long to respond (it may be waking up). Please try again in a few seconds.",
        0
      );
    }
    throw new ApiError(
      "Could not reach the Foresight server. Check your internet connection or try again in a moment.",
      0
    );
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }

  if (response.status === 401 && auth && !_retried && startEpoch === authEpoch) {
    const newAccess = await refreshAccessToken();
    if (newAccess && startEpoch === authEpoch) {
      requestHeaders.set("Authorization", `Bearer ${newAccess}`);
      response = await fetch(`${API_BASE}${path}`, {
        ...rest,
        credentials: "include",
        headers: requestHeaders,
      });
    }
  }

  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    if (contentType.includes("application/json")) {
      try {
        payload = JSON.parse(text) as unknown;
      } catch {
        payload = null;
      }
    } else if (!response.ok) {
      throw new ApiError(
        `Server returned HTTP ${response.status} (non-JSON response). Check that Django runserver is up to date and running.`,
        response.status,
        text.slice(0, 200)
      );
    }
  }

  if (!response.ok) {
    throw new ApiError(extractErrorMessage(payload, response.status), response.status, payload);
  }

  return payload as T;
}
