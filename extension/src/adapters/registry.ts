import type { PlatformSyncAdapter } from "./base";
import { CodeforcesAdapter } from "./codeforcesAdapter";
import { LeetCodeAdapter } from "./leetcodeAdapter";
import { LocalMockAdapter } from "./localMockAdapter";

/**
 * Active opt-in submission sync adapters.
 * Captures point-in-time snapshots strictly on explicit user submit events
 * or one-click submission-page sync (zero keylogging, zero third-party cookie access).
 */
const ADAPTERS: PlatformSyncAdapter[] =
  import.meta.env.MODE === "production"
    ? [new LeetCodeAdapter(), new CodeforcesAdapter()]
    : [new LocalMockAdapter(), new LeetCodeAdapter(), new CodeforcesAdapter()];

export function resolveAdapter(doc: Document, url: string): PlatformSyncAdapter | null {
  for (const adapter of ADAPTERS) {
    if (adapter.matchesDocument(doc, url)) {
      return adapter;
    }
  }
  return null;
}
