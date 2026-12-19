import type {
  CodeSnapshot,
  NormalizedCapturePayload,
  NormalizedLanguage,
  NormalizedVerdict,
  ObservedVerdict,
} from "./types";

const VERDICT_MAP: Record<string, NormalizedVerdict> = {
  AC: "AC",
  ACCEPTED: "AC",
  OK: "AC",
  WA: "WA",
  "WRONG ANSWER": "WA",
  WRONG_ANSWER: "WA",
  TLE: "TLE",
  "TIME LIMIT EXCEEDED": "TLE",
  TIME_LIMIT_EXCEEDED: "TLE",
  MLE: "MLE",
  "MEMORY LIMIT EXCEEDED": "MLE",
  MEMORY_LIMIT_EXCEEDED: "MLE",
  RE: "RE",
  "RUNTIME ERROR": "RE",
  RUNTIME_ERROR: "RE",
  CE: "CE",
  "COMPILE ERROR": "CE",
  "COMPILATION ERROR": "CE",
  COMPILATION_ERROR: "CE",
  PARTIAL: "PARTIAL",
};

export function normalizeLanguage(raw: string): NormalizedLanguage {
  const low = (raw || "").toLowerCase();
  if (low.includes("cpp") || low.includes("c++") || low.includes("g++")) return "cpp";
  if (low.includes("python") || low.includes("pypy")) return "python";
  if (low.includes("java") && !low.includes("javascript")) return "java";
  if (low.includes("javascript") || low.includes("typescript")) return "javascript";
  return "other";
}

export function normalizeVerdict(raw: string): NormalizedVerdict {
  const key = (raw || "").trim().toUpperCase();
  return VERDICT_MAP[key] ?? "UNKNOWN";
}

export function normalizeCapturePayload(
  snapshot: CodeSnapshot,
  verdict: ObservedVerdict
): NormalizedCapturePayload {
  return {
    client_submission_uuid: snapshot.client_submission_uuid,
    import_source: "browser_extension",
    platform: snapshot.problem.platform || "other",
    external_id: snapshot.problem.external_id || "",
    title: snapshot.problem.title || snapshot.problem.external_id || "Untitled Problem",
    problem_url: snapshot.problem.problem_url || "",
    difficulty: snapshot.problem.difficulty || "",
    tags: snapshot.problem.tags ?? [],
    language: normalizeLanguage(snapshot.raw_language),
    verdict: normalizeVerdict(verdict.raw_verdict),
    runtime_ms: verdict.runtime_ms,
    memory_kb: verdict.memory_kb,
    passed_test_count: verdict.passed_test_count,
    external_submission_id: verdict.external_submission_id || "",
    is_contest_submission: snapshot.is_contest_submission,
    source_code: snapshot.source_code,
    submitted_at: snapshot.captured_at,
    auto_analyze: !snapshot.is_contest_submission,
  };
}
