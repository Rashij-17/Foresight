import type { ObservedVerdict, ProblemMetadata } from "../core/types";
import type { PlatformSyncAdapter } from "./base";

const SLUG_REGEX = /\/problems\/([^/?#]+)/i;
const SUB_ID_REGEX = /\/submissions\/(\d+)/i;

function slugToTitle(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function parseRuntimeMs(text: string): number | null {
  // Match e.g. "0 ms", "12 ms", "Runtime 42 ms"
  const match = text.match(/(\d+)\s*ms\b/i);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function parseMemoryKb(text: string): number | null {
  const mbMatch = text.match(/([\d.]+)\s*MB\b/i);
  if (mbMatch) {
    const mb = Number(mbMatch[1]);
    return Number.isFinite(mb) ? Math.round(mb * 1024) : null;
  }
  const kbMatch = text.match(/([\d.]+)\s*KB\b/i);
  if (kbMatch) {
    const kb = Number(kbMatch[1]);
    return Number.isFinite(kb) ? Math.round(kb) : null;
  }
  return null;
}

function parseTestcaseCounts(text: string): { passed: number | null; total: number | null } {
  const match = text.match(/(\d+)\s*\/\s*(\d+)\s*test\s*cases?\s*passed/i);
  if (!match) return { passed: null, total: null };
  const passed = Number(match[1]);
  const total = Number(match[2]);
  return {
    passed: Number.isFinite(passed) ? Math.trunc(passed) : null,
    total: Number.isFinite(total) ? Math.trunc(total) : null,
  };
}

// Match verdict strictly at the start of the result header so words like "Accepted"
// inside problem text, compiler output, or test expectations never trigger false AC.
const KNOWN_VERDICT_PATTERNS: Array<[RegExp, string]> = [
  [/^Accepted(?:\s|$|\d|Runtime|Memory|\b)/i, "Accepted"],
  [/^Wrong Answer\b/i, "Wrong Answer"],
  [/^Time Limit Exceeded\b/i, "Time Limit Exceeded"],
  [/^Memory Limit Exceeded\b/i, "Memory Limit Exceeded"],
  [/^Output Limit Exceeded\b/i, "Wrong Answer"],
  [/^Runtime Error\b/i, "Runtime Error"],
  [/^(?:Compile Error|Compilation Error)/i, "Compilation Error"],
];

function extractVerdictLabel(text: string): string | null {
  const trimmed = text.trim();
  // Ignore pending/judging/queued transient states only at the header itself
  // (never let words like "running" inside compiler error prose suppress a verdict).
  if (/^(Pending|Judging|Running|Evaluating|Queued|In Queue)\b/i.test(trimmed)) {
    return null;
  }
  for (const [pattern, label] of KNOWN_VERDICT_PATTERNS) {
    if (pattern.test(trimmed)) {
      return label;
    }
  }
  return null;
}

export class LeetCodeAdapter implements PlatformSyncAdapter {
  readonly id = "leetcode";
  readonly requiresAuthorization = false;

  private lastBridgeCode = "";
  private lastBridgeLanguage = "";
  private priorVerdictSignature = "";
  private priorSubmissionId = "";
  private sawPendingOrCleared = false;

  matchesDocument(_doc: Document, url: string): boolean {
    try {
      const parsed = new URL(url);
      const hostOk =
        parsed.hostname === "leetcode.com" || parsed.hostname === "www.leetcode.com";
      return hostOk && SLUG_REGEX.test(parsed.pathname);
    } catch {
      return false;
    }
  }

  isLiveContest(_doc: Document): boolean {
    return /\/contest\//i.test(window.location.pathname);
  }

  extractProblemMetadata(doc: Document): ProblemMetadata {
    const slugMatch = window.location.pathname.match(SLUG_REGEX);
    const externalId = slugMatch ? slugMatch[1].toLowerCase() : "";

    const titleEl =
      doc.querySelector('[data-cy="question-title"]') ||
      doc.querySelector('a[href*="/problems/"][class*="text-title"]') ||
      doc.querySelector(".text-title-large a") ||
      doc.querySelector(".text-title-large");

    const rawTitle = titleEl?.textContent?.trim() ?? "";
    const cleanTitle = rawTitle.replace(/^\d+\.\s*/, "").trim();

    let difficulty = "";
    const diffCandidates = doc.querySelectorAll(
      'div[class*="text-difficulty-"], span[class*="text-difficulty-"], div[diff]'
    );
    for (const el of Array.from(diffCandidates)) {
      const t = el.textContent?.trim().toLowerCase() ?? "";
      if (t === "easy" || t === "medium" || t === "hard") {
        difficulty = t;
        break;
      }
    }

    const tagSet = new Set<string>();
    const tagEls = doc.querySelectorAll('a[href^="/tag/"], [data-key="topics"] a');
    tagEls.forEach((el) => {
      const label = el.textContent?.trim().toLowerCase();
      if (label && label.length <= 40) tagSet.add(label);
    });

    // Fallback: inspect Next.js inline metadata JSON when Topics accordion is collapsed
    if (tagSet.size === 0) {
      const nextDataEl = doc.getElementById("__NEXT_DATA__");
      const rawJson = nextDataEl?.textContent ?? "";
      if (rawJson && rawJson.includes("topicTags")) {
        try {
          const parsed = JSON.parse(rawJson);
          const stack: unknown[] = [parsed];
          while (stack.length > 0 && tagSet.size === 0) {
            const cur = stack.pop();
            if (!cur || typeof cur !== "object") continue;
            if (Array.isArray(cur)) {
              for (const item of cur) stack.push(item);
              continue;
            }
            const obj = cur as Record<string, unknown>;
            if (Array.isArray(obj.topicTags)) {
              for (const t of obj.topicTags) {
                if (t && typeof t === "object") {
                  const name = String(
                    (t as { name?: string; slug?: string }).name ||
                      (t as { slug?: string }).slug ||
                      ""
                  )
                    .trim()
                    .toLowerCase();
                  if (name && name.length <= 40) tagSet.add(name);
                }
              }
            } else {
              for (const v of Object.values(obj)) {
                if (v && typeof v === "object") stack.push(v);
              }
            }
          }
        } catch {
          // Ignore malformed page JSON safely
        }
      }
    }

    const canonicalUrl = externalId
      ? `https://leetcode.com/problems/${externalId}/`
      : window.location.href;

    return {
      platform: "leetcode",
      external_id: externalId,
      title: cleanTitle || (externalId ? slugToTitle(externalId) : "LeetCode Problem"),
      problem_url: canonicalUrl,
      difficulty,
      tags: Array.from(tagSet).slice(0, 12),
    };
  }

  async prefetchFromBridge(timeoutMs = 400): Promise<void> {
    this.lastBridgeCode = "";
    this.lastBridgeLanguage = "";
    if (typeof window === "undefined" || typeof window.postMessage !== "function") {
      return;
    }

    const requestId = `fs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.removeEventListener("message", onMessage);
        clearTimeout(timer);
        resolve();
      };

      const onMessage = (event: MessageEvent) => {
        if (event.source !== window) return;
        const data = event.data as {
          source?: string;
          type?: string;
          requestId?: string;
          code?: string;
          language?: string;
        } | null;
        if (
          data?.source === "foresight-sync-bridge" &&
          data?.type === "MONACO_CODE_RESULT" &&
          data?.requestId === requestId
        ) {
          this.lastBridgeCode = typeof data.code === "string" ? data.code : "";
          this.lastBridgeLanguage = typeof data.language === "string" ? data.language : "";
          finish();
        }
      };

      const timer = setTimeout(finish, timeoutMs);
      window.addEventListener("message", onMessage);
      window.postMessage(
        {
          source: "foresight-sync-content",
          type: "READ_MONACO_CODE",
          requestId,
        },
        window.location.origin
      );
    });
  }

  capturePriorVerdictSignature(doc: Document): void {
    const el = this.getVerdictContainer(doc);
    const subMatch = window.location.pathname.match(SUB_ID_REGEX);
    this.priorSubmissionId = subMatch?.[1] ?? "";
    this.priorVerdictSignature = `${this.priorSubmissionId}|${(el?.textContent ?? "").trim().slice(0, 120)}`;
    this.sawPendingOrCleared = false;
  }

  getPriorSubmissionId(): string {
    return this.priorSubmissionId;
  }

  getCurrentSubmissionId(): string {
    const subMatch = window.location.pathname.match(SUB_ID_REGEX);
    return subMatch?.[1] ?? "";
  }

  async checkSubmissionViaBridge(
    submissionId: string,
    timeoutMs = 2000
  ): Promise<{ state: string; verdict?: ObservedVerdict } | null> {
    if (typeof window === "undefined" || typeof window.postMessage !== "function") {
      return null;
    }
    const requestId = `fs-chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve) => {
      let done = false;
      const finish = (val: { state: string; verdict?: ObservedVerdict } | null) => {
        if (done) return;
        done = true;
        window.removeEventListener("message", onMessage);
        clearTimeout(timer);
        resolve(val);
      };
      const onMessage = (event: MessageEvent) => {
        if (event.source !== window) return;
        const data = event.data as {
          source?: string;
          type?: string;
          requestId?: string;
          result?: {
            ok?: boolean;
            state?: string;
            external_submission_id?: string;
            raw_verdict?: string;
            passed_test_count?: number | null;
            total_test_count?: number | null;
            runtime_ms?: number | null;
            memory_kb?: number | null;
          };
        } | null;
        if (
          data?.source !== "foresight-sync-bridge" ||
          data?.type !== "SUBMISSION_STATUS_RESULT" ||
          data?.requestId !== requestId
        ) {
          return;
        }
        const r = data.result;
        if (!r?.ok) {
          finish(null);
          return;
        }
        if (r.state !== "SUCCESS") {
          finish({ state: r.state || "PENDING" });
          return;
        }
        finish({
          state: "SUCCESS",
          verdict: {
            external_submission_id: r.external_submission_id ?? submissionId,
            raw_verdict: r.raw_verdict || "Wrong Answer",
            runtime_ms: r.runtime_ms ?? null,
            memory_kb: r.memory_kb ?? null,
            passed_test_count: r.passed_test_count ?? null,
          },
        });
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      window.addEventListener("message", onMessage);
      window.postMessage(
        {
          source: "foresight-sync-content",
          type: "CHECK_SUBMISSION_STATUS",
          requestId,
          submissionId,
        },
        window.location.origin
      );
    });
  }

  resetTransientState(): void {
    this.lastBridgeCode = "";
    this.lastBridgeLanguage = "";
    this.priorVerdictSignature = "";
    this.priorSubmissionId = "";
    this.sawPendingOrCleared = false;
  }

  markVerdictContainerReplaced(): void {
    this.sawPendingOrCleared = true;
  }

  readEditorCode(doc: Document): string {
    if (this.lastBridgeCode.trim()) {
      return this.lastBridgeCode;
    }

    // Fallback: reconstruct visible Monaco DOM view-lines ordered vertically
    const linesContainer = doc.querySelector(".monaco-editor .view-lines");
    if (linesContainer) {
      const lineNodes = Array.from(linesContainer.querySelectorAll(".view-line"));
      if (lineNodes.length > 0) {
        lineNodes.sort((a, b) => {
          const topA = parseFloat((a as HTMLElement).style.top || "0");
          const topB = parseFloat((b as HTMLElement).style.top || "0");
          return topA - topB;
        });
        const joined = lineNodes
          .map((node) => (node.textContent ?? "").replace(/\u00a0/g, " "))
          .join("\n");
        if (joined.trim()) {
          return joined;
        }
      }
    }

    // Fallback: dedicated code editor textarea only (never unrelated note/testcase boxes)
    const textarea = doc.querySelector(
      "textarea[data-cy='code-area'], .CodeMirror textarea, textarea.inputarea"
    ) as HTMLTextAreaElement | null;
    return textarea?.value ?? "";
  }

  readSelectedLanguage(doc: Document): string {
    if (this.lastBridgeLanguage.trim()) {
      return this.lastBridgeLanguage;
    }
    const langBtn =
      doc.querySelector('[data-e2e-locator="lang-selector-button"]') ||
      doc.querySelector('[data-cy="lang-select"]') ||
      doc.querySelector('button[id^="headlessui-listbox-button"]') ||
      doc.querySelector('button[aria-haspopup="listbox"]');
    return langBtn?.textContent?.trim() || "cpp";
  }

  attachSubmitListener(doc: Document, onSubmit: () => void): () => void {
    const handleClick = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const btn = target.closest(
        'button[data-e2e-locator="console-run-button"], button[data-e2e-locator="console-submit-button"], button[data-cy="submit-code-btn"], button'
      ) as HTMLButtonElement | null;
      if (!btn) return;
      // Explicitly ignore Run Code clicks.
      if (btn.getAttribute("data-e2e-locator") === "console-run-button") return;
      const label = btn.textContent?.trim().toLowerCase() ?? "";
      if (label === "run" || label === "run code") return;

      const isLocatorMatch =
        btn.getAttribute("data-e2e-locator") === "console-submit-button" ||
        btn.getAttribute("data-cy") === "submit-code-btn";
      if (isLocatorMatch || label === "submit") {
        this.capturePriorVerdictSignature(doc);
        onSubmit();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        const active = doc.activeElement as HTMLElement | null;
        // Ignore Ctrl/Cmd+Enter inside unrelated inputs/notes outside the code editor.
        if (
          active &&
          (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable) &&
          !active.closest(".monaco-editor, .CodeMirror, [data-cy='code-area']")
        ) {
          return;
        }
        this.capturePriorVerdictSignature(doc);
        onSubmit();
      }
    };

    doc.addEventListener("click", handleClick, true);
    doc.addEventListener("keydown", handleKeyDown, true);
    return () => {
      doc.removeEventListener("click", handleClick, true);
      doc.removeEventListener("keydown", handleKeyDown, true);
    };
  }

  getVerdictContainer(doc: Document): HTMLElement | null {
    // Prefer dedicated submission-result container; fall back to console-result
    // (modern LeetCode renders Compile Error / right-pane results here after Submit).
    // Never fall back to document.body (prevents matching problem description prose).
    const container =
      (doc.querySelector('[data-e2e-locator="submission-result"]') as HTMLElement | null) ||
      (doc.querySelector('[data-e2e-locator="submission-detail"] [data-e2e-locator="submission-result"]') as HTMLElement | null) ||
      (doc.querySelector('[data-cy="submission-result"]') as HTMLElement | null) ||
      (doc.querySelector('[data-e2e-locator="console-result"]') as HTMLElement | null) ||
      null;
    if (!container && this.priorVerdictSignature) {
      this.sawPendingOrCleared = true;
    }
    return container;
  }

  parseVerdict(container: HTMLElement): ObservedVerdict | null {
    const dedicatedSubEl =
      container.getAttribute?.("data-e2e-locator") === "submission-result" ||
      container.getAttribute?.("data-cy") === "submission-result"
        ? container
        : (document.querySelector('[data-e2e-locator="submission-result"]') as HTMLElement | null) ||
          (document.querySelector('[data-cy="submission-result"]') as HTMLElement | null);

    const isConsoleOnly = !dedicatedSubEl;
    const resultEl =
      dedicatedSubEl ||
      (container.getAttribute?.("data-e2e-locator") === "console-result"
        ? container
        : (document.querySelector('[data-e2e-locator="console-result"]') as HTMLElement | null) ||
          container);

    // Collect context from parent panel to capture Runtime / Memory / Passed Tests alongside verdict label
    const panelEl =
      (resultEl.closest('[class*="submission"], [data-e2e-locator="submission-detail"], main') as HTMLElement | null) ||
      resultEl.parentElement ||
      resultEl;

    const headText = ((resultEl as HTMLElement).innerText || resultEl.textContent || "").trim();
    const firstLine = headText.slice(0, 120);
    const subMatch = window.location.pathname.match(SUB_ID_REGEX);
    const sig = `${subMatch?.[1] ?? ""}|${firstLine}`;

    if (!headText || /^(Pending|Judging|Running|Evaluating|Queued|In Queue)\b/i.test(firstLine)) {
      this.sawPendingOrCleared = true;
      return null;
    }

    // Avoid immediately re-capturing a stale verdict already visible before clicking Submit,
    // while still capturing a fresh verdict after it clears, transitions through Judging,
    // or navigates to a new /submissions/<id>/ URL.
    if (this.priorVerdictSignature && sig === this.priorVerdictSignature && !this.sawPendingOrCleared) {
      return null;
    }

    let rawVerdict = extractVerdictLabel(firstLine);
    if (!rawVerdict) {
      return null;
    }

    // CRITICAL: NEVER trust "Accepted" from `[data-e2e-locator="console-result"]`!
    // That container retains the previous "Run Code" sample-test result even when a
    // full Submit fails hidden test cases or constraints.
    if (isConsoleOnly && rawVerdict === "Accepted") {
      return null;
    }

    const fullText = panelEl.textContent ?? headText;
    const { passed, total } = parseTestcaseCounts(fullText);

    // Strict all-testcases-passed gate: if total > 0 and passed < total, NEVER mark Accepted!
    if (
      rawVerdict === "Accepted" &&
      total !== null &&
      total > 0 &&
      (passed === null || passed < total)
    ) {
      rawVerdict = "Wrong Answer";
    }

    return {
      external_submission_id: subMatch?.[1] ?? "",
      raw_verdict: rawVerdict,
      runtime_ms: parseRuntimeMs(fullText),
      memory_kb: parseMemoryKb(fullText),
      passed_test_count: passed,
    };
  }
}
