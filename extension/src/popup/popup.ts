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
const logoutBtn = document.getElementById("logout-btn") as HTMLButtonElement;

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

loginForm.addEventListener("submit", (e) => {
  e.preventDefault();
  errorBox.hidden = true;
  void (async () => {
    const res = await chrome.runtime.sendMessage({
      type: "LOGIN",
      apiBaseUrl: apiBaseInput.value,
      identifier: identifierInput.value,
      password: passwordInput.value,
    });
    if (!res?.ok) {
      errorBox.hidden = false;
      errorBox.textContent = res?.error || "Login failed";
      return;
    }
    renderStatus(res.status);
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
