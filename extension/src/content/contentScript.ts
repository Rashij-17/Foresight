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
    success: { border: "rgba(131, 201, 180, 0.45)", accent: "#83C9B4" },
    warning: { border: "rgba(226, 184, 131, 0.45)", accent: "#E2B883" },
    error: { border: "rgba(217, 142, 154, 0.45)", accent: "#D98E9A" },
  }[tone];

  const toast = document.createElement("div");
  toast.id = "foresight-sync-toast";
  toast.setAttribute("role", "status");
  toast.style.cssText = [
    "position: fixed",
    "right: 18px",
    "bottom: 18px",
    "z-index: 2147483647",
    "max-width: 340px",
    "padding: 10px 14px",
    "border-radius: 12px",
    "background: #161B26",
    `border: 1px solid ${colors.border}`,
    "color: #E6EAF2",
    "font: 500 12px/1.4 system-ui, -apple-system, sans-serif",
    "box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45)",
    "pointer-events: none",
  ].join(";");

  const badge = document.createElement("span");
  badge.textContent = "Foresight Sync • ";
  badge.style.color = colors.accent;
  badge.style.fontWeight = "700";

  const text = document.createElement("span");
  text.textContent = message;

  toast.append(badge, text);
  document.body?.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 4500);
}

async function initContentObserver(): Promise<void> {
  const adapter = resolveAdapter(document, window.location.href);
  if (!adapter) {
    return;
  }

  document.documentElement.dataset.foresightSyncReady = "true";
  let activeSubmit = false;

  adapter.attachSubmitListener(document, () => {
    if (activeSubmit) return;
    activeSubmit = true;

    let snapshot;
    try {
      snapshot = captureCodeSnapshot(adapter, document);
    } catch (err) {
      activeSubmit = false;
      showCaptureToast(
        err instanceof Error ? err.message : "Could not capture editor snapshot.",
        "error"
      );
      return;
    }

    if (!snapshot) {
      activeSubmit = false;
      return;
    }

    // Start observing right after synchronous click handlers clear any prior verdict,
    // before awaiting service worker wake-up so fast verdicts are never missed.
    setTimeout(() => {
      void (async () => {
        try {
          const verdictPromise = waitForVerdict(adapter, document, 60_000);
          const status = await chrome.runtime.sendMessage({ type: "GET_SYNC_STATUS" });

          if (!status?.authenticated) {
            showCaptureToast("Open extension popup and sign in to sync attempts.", "warning");
            return;
          }
          if (!status?.syncEnabled || status?.paused) {
            showCaptureToast("Sync is paused. Resume from the extension popup.", "warning");
            return;
          }

          await chrome.runtime.sendMessage({
            type: "SET_CONTEST_LOCKOUT",
            active: snapshot.is_contest_submission,
          });

          const observed = await verdictPromise;
          if (!observed) {
            showCaptureToast("Timed out waiting for judge verdict.", "warning");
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
            const lockoutNote = snapshot.is_contest_submission ? " (contest lockout)" : "";
            showCaptureToast(
              `Synced ${payload.title} (${payload.verdict})${lockoutNote}`,
              snapshot.is_contest_submission ? "warning" : "success"
            );
          } else if (res.remaining > 0) {
            showCaptureToast(
              `Queued ${payload.title} (${payload.verdict}) — ${res.remaining} pending retry`,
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
    }, 0);
  });
}

void initContentObserver();
