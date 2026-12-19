import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  apiRequest,
  clearStoredTokens,
  getAccessToken,
  hasSessionHint,
  onSessionExpired,
  refreshAccessToken,
  setStoredTokens,
} from "./client";

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Phase 1 Auth Client Security & Single-Flight Refresh (C-01 / C-04)", () => {
  beforeEach(() => {
    localStorage.clear();
    clearStoredTokens();
    vi.restoreAllMocks();
  });

  it("never stores access or refresh tokens in localStorage", () => {
    setStoredTokens({ access: "secret-access", refresh: "secret-refresh" });
    expect(getAccessToken()).toBe("secret-access");
    expect(hasSessionHint()).toBe(true);
    expect(localStorage.getItem("foresight_access_token")).toBeNull();
    expect(localStorage.getItem("foresight_refresh_token")).toBeNull();
  });

  it("deduplicates concurrent 401 refreshes into a single refresh request", async () => {
    setStoredTokens({ access: "expired-access" });
    let refreshCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const authHeader = new Headers(init?.headers).get("Authorization");
      if (url.includes("/api/auth/refresh/")) {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 20));
        return jsonRes({ access: "fresh-access" }, 200);
      }
      if (authHeader === "Bearer expired-access") {
        return jsonRes({ detail: "Token expired" }, 401);
      }
      return jsonRes({ ok: true, url }, 200);
    });

    const results = await Promise.all([
      apiRequest<{ ok: boolean }>("/api/r1/"),
      apiRequest<{ ok: boolean }>("/api/r2/"),
      apiRequest<{ ok: boolean }>("/api/r3/"),
    ]);

    expect(refreshCalls).toBe(1);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(getAccessToken()).toBe("fresh-access");
  });

  it("does not loop infinitely when refreshed request still returns 401", async () => {
    setStoredTokens({ access: "expired-access" });
    let refreshCalls = 0;
    let resourceCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/auth/refresh/")) {
        refreshCalls += 1;
        return jsonRes({ access: "still-bad" }, 200);
      }
      resourceCalls += 1;
      return jsonRes({ detail: "Unauthorized" }, 401);
    });

    await expect(apiRequest("/api/protected/")).rejects.toThrow(/Unauthorized/);
    expect(refreshCalls).toBe(1);
    expect(resourceCalls).toBe(2);
  });

  it("discards stale refresh result if logout happens while refresh is in flight", async () => {
    setStoredTokens({ access: "expired-access" });
    let resolveRefresh!: (resp: Response) => void;

    vi.spyOn(globalThis, "fetch").mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveRefresh = resolve;
        })
    );

    const refreshPromise = refreshAccessToken();
    clearStoredTokens(); // simulate user logout mid-refresh
    resolveRefresh(jsonRes({ access: "should-be-discarded" }, 200));

    expect(await refreshPromise).toBeNull();
    expect(getAccessToken()).toBeNull();
    expect(hasSessionHint()).toBe(false);
  });

  it("clears session and notifies listener on 401 refresh failure, but not on 503 outage", async () => {
    setStoredTokens({ access: "old" });
    const expiredSpy = vi.fn();
    const unsub = onSessionExpired(expiredSpy);

    // Transient 503 keeps session hint intact
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonRes({ detail: "Busy" }, 503));
    expect(await refreshAccessToken()).toBeNull();
    expect(expiredSpy).not.toHaveBeenCalled();
    expect(hasSessionHint()).toBe(true);

    // Definitive 401 clears session and notifies
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonRes({ detail: "Expired" }, 401));
    expect(await refreshAccessToken()).toBeNull();
    expect(expiredSpy).toHaveBeenCalledTimes(1);
    expect(hasSessionHint()).toBe(false);
    unsub();
  });
});
