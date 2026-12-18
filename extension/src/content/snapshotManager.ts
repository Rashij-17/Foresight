import type { PlatformSyncAdapter } from "../adapters/base";
import type { CodeSnapshot } from "../core/types";

const MAX_SOURCE_BYTES = 100 * 1024;

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `fs-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Capture a point-in-time UTF-8 snapshot of the user's code ONLY when
 * an explicit submission event occurs (never continuous keylogging).
 */
export function captureCodeSnapshot(
  adapter: PlatformSyncAdapter,
  doc: Document
): CodeSnapshot | null {
  const sourceCode = adapter.readEditorCode(doc);
  if (!sourceCode.trim()) {
    return null;
  }

  const encodedBytes = new TextEncoder().encode(sourceCode).length;
  if (encodedBytes > MAX_SOURCE_BYTES) {
    throw new Error("Source code exceeds 100 KB Foresight capture limit.");
  }

  return {
    client_submission_uuid: generateUuid(),
    source_code: sourceCode,
    raw_language: adapter.readSelectedLanguage(doc),
    captured_at: new Date().toISOString(),
    problem: adapter.extractProblemMetadata(doc),
    is_contest_submission: adapter.isLiveContest(doc),
  };
}
