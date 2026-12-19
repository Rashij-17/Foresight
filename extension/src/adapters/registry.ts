import type { PlatformSyncAdapter } from "./base";
import { LeetCodeAdapter } from "./leetcodeAdapter";
import { LocalMockAdapter } from "./localMockAdapter";

/**
 * Active opt-in submission sync adapters.
 * Captures point-in-time snapshots strictly on explicit user submit events
 * (zero keylogging, zero third-party cookie/credential access).
 */
const ADAPTERS: PlatformSyncAdapter[] =
  import.meta.env.MODE === "production"
    ? [new LeetCodeAdapter()]
    : [new LocalMockAdapter(), new LeetCodeAdapter()];

export function resolveAdapter(doc: Document, url: string): PlatformSyncAdapter | null {
  for (const adapter of ADAPTERS) {
    if (adapter.matchesDocument(doc, url)) {
      return adapter;
    }
  }
  return null;
}
