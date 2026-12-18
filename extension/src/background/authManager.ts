export interface StoredAuthState {
  apiBaseUrl: string;
  accessToken: string | null;
  refreshToken: string | null;
  username: string | null;
}

const DEFAULT_API_BASE = "http://127.0.0.1:8000";

export async function getAuthState(): Promise<StoredAuthState> {
  const data = await chrome.storage.local.get([
    "apiBaseUrl",
    "accessToken",
    "refreshToken",
    "username",
  ]);
  return {
    apiBaseUrl: (data.apiBaseUrl as string) || DEFAULT_API_BASE,
    accessToken: (data.accessToken as string) || null,
    refreshToken: (data.refreshToken as string) || null,
    username: (data.username as string) || null,
  };
}

export async function loginToForesight(input: {
  apiBaseUrl: string;
  identifier: string;
  password: string;
}): Promise<StoredAuthState> {
  const base = input.apiBaseUrl.replace(/\/+$/, "");
  const res = await fetch(`${base}/api/auth/login/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ identifier: input.identifier, password: input.password }),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.detail || `Login failed (${res.status})`);
  }

  const nextState: StoredAuthState = {
    apiBaseUrl: base,
    accessToken: body.tokens?.access ?? null,
    refreshToken: body.tokens?.refresh ?? null,
    username: body.user?.username ?? input.identifier,
  };

  await chrome.storage.local.set({
    apiBaseUrl: nextState.apiBaseUrl,
    accessToken: nextState.accessToken,
    refreshToken: nextState.refreshToken,
    username: nextState.username,
    syncEnabled: true,
    syncPaused: false,
  });

  return nextState;
}

export async function refreshForesightToken(): Promise<string | null> {
  const state = await getAuthState();
  if (!state.refreshToken) return null;

  const res = await fetch(`${state.apiBaseUrl}/api/auth/refresh/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ refresh: state.refreshToken }),
  });

  if (!res.ok) {
    await logoutFromForesight();
    return null;
  }

  const body = await res.json();
  const nextAccess = body.access ?? null;
  const nextRefresh = body.refresh ?? state.refreshToken;
  await chrome.storage.local.set({
    accessToken: nextAccess,
    refreshToken: nextRefresh,
  });
  return nextAccess;
}

export async function logoutFromForesight(): Promise<void> {
  const state = await getAuthState();
  if (state.accessToken && state.refreshToken) {
    try {
      await fetch(`${state.apiBaseUrl}/api/auth/logout/`, {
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
  await chrome.storage.local.set({
    accessToken: null,
    refreshToken: null,
    username: null,
  });
}
