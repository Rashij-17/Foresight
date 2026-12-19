import type { PlatformSyncAdapter } from "../adapters/base";
import type { ObservedVerdict } from "../core/types";

/**
 * Observe the platform's dedicated verdict container with zero document.body
 * MutationObserver fallback and full AbortSignal cleanup.
 *
 * If the result container has not mounted yet when Submit is clicked, gently
 * polls for it to appear, then attaches a scoped MutationObserver strictly on
 * that container.
 */
export function waitForVerdict(
  adapter: PlatformSyncAdapter,
  doc: Document,
  timeoutMs = 60_000,
  signal?: AbortSignal
): Promise<ObservedVerdict | null> {
  if (signal?.aborted) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    let observer: MutationObserver | null = null;
    let observedContainer: HTMLElement | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let pollId: ReturnType<typeof setInterval> | null = null;

    const onAbort = () => finish(null);

    const finish = (verdict: ObservedVerdict | null) => {
      if (settled) return;
      settled = true;
      observer?.disconnect();
      observer = null;
      observedContainer = null;
      if (timerId !== null) clearTimeout(timerId);
      if (pollId !== null) clearInterval(pollId);
      signal?.removeEventListener("abort", onAbort);
      resolve(verdict);
    };

    const attachObserver = (container: HTMLElement) => {
      if (observedContainer === container) return;
      if (observedContainer !== null) {
        // Container node was unmounted and replaced with a fresh verdict element.
        const notify = adapter as { markVerdictContainerReplaced?: () => void };
        notify.markVerdictContainerReplaced?.();
      }
      observer?.disconnect();
      observedContainer = container;
      observer = new MutationObserver(() => tryParse());
      observer.observe(container, {
        attributes: true,
        childList: true,
        subtree: true,
        characterData: true,
      });
    };

    const tryParse = () => {
      if (settled || signal?.aborted) {
        finish(null);
        return;
      }
      const container = adapter.getVerdictContainer(doc);
      if (!container) {
        return;
      }
      attachObserver(container);
      const parsed = adapter.parseVerdict(container);
      if (parsed) {
        finish(parsed);
      }
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    // Check immediately in case the verdict resolved before observer attached.
    tryParse();
    if (!settled) {
      pollId = setInterval(tryParse, 250);
      timerId = setTimeout(() => finish(null), timeoutMs);
    }
  });
}
