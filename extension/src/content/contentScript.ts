import type { PlatformSyncAdapter } from "../adapters/base";
import { resolveAdapter } from "../adapters/registry";
import { normalizeCapturePayload } from "../core/normalizer";
import { captureCodeSnapshot } from "./snapshotManager";
import { waitForVerdict } from "./verdictObserver";

let toastTimerId: ReturnType<typeof setTimeout> | null = null;

function showCaptureToast(
  message: string,
  tone: "success" | "warning" | "error" = "success"
): void {
  if (toastTimerId !== null) {
    clearTimeout(toastTimerId);
    toastTimerId = null;
  }
  const existing = document.getElementById("foresight-sync-toast");
  existing?.remove();

  const colors = {
    success: { border: "rgba(175, 201, 153, 0.38)", accent: "#AFC999" },
    warning: { border: "rgba(235, 190, 125, 0.38)", accent: "#EBBE7D" },
    error: { border: "rgba(255, 144, 118, 0.38)", accent: "#FF9076" },
  }[tone];

  const toast = document.createElement("div");
  toast.id = "foresight-sync-toast";
  toast.setAttribute("role", "status");
  toast.style.cssText = [
    "position: fixed",
    "right: 20px",
    "bottom: 20px",
    "z-index: 2147483647",
    "max-width: 360px",
    "padding: 12px 16px",
    "border-radius: 10px",
    "background: #151514",
    `border: 1px solid ${colors.border}`,
    "color: #F6F2EA",
    "font: 400 12px/1.45 -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    "box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65)",
    "pointer-events: none",
    "display: flex",
    "align-items: center",
    "gap: 8px",
  ].join(";");

  const dot = document.createElement("span");
  dot.style.cssText = [
    "width: 6px",
    "height: 6px",
    "border-radius: 50%",
    "flex-shrink: 0",
    `background: ${colors.accent}`,
  ].join(";");

  const brand = document.createElement("span");
  brand.textContent = "foresight";
  brand.style.cssText = [
    "font-weight: 600",
    "letter-spacing: -0.04em",
    "color: #F6F2EA",
    "flex-shrink: 0",
  ].join(";");

  const sep = document.createElement("span");
  sep.textContent = "·";
  sep.style.color = "#474541";

  const text = document.createElement("span");
  text.textContent = message;
  text.style.color = "#BCB8B2";

  toast.append(dot, brand, sep, text);
  document.body?.appendChild(toast);

  toastTimerId = setTimeout(() => {
    toast.remove();
    toastTimerId = null;
  }, 4800);
}

function problemRouteKey(url: string): string {
  try {
    const parsed = new URL(url);
    const m = parsed.pathname.match(/^(?:\/contest\/[^/]+)?\/problems\/([^/?#]+)/i);
    if (m) {
      return `${parsed.origin}::problem::${m[1].toLowerCase()}`;
    }
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return url;
  }
}

class ContentLifecycleManager {
  private activeUrl = "";
  private activeRouteKey = "";
  private activeAdapter: PlatformSyncAdapter | null = null;
  private detachListeners: (() => void) | null = null;
  private pendingAbort: AbortController | null = null;
  private urlCheckTimer: ReturnType<typeof setInterval> | null = null;
  private boundOnRouteChange = () => this.syncToCurrentUrl();
  private boundOnTeardown = () => this.teardown();

  start(): void {
    this.syncToCurrentUrl();
    window.addEventListener("popstate", this.boundOnRouteChange);
    window.addEventListener("hashchange", this.boundOnRouteChange);
    window.addEventListener("pagehide", this.boundOnTeardown);
    // Lightweight URL poll handles SPA history.pushState transitions without monkey-patching page globals.
    this.urlCheckTimer = setInterval(this.boundOnRouteChange, 750);
  }

  private abortPendingSubmission(): void {
    if (this.pendingAbort) {
      this.pendingAbort.abort();
      this.pendingAbort = null;
    }
  }

  private cleanupAdapter(): void {
    this.abortPendingSubmission();
    if (this.detachListeners) {
      this.detachListeners();
      this.detachListeners = null;
    }
    const resettable = this.activeAdapter as { resetTransientState?: () => void } | null;
    resettable?.resetTransientState?.();
    this.activeAdapter = null;
    delete document.documentElement.dataset.foresightSyncReady;
    delete document.documentElement.dataset.foresightAdapter;
  }

  private teardown(): void {
    this.cleanupAdapter();
    if (this.urlCheckTimer !== null) {
      clearInterval(this.urlCheckTimer);
      this.urlCheckTimer = null;
    }
    window.removeEventListener("popstate", this.boundOnRouteChange);
    window.removeEventListener("hashchange", this.boundOnRouteChange);
    window.removeEventListener("pagehide", this.boundOnTeardown);
  }

  private syncToCurrentUrl(): void {
    const url = window.location.href;
    if (url === this.activeUrl) {
      return;
    }
    this.activeUrl = url;

    // Crucial: LeetCode navigates /problems/<slug>/ -> /problems/<slug>/submissions/<id>/
    // via history.pushState right after clicking Submit. Never abort the in-flight
    // verdict observer when staying on the SAME problem!
    const nextRouteKey = problemRouteKey(url);
    if (this.activeAdapter && nextRouteKey === this.activeRouteKey) {
      return;
    }

    this.activeRouteKey = nextRouteKey;
    this.cleanupAdapter();

    const adapter = resolveAdapter(document, url);
    if (!adapter) {
      void chrome.runtime.sendMessage({ type: "SET_CONTEST_LOCKOUT", active: false }).catch(() => {});
      return;
    }

    this.activeAdapter = adapter;
    document.documentElement.dataset.foresightSyncReady = "true";
    document.documentElement.dataset.foresightAdapter = adapter.id;

    // Update contest lockout state proactively whenever navigating into or out of /contest/.
    const isContestRoute = adapter.isLiveContest(document);
    void chrome.runtime
      .sendMessage({ type: "SET_CONTEST_LOCKOUT", active: isContestRoute })
      .catch(() => {});

    this.detachListeners = adapter.attachSubmitListener(document, () => {
      this.handleSubmit(adapter);
    });
  }

  private handleSubmit(adapter: PlatformSyncAdapter): void {
    // Supersede any older pending waitForVerdict observer cleanly (no leaks).
    this.abortPendingSubmission();
    const controller = new AbortController();
    this.pendingAbort = controller;

    void (async () => {
      try {
        // 1. Check auth/pause BEFORE starting any observer or timer (zero leak when idle/paused).
        const status = await chrome.runtime.sendMessage({ type: "GET_SYNC_STATUS" });
        if (controller.signal.aborted) return;

        if (!status?.authenticated) {
          showCaptureToast("Open extension popup to sign in and sync.", "warning");
          return;
        }
        if (!status?.syncEnabled || status?.paused) {
          showCaptureToast("Sync is paused. Resume from popup.", "warning");
          return;
        }

        // 2. Read full Monaco buffer strictly on explicit submit.
        const bridgeAdapter = adapter as { prefetchFromBridge?: () => Promise<void> };
        if (typeof bridgeAdapter.prefetchFromBridge === "function") {
          await bridgeAdapter.prefetchFromBridge();
        }
        if (controller.signal.aborted) return;

        // 3. Snapshot code immediately so later edits cannot contaminate this submission.
        let snapshot;
        try {
          snapshot = captureCodeSnapshot(adapter, document);
        } catch (err) {
          showCaptureToast(
            err instanceof Error ? err.message : "Could not capture editor snapshot.",
            "error"
          );
          return;
        }
        if (!snapshot) {
          showCaptureToast("Editor code was empty; nothing captured.", "warning");
          return;
        }

        // Immediate feedback so the user knows Submit was detected while waiting for LeetCode.
        showCaptureToast(`Capturing ${snapshot.problem.title}...`, "warning");

        await chrome.runtime.sendMessage({
          type: "SET_CONTEST_LOCKOUT",
          active: snapshot.is_contest_submission,
        });

        // 4. Observe dedicated result container with AbortSignal cleanup.
        const observed = await waitForVerdict(adapter, document, 65_000, controller.signal);
        if (controller.signal.aborted) return;

        if (!observed) {
          showCaptureToast("No submission verdict detected (timed out).", "warning");
          return;
        }

        const payload = normalizeCapturePayload(snapshot, observed);
        const res = await chrome.runtime.sendMessage({
          type: "ENQUEUE_CAPTURE",
          payload,
        });

        if (!res?.ok) {
          showCaptureToast(res?.error || "Failed to enqueue submission.", "error");
          return;
        }

        if (res.synced > 0) {
          const lockoutNote = snapshot.is_contest_submission ? " (contest mode)" : "";
          showCaptureToast(
            `Synced ${payload.title} · ${payload.verdict}${lockoutNote}`,
            snapshot.is_contest_submission ? "warning" : "success"
          );
        } else if (res.remaining > 0) {
          showCaptureToast(
            `Queued ${payload.title} · ${payload.verdict} (${res.remaining} pending)`,
            "warning"
          );
        } else if (res.status?.failedCount > 0) {
          showCaptureToast(res.status.lastError || "Submission sync failed.", "error");
        } else if (res.status?.lastError) {
          showCaptureToast(res.status.lastError, "error");
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          showCaptureToast(
            err instanceof Error ? err.message : "Extension communication error.",
            "error"
          );
        }
      } finally {
        if (this.pendingAbort === controller) {
          this.pendingAbort = null;
        }
      }
    })();
  }
}

const manager = new ContentLifecycleManager();
manager.start();
