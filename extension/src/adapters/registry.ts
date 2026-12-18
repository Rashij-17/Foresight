import type { PlatformSyncAdapter } from "./base";
import { LocalMockAdapter } from "./localMockAdapter";

/**
 * Only Foresight-owned or explicitly authorized adapters are active.
 * External platforms (LeetCode, GfG, HackerRank, CodeChef) remain disabled
 * until platform ToS authorization is obtained.
 */
const ADAPTERS: PlatformSyncAdapter[] = [new LocalMockAdapter()];

export function resolveAdapter(doc: Document, url: string): PlatformSyncAdapter | null {
  for (const adapter of ADAPTERS) {
    if (adapter.matchesDocument(doc, url)) {
      return adapter;
    }
  }
  return null;
}
