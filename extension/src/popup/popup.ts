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
const lastSyncedLabel = document.getElementById("last-synced-label") as HTMLSpanElement;
const togglePauseBtn = document.getElementById("toggle-pause-btn") as HTMLButtonElement;
const retryBtn = document.getElementById("retry-btn") as HTMLButtonElement;
const openAppLink = document.getElementById("open-app-link") as HTMLAnchorElement | null;
const pageSupportLabel = document.getElementById("page-support-label") as HTMLDivElement | null;
const platformsSummary = document.getElementById("platforms-summary") as HTMLSpanElement | null;

const IS_PROD = import.meta.env.MODE === "production";
const CONFIGURED_APP_URL =
  import.meta.env.VITE_APP_URL || (IS_PROD ? "" : "http://localhost:5173");

if (IS_PROD) {
  if (pageSupportLabel) pageSupportLabel.textContent = "LeetCode sync active";
  if (platformsSummary) platformsSummary.textContent = "LeetCode";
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

function renderStatus(status: SyncStatusSummary): void {
  errorBox.hidden = !status.lastError;
  if (status.lastError) errorBox.textContent = status.lastError;

  if (!status.authenticated) {
    loginForm.hidden = false;
    statusPanel.hidden = true;
    apiBaseInput.value = status.apiBaseUrl;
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
  syncBadgeText.textContent = status.paused ? "Paused" : "Active";
  togglePauseBtn.textContent = status.paused ? "Resume" : "Pause";
  contestLockout.hidden = !status.contestLockoutActive;
  queueLabel.textContent = String(status.pendingCount);
  lastSyncedLabel.textContent = status.lastSyncedProblem || "None yet";
}

async function refresh(): Promise<void> {
  const status = (await chrome.runtime.sendMessage({
    type: "GET_SYNC_STATUS",
  })) as SyncStatusSummary;
  renderStatus(status);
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
  void (async () => {
    const cur = (await chrome.runtime.sendMessage({
      type: "GET_SYNC_STATUS",
    })) as SyncStatusSummary;
    const res = await chrome.runtime.sendMessage({
      type: "TOGGLE_PAUSE",
      paused: !cur.paused,
    });
    if (res?.status) renderStatus(res.status);
  })();
});

retryBtn.addEventListener("click", () => {
  void (async () => {
    const res = await chrome.runtime.sendMessage({ type: "RETRY_NOW" });
    if (res?.status) renderStatus(res.status);
  })();
});

logoutBtn.addEventListener("click", () => {
  void (async () => {
    const res = await chrome.runtime.sendMessage({ type: "LOGOUT" });
    if (res?.status) renderStatus(res.status);
  })();
});

void refresh();
