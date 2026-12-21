import type { SyncStatusSummary } from "../core/types";

const loginForm = document.getElementById("login-form") as HTMLFormElement;
const statusPanel = document.getElementById("status-panel") as HTMLDivElement;
const errorBox = document.getElementById("error-box") as HTMLDivElement;
const apiBaseInput = document.getElementById("api-base") as HTMLInputElement;
const identifierInput = document.getElementById("identifier") as HTMLInputElement;
const passwordInput = document.getElementById("password") as HTMLInputElement;
const userLabel = document.getElementById("user-label") as HTMLParagraphElement;
const syncBadge = document.getElementById("sync-badge") as HTMLSpanElement;
const syncDot = document.getElementById("sync-dot") as HTMLSpanElement;
const syncBadgeText = document.getElementById("sync-badge-text") as HTMLSpanElement;
const contestLockout = document.getElementById("contest-lockout") as HTMLDivElement;
const queueLabel = document.getElementById("queue-label") as HTMLSpanElement;
const failedRow = document.getElementById("failed-row") as HTMLDivElement | null;
const failedLabel = document.getElementById("failed-label") as HTMLSpanElement | null;
const lastSyncedLabel = document.getElementById("last-synced-label") as HTMLSpanElement;
const togglePauseBtn = document.getElementById("toggle-pause-btn") as HTMLButtonElement;
const retryBtn = document.getElementById("retry-btn") as HTMLButtonElement;
const openAppLink = document.getElementById("open-app-link") as HTMLAnchorElement | null;
const pageSupportLabel = document.getElementById("page-support-label") as HTMLDivElement | null;
const platformsSummary = document.getElementById("platforms-summary") as HTMLSpanElement | null;
const lcHistoryBadge = document.getElementById("lc-history-badge") as HTMLSpanElement | null;
const lcHistoryMsg = document.getElementById("lc-history-msg") as HTMLParagraphElement | null;
const importLcBtn = document.getElementById("import-lc-btn") as HTMLButtonElement | null;

const IS_PROD = import.meta.env.MODE === "production";
const CONFIGURED_APP_URL =
  import.meta.env.VITE_APP_URL || (IS_PROD ? "" : "http://localhost:5173");

if (IS_PROD) {
  if (pageSupportLabel) pageSupportLabel.textContent = "LeetCode & Codeforces sync";
  if (platformsSummary) platformsSummary.textContent = "LeetCode · Codeforces";
  apiBaseInput.placeholder = "https://your-api.onrender.com";
  if (apiBaseInput.value.startsWith("http://127.0.0.1") || apiBaseInput.value.startsWith("http://localhost")) {
    apiBaseInput.value = import.meta.env.VITE_API_BASE_URL || "";
  }
}

if (openAppLink) {
  if (CONFIGURED_APP_URL) {
    openAppLink.href = CONFIGURED_APP_URL;
    openAppLink.hidden = false;
  } else {
    openAppLink.hidden = true;
  }
}

async function ensureHostPermission(apiBaseUrl: string): Promise<boolean> {
  if (!chrome.permissions?.request || !chrome.permissions?.contains) {
    return true;
  }
  try {
    const parsed = new URL(apiBaseUrl);
    if (IS_PROD && parsed.protocol !== "https:") {
      throw new Error("Production backend URL must use HTTPS.");
    }
    const originPattern = `${parsed.origin}/*`;
    const alreadyGranted = await chrome.permissions.contains({ origins: [originPattern] });
    if (alreadyGranted) return true;
    return await chrome.permissions.request({ origins: [originPattern] });
  } catch (err) {
    if (err instanceof Error && err.message.includes("HTTPS")) throw err;
    return false;
  }
}

function formatShortTime(iso: string | null): string {
  if (!iso) return "";
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "";
    return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function renderStatus(status: SyncStatusSummary): void {
  errorBox.hidden = !status.lastError;
  if (status.lastError) errorBox.textContent = status.lastError;

  if (!status.authenticated) {
    loginForm.hidden = false;
    statusPanel.hidden = true;
    const saved = (status.apiBaseUrl || "").trim();
    const isStaleLocal = IS_PROD && saved.startsWith("http://");
    apiBaseInput.value =
      !saved || isStaleLocal
        ? import.meta.env.VITE_API_BASE_URL || ""
        : saved;
    syncBadge.className = "badge";
    syncDot.className = "dot idle";
    syncBadgeText.textContent = "Signed out";
    return;
  }

  loginForm.hidden = true;
  statusPanel.hidden = false;
  userLabel.textContent = status.username ? `Signed in as ${status.username}` : "Connected";
  syncBadge.className = status.paused ? "badge paused" : "badge";
  syncDot.className = status.paused ? "dot paused" : "dot";
  syncBadgeText.textContent = status.paused
    ? "Paused"
    : status.failedCount > 0
      ? "Attention"
      : "Active";
  togglePauseBtn.textContent = status.paused ? "Resume" : "Pause";
  contestLockout.hidden = !status.contestLockoutActive;
  queueLabel.textContent = String(status.pendingCount);
  if (failedRow && failedLabel) {
    failedRow.hidden = status.failedCount <= 0;
    failedLabel.textContent = String(status.failedCount);
  }
  const timeSuffix = formatShortTime(status.lastSyncedAt);
  lastSyncedLabel.textContent = status.lastSyncedProblem
    ? `${status.lastSyncedProblem}${timeSuffix ? ` · ${timeSuffix}` : ""}`
    : "None yet";
  lastSyncedLabel.title = lastSyncedLabel.textContent;
  retryBtn.textContent = status.failedCount > 0 ? "Retry failed ↗" : "Retry ↗";

  if (lcHistoryBadge && lcHistoryMsg && importLcBtn) {
    const hi = status.historyImport;
    if (hi && hi.status !== "idle") {
      const badgeMap: Record<string, { label: string; color: string }> = {
        running: { label: "Importing", color: "var(--accent-peach)" },
        done: { label: "Imported", color: "var(--color-success)" },
        partial: { label: "Partial", color: "var(--color-warning)" },
        error: { label: "Error", color: "var(--color-error)" },
      };
      const meta = badgeMap[hi.status] ?? { label: "Idle", color: "var(--text-muted)" };
      lcHistoryBadge.textContent = meta.label;
      lcHistoryBadge.style.color = meta.color;
      lcHistoryMsg.textContent = hi.message || "";
      importLcBtn.disabled = hi.status === "running";
      importLcBtn.textContent =
        hi.status === "running"
          ? "Importing..."
          : hi.pendingRetryCount > 0
            ? `Retry Import (${hi.pendingRetryCount} left) ↗`
            : "Import LeetCode History ↗";
    } else {
      lcHistoryBadge.textContent = "Ready";
      lcHistoryBadge.style.color = "var(--text-muted)";
      lcHistoryMsg.textContent =
        "Open signed-in leetcode.com tab and import solved problems in one click. No cookies sent.";
      importLcBtn.disabled = false;
      importLcBtn.textContent = "Import LeetCode History ↗";
    }
  }
}

async function refresh(): Promise<void> {
  try {
    const status = (await chrome.runtime.sendMessage({
      type: "GET_SYNC_STATUS",
    })) as SyncStatusSummary | undefined;
    if (status) renderStatus(status);
  } catch (err) {
    errorBox.hidden = false;
    errorBox.textContent = err instanceof Error ? err.message : "Could not read sync status.";
  }
}

const logoutBtn = document.getElementById("logout-btn") as HTMLButtonElement;

loginForm.addEventListener("submit", (e) => {
  e.preventDefault();
  errorBox.hidden = true;
  void (async () => {
    try {
      const apiBaseUrl = apiBaseInput.value.trim().replace(/\/+$/, "");
      const permitted = await ensureHostPermission(apiBaseUrl);
      if (!permitted) {
        errorBox.hidden = false;
        errorBox.textContent = "Permission to connect to this backend URL was denied.";
        return;
      }
      const res = await chrome.runtime.sendMessage({
        type: "LOGIN",
        apiBaseUrl,
        identifier: identifierInput.value.trim(),
        password: passwordInput.value,
      });
      if (!res?.ok) {
        errorBox.hidden = false;
        errorBox.textContent = res?.error || "Login failed";
        return;
      }
      passwordInput.value = "";
      renderStatus(res.status);
    } catch (err) {
      errorBox.hidden = false;
      errorBox.textContent = err instanceof Error ? err.message : "Login failed";
    }
  })();
});

togglePauseBtn.addEventListener("click", () => {
  togglePauseBtn.disabled = true;
  void (async () => {
    try {
      const cur = (await chrome.runtime.sendMessage({
        type: "GET_SYNC_STATUS",
      })) as SyncStatusSummary;
      const res = await chrome.runtime.sendMessage({
        type: "TOGGLE_PAUSE",
        paused: !cur.paused,
      });
      if (res?.status) renderStatus(res.status);
    } catch (err) {
      errorBox.hidden = false;
      errorBox.textContent = err instanceof Error ? err.message : "Failed to toggle pause.";
    } finally {
      togglePauseBtn.disabled = false;
    }
  })();
});

retryBtn.addEventListener("click", () => {
  retryBtn.disabled = true;
  void (async () => {
    try {
      const res = await chrome.runtime.sendMessage({ type: "RETRY_NOW" });
      if (res?.status) renderStatus(res.status);
    } catch (err) {
      errorBox.hidden = false;
      errorBox.textContent = err instanceof Error ? err.message : "Retry failed.";
    } finally {
      retryBtn.disabled = false;
    }
  })();
});

logoutBtn.addEventListener("click", () => {
  logoutBtn.disabled = true;
  void (async () => {
    try {
      const res = await chrome.runtime.sendMessage({ type: "LOGOUT" });
      if (res?.status) renderStatus(res.status);
    } catch (err) {
      errorBox.hidden = false;
      errorBox.textContent = err instanceof Error ? err.message : "Sign out failed.";
    } finally {
      logoutBtn.disabled = false;
    }
  })();
});

importLcBtn?.addEventListener("click", () => {
  if (!importLcBtn) return;
  importLcBtn.disabled = true;
  importLcBtn.textContent = "Importing...";
  if (lcHistoryBadge) {
    lcHistoryBadge.textContent = "Importing";
    lcHistoryBadge.style.color = "var(--accent-peach)";
  }
  const poll = setInterval(() => {
    void refresh();
  }, 900);
  void (async () => {
    try {
      const cur = (await chrome.runtime.sendMessage({
        type: "GET_SYNC_STATUS",
      })) as SyncStatusSummary | undefined;
      const msgType =
        (cur?.historyImport?.pendingRetryCount ?? 0) > 0
          ? "RETRY_LEETCODE_HISTORY_IMPORT"
          : "IMPORT_LEETCODE_HISTORY";
      const res = await chrome.runtime.sendMessage({ type: msgType });
      if (res?.status) renderStatus(res.status);
    } catch (err) {
      errorBox.hidden = false;
      errorBox.textContent =
        err instanceof Error ? err.message : "LeetCode history import failed.";
    } finally {
      clearInterval(poll);
      await refresh();
    }
  })();
});

void refresh();
