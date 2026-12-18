import type { PlatformSyncAdapter } from "../adapters/base";
import type { ObservedVerdict } from "../core/types";

/**
 * Observe the verdict container using a bounded MutationObserver so the
 * captured code snapshot is correlated with its exact judge outcome.
 */
export function waitForVerdict(
  adapter: PlatformSyncAdapter,
  doc: Document,
  timeoutMs = 60_000
): Promise<ObservedVerdict | null> {
  const container = adapter.getVerdictContainer(doc);
  if (!container) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    let observer: MutationObserver | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let pollId: ReturnType<typeof setInterval> | null = null;

    const finish = (verdict: ObservedVerdict | null) => {
      if (settled) return;
      settled = true;
      observer?.disconnect();
      if (timerId !== null) clearTimeout(timerId);
      if (pollId !== null) clearInterval(pollId);
      resolve(verdict);
    };

    const tryParse = () => {
      const parsed = adapter.parseVerdict(container);
      if (parsed) {
        finish(parsed);
      }
    };

    observer = new MutationObserver(() => tryParse());
    observer.observe(container, {
      attributes: true,
      childList: true,
      subtree: true,
      characterData: true,
    });

    // Check immediately in case the verdict resolved while waking the service worker.
    tryParse();
    if (!settled) {
      pollId = setInterval(tryParse, 250);
      timerId = setTimeout(() => finish(null), timeoutMs);
    }
  });
}
