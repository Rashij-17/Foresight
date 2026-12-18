import type { ObservedVerdict, ProblemMetadata } from "../core/types";
import type { PlatformSyncAdapter } from "./base";

function parseNullableInt(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

export class LocalMockAdapter implements PlatformSyncAdapter {
  readonly id = "local_mock";
  readonly requiresAuthorization = false;

  matchesDocument(doc: Document): boolean {
    return doc.body?.dataset?.foresightMockJudge === "true";
  }

  isLiveContest(doc: Document): boolean {
    return doc.body?.dataset?.contestActive === "true";
  }

  extractProblemMetadata(doc: Document): ProblemMetadata {
    const select = doc.getElementById("mock-problem-select") as HTMLSelectElement | null;
    const option = select?.selectedOptions?.[0];
    const tagsRaw = option?.dataset?.tags ?? "";
    return {
      platform: option?.dataset?.platform || "other",
      external_id: select?.value || "",
      title: option?.textContent?.trim() || "Mock Problem",
      problem_url: option?.dataset?.url || "",
      difficulty: option?.dataset?.difficulty || "",
      tags: tagsRaw
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    };
  }

  readEditorCode(doc: Document): string {
    const editor = doc.getElementById("mock-code-editor") as HTMLTextAreaElement | null;
    return editor?.value ?? "";
  }

  readSelectedLanguage(doc: Document): string {
    const lang = doc.getElementById("mock-language-select") as HTMLSelectElement | null;
    return lang?.value ?? "cpp";
  }

  attachSubmitListener(doc: Document, onSubmit: () => void): () => void {
    const btn = doc.getElementById("mock-submit-btn");
    if (!btn) return () => {};
    const handler = () => onSubmit();
    btn.addEventListener("click", handler);
    return () => btn.removeEventListener("click", handler);
  }

  getVerdictContainer(doc: Document): HTMLElement | null {
    return doc.getElementById("mock-verdict-banner");
  }

  parseVerdict(container: HTMLElement): ObservedVerdict | null {
    const rawVerdict = container.dataset.verdict;
    if (!rawVerdict) return null;
    return {
      external_submission_id: container.dataset.submissionId || "",
      raw_verdict: rawVerdict,
      runtime_ms: parseNullableInt(container.dataset.runtimeMs),
      memory_kb: parseNullableInt(container.dataset.memoryKb),
      passed_test_count: parseNullableInt(container.dataset.passedTests),
    };
  }
}
