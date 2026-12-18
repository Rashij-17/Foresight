import { resolveAdapter } from "../adapters/registry";
import { normalizeCapturePayload } from "../core/normalizer";
import { captureCodeSnapshot } from "./snapshotManager";
import { waitForVerdict } from "./verdictObserver";

function showCaptureToast(
  message: string,
  tone: "success" | "warning" | "error" = "success"
): void {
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

  setTimeout(() => {
    toast.remove();
  }, 4800);
}

async function initContentObserver(): Promise<void> {
  const adapter = resolveAdapter(document, window.location.href);
  if (!adapter) {
    return;
  }

  document.documentElement.dataset.foresightSyncReady = "true";
  document.documentElement.dataset.foresightAdapter = adapter.id;
  let activeSubmit = false;

  adapter.attachSubmitListener(document, () => {
    if (activeSubmit) return;
    activeSubmit = true;

    void (async () => {
      try {
        // Optional MAIN-world Monaco buffer read (strictly on explicit submit)
        const bridgeAdapter = adapter as { prefetchFromBridge?: () => Promise<void> };
        if (typeof bridgeAdapter.prefetchFromBridge === "function") {
          await bridgeAdapter.prefetchFromBridge();
        }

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
          return;
        }

        // Start observing right after synchronous click handlers clear any prior verdict
        const verdictPromise = waitForVerdict(adapter, document, 65_000);
        const status = await chrome.runtime.sendMessage({ type: "GET_SYNC_STATUS" });

        if (!status?.authenticated) {
          showCaptureToast("Open extension popup to sign in and sync.", "warning");
          return;
        }
        if (!status?.syncEnabled || status?.paused) {
          showCaptureToast("Sync is paused. Resume from popup.", "warning");
          return;
        }

        await chrome.runtime.sendMessage({
          type: "SET_CONTEST_LOCKOUT",
          active: snapshot.is_contest_submission,
        });

        const observed = await verdictPromise;
        if (!observed) {
          showCaptureToast("Timed out waiting for verdict.", "warning");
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
        } else if (res.status?.lastError) {
          showCaptureToast(res.status.lastError, "error");
        }
      } catch (err) {
        showCaptureToast(
          err instanceof Error ? err.message : "Extension communication error.",
          "error"
        );
      } finally {
        activeSubmit = false;
      }
    })();
  });
}

void initContentObserver();
