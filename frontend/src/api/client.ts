import type { AuthTokens } from "../types/auth";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "";
const ACCESS_KEY = "foresight_access_token";
const REFRESH_KEY = "foresight_refresh_token";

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

export function getStoredTokens(): AuthTokens | null {
  const access = localStorage.getItem(ACCESS_KEY);
  const refresh = localStorage.getItem(REFRESH_KEY);
  if (!access || !refresh) {
    return null;
  }
  return { access, refresh };
}

export function setStoredTokens(tokens: AuthTokens): void {
  localStorage.setItem(ACCESS_KEY, tokens.access);
  localStorage.setItem(REFRESH_KEY, tokens.refresh);
}

export function clearStoredTokens(): void {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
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

async function refreshAccessToken(): Promise<string | null> {
  const tokens = getStoredTokens();
  if (!tokens?.refresh) {
    return null;
  }

  const res = await fetch(`${API_BASE}/api/auth/refresh/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ refresh: tokens.refresh }),
  });

  if (!res.ok) {
    clearStoredTokens();
    return null;
  }

  const data = (await res.json()) as { access: string; refresh?: string };
  setStoredTokens({
    access: data.access,
    refresh: data.refresh ?? tokens.refresh,
  });
  return data.access;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {}
): Promise<T> {
  const { auth = true, headers, ...rest } = options;
  const requestHeaders = new Headers(headers);
  requestHeaders.set("Accept", "application/json");
  if (rest.body && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }

  const tokens = getStoredTokens();
  if (auth && tokens?.access) {
    requestHeaders.set("Authorization", `Bearer ${tokens.access}`);
  }

  let response = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: requestHeaders,
  });

  if (response.status === 401 && auth && tokens?.refresh) {
    const newAccess = await refreshAccessToken();
    if (newAccess) {
      requestHeaders.set("Authorization", `Bearer ${newAccess}`);
      response = await fetch(`${API_BASE}${path}`, {
        ...rest,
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
