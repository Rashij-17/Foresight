import type { PlatformSyncAdapter } from "../adapters/base";
import {
  CodeforcesAdapter,
  isCodeforcesStatusPage,
  isCodeforcesSubmissionPage,
  isCodeforcesSubmitPage,
} from "../adapters/codeforcesAdapter";
import { resolveAdapter } from "../adapters/registry";
import { normalizeCapturePayload } from "../core/normalizer";
import type { CodeSnapshot, ObservedVerdict } from "../core/types";
import { captureCodeSnapshot } from "./snapshotManager";
import { waitForVerdict } from "./verdictObserver";

const CF_PENDING_KEY = "cfPendingSubmit";
const CF_PENDING_TTL_MS = 10 * 60 * 1000;

interface CfPendingSubmit {
  ownerKey: string;
  snapshot: CodeSnapshot;
  savedAt: number;
}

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

    // Codeforces-specific lifecycle:
    //  - Submit / problem pages save snapshot to storage before CF POST-reloads.
    //  - Status pages complete pending submit once judging finishes.
    //  - Submission view pages show a clean one-click "Sync code to Foresight" button.
    if (adapter instanceof CodeforcesAdapter) {
      if (isCodeforcesSubmissionPage(url)) {
        this.mountCodeforcesSyncButton(adapter, url);
        return;
      }
      if (isCodeforcesStatusPage(url)) {
        this.watchCodeforcesPendingSubmit(adapter);
        return;
      }
      if (isCodeforcesSubmitPage(url)) {
        this.detachListeners = adapter.attachSubmitListener(document, () => {
          this.handleCodeforcesFormSubmit(adapter);
        });
        return;
      }
    }

    this.detachListeners = adapter.attachSubmitListener(document, () => {
      this.handleSubmit(adapter);
    });
  }

  private handleCodeforcesFormSubmit(adapter: CodeforcesAdapter): void {
    // Capture synchronously before Codeforces submits the POST form and reloads the page.
    let snapshot: CodeSnapshot | null = null;
    try {
      snapshot = captureCodeSnapshot(adapter, document);
    } catch (err) {
      showCaptureToast(
        err instanceof Error ? err.message : "Could not capture Codeforces source.",
        "error"
      );
      return;
    }
    if (!snapshot) return;

    const savedSnapshot = snapshot;
    showCaptureToast(`Capturing ${savedSnapshot.problem.title}...`, "warning");
    void (async () => {
      try {
        const status = await chrome.runtime.sendMessage({ type: "GET_SYNC_STATUS" });
        if (!status?.authenticated || !status?.syncEnabled || status?.paused) return;
        const ownerKey = status.username ? String(status.username).toLowerCase() : "active";
        const pending: CfPendingSubmit = {
          ownerKey,
          snapshot: savedSnapshot,
          savedAt: Date.now(),
        };
        await chrome.storage.local.set({ [CF_PENDING_KEY]: pending });
      } catch {
        // Non-blocking: CF form submission continues uninterrupted
      }
    })();
  }

  private watchCodeforcesPendingSubmit(adapter: CodeforcesAdapter): void {
    this.abortPendingSubmission();
    const controller = new AbortController();
    this.pendingAbort = controller;

    void (async () => {
      let pollId: ReturnType<typeof setInterval> | null = null;
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      try {
        const stored = await chrome.storage.local.get([CF_PENDING_KEY]);
        const pending = stored?.[CF_PENDING_KEY] as CfPendingSubmit | undefined;
        if (!pending || Date.now() - pending.savedAt > CF_PENDING_TTL_MS) {
          if (pending) await chrome.storage.local.remove([CF_PENDING_KEY]);
          return;
        }
        const status = await chrome.runtime.sendMessage({ type: "GET_SYNC_STATUS" });
        if (!status?.authenticated || !status?.syncEnabled || status?.paused) return;
        const currentOwner = status.username ? String(status.username).toLowerCase() : "active";
        if (pending.ownerKey !== currentOwner) {
          await chrome.storage.local.remove([CF_PENDING_KEY]);
          return;
        }

        const expectedId = pending.snapshot.problem.external_id;
        showCaptureToast(`Waiting for verdict on ${pending.snapshot.problem.title}...`, "warning");

        const finishPending = async () => {
          if (controller.signal.aborted) return false;
          const match = adapter.extractLatestStatusRow(document, expectedId);
          if (!match) return false;
          await chrome.storage.local.remove([CF_PENDING_KEY]);
          const enrichedSnapshot: CodeSnapshot = {
            ...pending.snapshot,
            problem: {
              ...pending.snapshot.problem,
              external_id: pending.snapshot.problem.external_id || match.problemId,
              title: pending.snapshot.problem.title || match.title,
            },
          };
          const payload = normalizeCapturePayload(enrichedSnapshot, match.verdict);
          const res = await chrome.runtime.sendMessage({ type: "ENQUEUE_CAPTURE", payload });
          if (res?.ok && res.synced > 0) {
            showCaptureToast(`Synced ${payload.title} · ${payload.verdict}`, "success");
          } else if (res?.ok && res.remaining > 0) {
            showCaptureToast(`Queued ${payload.title} · ${payload.verdict}`, "warning");
          } else {
            showCaptureToast(res?.error || res?.status?.lastError || "Sync failed.", "error");
          }
          return true;
        };

        if (await finishPending()) return;
        await new Promise<void>((resolve) => {
          const cleanup = () => {
            if (pollId !== null) clearInterval(pollId);
            if (timeoutId !== null) clearTimeout(timeoutId);
            controller.signal.removeEventListener("abort", cleanup);
            resolve();
          };
          controller.signal.addEventListener("abort", cleanup, { once: true });
          pollId = setInterval(() => {
            void finishPending().then((done) => {
              if (done) cleanup();
            });
          }, 1500);
          timeoutId = setTimeout(cleanup, 90_000);
        });
      } catch {
        // Silent failure on status page poll; user can still click Sync on /submission/<id>
      } finally {
        if (pollId !== null) clearInterval(pollId);
        if (timeoutId !== null) clearTimeout(timeoutId);
        if (this.pendingAbort === controller) this.pendingAbort = null;
      }
    })();
  }

  private mountCodeforcesSyncButton(adapter: CodeforcesAdapter, url: string): void {
    const existing = document.getElementById("foresight-cf-sync-btn");
    existing?.remove();
    const sourcePre = document.getElementById("program-source-text");
    if (!sourcePre) return;

    const btn = document.createElement("button");
    btn.id = "foresight-cf-sync-btn";
    btn.type = "button";
    btn.textContent = "Sync code to Foresight ↗";
    btn.style.cssText = [
      "margin: 6px 0 8px",
      "padding: 6px 14px",
      "border-radius: 999px",
      "border: 1px solid rgba(255, 195, 160, 0.45)",
      "background: #151514",
      "color: #F6EEE2",
      "font: 500 12px/1.2 -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      "cursor: pointer",
    ].join(";");

    const onClick = () => {
      btn.disabled = true;
      btn.textContent = "Syncing...";
      void (async () => {
        try {
          const status = await chrome.runtime.sendMessage({ type: "GET_SYNC_STATUS" });
          if (!status?.authenticated) {
            showCaptureToast("Open extension popup to sign in first.", "warning");
            btn.textContent = "Sync code to Foresight ↗";
            return;
          }
          const extracted = adapter.extractSubmissionPageCapture(document, url);
          if (!extracted) {
            showCaptureToast("No finished verdict or source code found on this page.", "warning");
            btn.textContent = "Sync code to Foresight ↗";
            return;
          }
          const payload = normalizeCapturePayload(extracted.snapshot, extracted.verdict);
          const res = await chrome.runtime.sendMessage({ type: "ENQUEUE_CAPTURE", payload });
          if (res?.ok && res.synced > 0) {
            showCaptureToast(`Synced ${payload.title} · ${payload.verdict}`, "success");
            btn.textContent = "Synced to Foresight ✓";
          } else if (res?.ok && res.remaining > 0) {
            showCaptureToast(`Queued ${payload.title} · ${payload.verdict}`, "warning");
            btn.textContent = "Queued (retry pending)";
          } else {
            showCaptureToast(res?.error || res?.status?.lastError || "Sync failed.", "error");
            btn.textContent = "Sync code to Foresight ↗";
          }
        } catch (err) {
          showCaptureToast(err instanceof Error ? err.message : "Sync failed.", "error");
          btn.textContent = "Sync code to Foresight ↗";
        } finally {
          btn.disabled = false;
        }
      })();
    };

    btn.addEventListener("click", onClick);
    sourcePre.parentElement?.insertBefore(btn, sourcePre);
    this.detachListeners = () => {
      btn.removeEventListener("click", onClick);
      btn.remove();
    };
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

        // 4. Prefer authoritative LeetCode /submissions/detail/<id>/check/ polling when a
        // new submission ID appears; fall back to strict DOM observation (which ignores
        // Run Code "Accepted" and verifies passed === total test cases).
        const lcAdapter = adapter as {
          getPriorSubmissionId?: () => string;
          getCurrentSubmissionId?: () => string;
          checkSubmissionViaBridge?: (
            id: string
          ) => Promise<{ state: string; verdict?: { external_submission_id?: string; raw_verdict: string; runtime_ms: number | null; memory_kb: number | null; passed_test_count: number | null } } | null>;
        };

        let observed: ObservedVerdict | null = null;
        if (typeof lcAdapter.checkSubmissionViaBridge === "function") {
          const priorSubId = lcAdapter.getPriorSubmissionId?.() ?? "";
          const deadline = Date.now() + 70_000;
          const domController = new AbortController();
          const onParentAbort = () => domController.abort();
          controller.signal.addEventListener("abort", onParentAbort, { once: true });
          const domPromise = waitForVerdict(adapter, document, 70_000, domController.signal);
          let domSettled = false;
          let domVerdict: ObservedVerdict | null = null;
          void domPromise.then((v) => {
            domSettled = true;
            domVerdict = v;
          });

          try {
            while (Date.now() < deadline && !controller.signal.aborted) {
              const curSubId = lcAdapter.getCurrentSubmissionId?.() ?? "";
              if (curSubId && curSubId !== priorSubId) {
                const checkRes = await lcAdapter.checkSubmissionViaBridge(curSubId);
                if (checkRes?.state === "SUCCESS" && checkRes.verdict) {
                  observed = checkRes.verdict;
                  break;
                }
              } else if (domSettled && domVerdict) {
                // Double-check if LeetCode just navigated to /submissions/<id>/ before trusting DOM.
                const lateSubId = lcAdapter.getCurrentSubmissionId?.() ?? "";
                if (lateSubId && lateSubId !== priorSubId) {
                  const checkRes = await lcAdapter.checkSubmissionViaBridge(lateSubId);
                  if (checkRes?.state === "SUCCESS" && checkRes.verdict) {
                    observed = checkRes.verdict;
                    break;
                  }
                } else {
                  observed = domVerdict;
                  break;
                }
              }
              await new Promise((r) => setTimeout(r, 450));
            }
          } finally {
            domController.abort();
            controller.signal.removeEventListener("abort", onParentAbort);
          }
        } else {
          observed = await waitForVerdict(adapter, document, 65_000, controller.signal);
        }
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

// User-initiated historical LeetCode import bridge relay.
// Only accepts requests from the extension's own service worker (never page scripts).
chrome.runtime.onMessage?.addListener((message, sender, sendResponse) => {
  if (sender?.id && chrome.runtime?.id && sender.id !== chrome.runtime.id) {
    return false;
  }
  if (message?.type !== "START_LEETCODE_HISTORY_IMPORT") {
    return false;
  }
  const host = window.location.hostname;
  if (host !== "leetcode.com" && host !== "www.leetcode.com") {
    sendResponse({
      ok: false,
      reason: "WRONG_ORIGIN",
      message: "Open a leetcode.com tab to import your solved history.",
    });
    return false;
  }

  const requestId = `lc-hist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let settled = false;
  const timeout = setTimeout(() => {
    if (settled) return;
    settled = true;
    window.removeEventListener("message", onBridgeMessage);
    sendResponse({
      ok: false,
      reason: "TIMEOUT",
      message: "LeetCode history import timed out. Please refresh the LeetCode tab and retry.",
    });
  }, 120_000);

  const onBridgeMessage = (event: MessageEvent) => {
    if (event.source !== window) return;
    const data = event.data as {
      source?: string;
      type?: string;
      requestId?: string;
      fetched?: number;
      total?: number | null;
      message?: string;
      result?: Record<string, unknown>;
    } | null;
    if (data?.source !== "foresight-sync-bridge" || data?.requestId !== requestId) {
      return;
    }
    if (data.type === "LEETCODE_HISTORY_PROGRESS") {
      void chrome.runtime
        .sendMessage({
          type: "LEETCODE_HISTORY_PROGRESS_UPDATE",
          fetched: data.fetched ?? 0,
          total: data.total ?? null,
          message: data.message ?? "Importing...",
        })
        .catch(() => {});
      return;
    }
    if (data.type === "LEETCODE_HISTORY_RESULT") {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      window.removeEventListener("message", onBridgeMessage);
      sendResponse(data.result ?? { ok: false, message: "Empty response from LeetCode bridge." });
    }
  };

  window.addEventListener("message", onBridgeMessage);
  window.postMessage(
    {
      source: "foresight-sync-content",
      type: "READ_LEETCODE_HISTORY",
      requestId,
    },
    window.location.origin
  );
  return true;
});
