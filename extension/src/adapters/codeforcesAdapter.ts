import type { CodeSnapshot, ObservedVerdict, ProblemMetadata } from "../core/types";
import type { PlatformSyncAdapter } from "./base";

const CF_SUBMISSION_RE = /\/(?:contest|gym)\/(\d+)\/submission\/(\d+)/i;
const CF_PROBLEMSET_SUB_RE = /\/problemset\/submission\/(\d+)\/(\d+)/i;
const CF_CONTEST_PROBLEM_RE = /\/(?:contest|gym)\/(\d+)\/problem\/([A-Za-z0-9]+)/i;
const CF_PROBLEMSET_PROBLEM_RE = /\/problemset\/problem\/(\d+)\/([A-Za-z0-9]+)/i;
const CF_CONTEST_SUBMIT_RE = /\/(?:contest|gym)\/(\d+)\/submit(?:\/([A-Za-z0-9]+))?/i;
const CF_PROBLEMSET_SUBMIT_RE = /\/problemset\/submit(?:\/(\d+)\/([A-Za-z0-9]+))?/i;
const CF_STATUS_RE = /\/(?:contest\/\d+\/(?:my|status)|gym\/\d+\/(?:my|status)|problemset\/status)/i;

const CF_VERDICT_PATTERNS: Array<[RegExp, string]> = [
  [/\bAccepted\b|\bOK\b/i, "Accepted"],
  [/\bWrong answer\b/i, "Wrong Answer"],
  [/\bTime limit exceeded\b/i, "Time Limit Exceeded"],
  [/\bMemory limit exceeded\b/i, "Memory Limit Exceeded"],
  [/\bRuntime error\b/i, "Runtime Error"],
  [/\bCompilation error\b/i, "Compilation Error"],
  [/\bIdleness limit exceeded\b/i, "Time Limit Exceeded"],
  [/\bHacked\b|\bChallenged\b/i, "Wrong Answer"],
  [/\bPartial\b/i, "PARTIAL"],
];

export function isCodeforcesSubmissionPage(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      (u.hostname === "codeforces.com" || u.hostname === "www.codeforces.com") &&
      (CF_SUBMISSION_RE.test(u.pathname) || CF_PROBLEMSET_SUB_RE.test(u.pathname))
    );
  } catch {
    return false;
  }
}

export function isCodeforcesStatusPage(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      (u.hostname === "codeforces.com" || u.hostname === "www.codeforces.com") &&
      CF_STATUS_RE.test(u.pathname)
    );
  } catch {
    return false;
  }
}

export function isCodeforcesSubmitPage(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.hostname !== "codeforces.com" && u.hostname !== "www.codeforces.com") return false;
    return (
      CF_CONTEST_SUBMIT_RE.test(u.pathname) ||
      CF_PROBLEMSET_SUBMIT_RE.test(u.pathname) ||
      CF_CONTEST_PROBLEM_RE.test(u.pathname) ||
      CF_PROBLEMSET_PROBLEM_RE.test(u.pathname)
    );
  } catch {
    return false;
  }
}

export function extractCfVerdict(text: string): { raw_verdict: string; passed_test_count: number | null } | null {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  if (/\b(In queue|Running|Judgement|Judging|Pending|Testing)\b/i.test(clean)) {
    return null;
  }

  let matched: string | null = null;
  for (const [pattern, label] of CF_VERDICT_PATTERNS) {
    if (pattern.test(clean)) {
      matched = label;
      break;
    }
  }
  if (!matched) return null;

  let passed: number | null = null;
  const onTestMatch = clean.match(/\bon test\s+(\d+)\b/i);
  if (onTestMatch) {
    const n = Number(onTestMatch[1]);
    if (Number.isFinite(n) && n >= 1) passed = Math.max(0, n - 1);
  }
  return { raw_verdict: matched, passed_test_count: passed };
}

function parseCfTimeMs(text: string): number | null {
  const m = text.match(/(\d+)\s*ms\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function parseCfMemoryKb(text: string): number | null {
  const kb = text.match(/(\d+)\s*KB\b/i);
  if (kb) return Math.trunc(Number(kb[1]));
  const mb = text.match(/([\d.]+)\s*MB\b/i);
  if (mb) return Math.round(Number(mb[1]) * 1024);
  return null;
}

function cleanCfSource(raw: string): string {
  // Codeforces <pre id="program-source-text"> often includes CRLF line endings.
  return raw.replace(/\r\n/g, "\n").replace(/\u00a0/g, " ");
}

function parseContestAndIndexFromText(
  problemText: string,
  problemHref: string,
  fallbackContestId = ""
): { externalId: string; title: string; canonicalUrl: string } {
  const clean = problemText.replace(/\s+/g, " ").trim();
  const hrefMatch =
    problemHref.match(/\/(?:contest|gym)\/(\d+)\/problem\/([A-Za-z0-9]+)/i) ||
    problemHref.match(/\/problemset\/problem\/(\d+)\/([A-Za-z0-9]+)/i);
  const contestId = hrefMatch?.[1] || fallbackContestId;
  const indexMatch = hrefMatch?.[2] || clean.match(/^([A-Za-z]\d?)\s*[-.]/)?.[1] || "";
  const externalId = contestId && indexMatch ? `${contestId}${indexMatch.toUpperCase()}` : clean;
  const title = clean.replace(/^[A-Za-z0-9]+\s*[-.]\s*/, "").trim() || externalId || "Codeforces Problem";
  const canonicalUrl =
    contestId && indexMatch
      ? `https://codeforces.com/contest/${contestId}/problem/${indexMatch.toUpperCase()}`
      : problemHref || "";
  return { externalId, title, canonicalUrl };
}

export class CodeforcesAdapter implements PlatformSyncAdapter {
  readonly id = "codeforces";
  readonly requiresAuthorization = false;

  matchesDocument(_doc: Document, url: string): boolean {
    return (
      isCodeforcesSubmissionPage(url) ||
      isCodeforcesSubmitPage(url) ||
      isCodeforcesStatusPage(url)
    );
  }

  isLiveContest(doc: Document): boolean {
    // Detect active contest countdown widget ("Contest is running") rather than marking all past /contest/ URLs live!
    const sidebarText = doc.querySelector("#sidebar")?.textContent ?? "";
    return /Contest is running|Before end|Time left/i.test(sidebarText);
  }

  extractProblemMetadata(doc: Document): ProblemMetadata {
    const path = window.location.pathname;
    const subMatch = path.match(CF_SUBMISSION_RE) || path.match(CF_PROBLEMSET_SUB_RE);
    if (subMatch) {
      const contestId = subMatch[1];
      const infoLink = doc.querySelector(
        '.datatable a[href*="/problem/"], table.status-frame-datatable a[href*="/problem/"]'
      ) as HTMLAnchorElement | null;
      const parsed = parseContestAndIndexFromText(
        infoLink?.textContent ?? "",
        infoLink?.href ?? "",
        contestId
      );
      return {
        platform: "codeforces",
        external_id: parsed.externalId,
        title: parsed.title,
        problem_url: parsed.canonicalUrl,
        difficulty: "",
        tags: [],
      };
    }

    // Problem or submit page
    const pMatch = path.match(CF_CONTEST_PROBLEM_RE) || path.match(CF_PROBLEMSET_PROBLEM_RE);
    const sMatch = path.match(CF_CONTEST_SUBMIT_RE) || path.match(CF_PROBLEMSET_SUBMIT_RE);
    const contestIdInput = doc.querySelector(
      'input[name="contestId"], input[name="submittedProblemCode"]'
    ) as HTMLInputElement | null;
    const idxSelect = doc.querySelector(
      'select[name="submittedProblemIndex"]'
    ) as HTMLSelectElement | null;
    const problemCodeInput = doc.querySelector(
      'input[name="submittedProblemCode"]'
    ) as HTMLInputElement | null;

    let contestId = pMatch?.[1] || (sMatch && sMatch[1]) || "";
    let index = pMatch?.[2] || (sMatch && sMatch[2]) || "";

    if (!index && idxSelect?.value) {
      index = idxSelect.value.trim();
    }
    if ((!contestId || !index) && problemCodeInput?.value) {
      const cm = problemCodeInput.value.trim().match(/^(\d+)([A-Za-z]\d?)$/);
      if (cm) {
        contestId = cm[1];
        index = cm[2];
      }
    }
    if (!contestId && contestIdInput?.value && /^\d+$/.test(contestIdInput.value.trim())) {
      contestId = contestIdInput.value.trim();
    }

    const headerTitle =
      doc.querySelector(".problem-statement .header .title")?.textContent?.trim() ?? "";
    const selectedOptionText = idxSelect?.selectedOptions?.[0]?.textContent?.trim() ?? "";
    const extId = contestId && index ? `${contestId}${index.toUpperCase()}` : index.toUpperCase();
    const rawTitle = headerTitle || selectedOptionText || extId || "Codeforces Problem";
    const cleanTitle = rawTitle.replace(/^[A-Za-z0-9]+\s*[-.]\s*/, "").trim() || extId;
    const canonicalUrl =
      contestId && index
        ? `https://codeforces.com/contest/${contestId}/problem/${index.toUpperCase()}`
        : window.location.href;

    const tags = Array.from(doc.querySelectorAll(".tag-box"))
      .map((el) => (el.textContent ?? "").trim())
      .filter((t) => t && !t.startsWith("*"))
      .slice(0, 12);
    const diffTag = Array.from(doc.querySelectorAll(".tag-box"))
      .map((el) => (el.textContent ?? "").trim())
      .find((t) => /^\*\d+$/.test(t));

    return {
      platform: "codeforces",
      external_id: extId,
      title: cleanTitle,
      problem_url: canonicalUrl,
      difficulty: diffTag ? diffTag.slice(1) : "",
      tags,
    };
  }

  readEditorCode(doc: Document): string {
    // 1. Submission view page source block
    const pre = doc.querySelector("#program-source-text") as HTMLElement | null;
    if (pre) {
      const code = cleanCfSource(pre.innerText || pre.textContent || "");
      if (code.trim()) return code;
    }

    // 2. Submit form / quick-submit textarea (always mirrors Ace editor on Codeforces!)
    const textarea = doc.querySelector(
      '#sourceCodeTextarea, textarea[name="source"]'
    ) as HTMLTextAreaElement | null;
    if (textarea?.value?.trim()) {
      return cleanCfSource(textarea.value);
    }

    // 3. Fallback visible Ace lines if textarea was empty
    const aceLines = Array.from(doc.querySelectorAll(".ace_line"));
    if (aceLines.length > 0) {
      return cleanCfSource(aceLines.map((el) => el.textContent ?? "").join("\n"));
    }
    return "";
  }

  readSelectedLanguage(doc: Document, url = window.location.href): string {
    // 1. Submission view table row language cell (4th td in status-frame-datatable / datatable)
    if (isCodeforcesSubmissionPage(url)) {
      const rows = doc.querySelectorAll(".datatable table tr");
      if (rows.length >= 2) {
        const cells = rows[1].querySelectorAll("td");
        if (cells.length >= 4) {
          const lang = (cells[3].textContent ?? "").trim();
          if (lang) return lang;
        }
      }
    }

    // 2. Submit form language <select>
    const sel = doc.querySelector('select[name="programTypeId"]') as HTMLSelectElement | null;
    const label = sel?.selectedOptions?.[0]?.textContent?.trim();
    return label || "cpp";
  }

  attachSubmitListener(doc: Document, onSubmit: () => void): () => void {
    const handleSubmit = (event: Event) => {
      const form = event.target as HTMLFormElement | null;
      if (!form) return;
      if (form.classList?.contains("submit-form") || form.querySelector?.('#sourceCodeTextarea, textarea[name="source"], select[name="programTypeId"]')) {
        onSubmit();
      }
    };
    const handleClick = (event: Event) => {
      const target = event.target as HTMLElement | null;
      const btn = target?.closest('input[type="submit"], button[type="submit"]') as HTMLElement | null;
      if (!btn) return;
      const form = btn.closest("form");
      if (form && (form.classList?.contains("submit-form") || form.querySelector?.('#sourceCodeTextarea, textarea[name="source"]'))) {
        onSubmit();
      }
    };
    doc.addEventListener("submit", handleSubmit, true);
    doc.addEventListener("click", handleClick, true);
    return () => {
      doc.removeEventListener("submit", handleSubmit, true);
      doc.removeEventListener("click", handleClick, true);
    };
  }

  getVerdictContainer(doc: Document, url = window.location.href): HTMLElement | null {
    if (isCodeforcesSubmissionPage(url)) {
      return (
        (doc.querySelector(".datatable table tr:nth-child(2)") as HTMLElement | null) ||
        (doc.querySelector(".datatable table") as HTMLElement | null)
      );
    }
    if (isCodeforcesStatusPage(url)) {
      return (
        (doc.querySelector("table.status-frame-datatable tr[data-submission-id]") as HTMLElement | null) ||
        (doc.querySelector("table.status-frame-datatable tbody") as HTMLElement | null)
      );
    }
    return null;
  }

  parseVerdict(container: HTMLElement): ObservedVerdict | null {
    const subMatch =
      window.location.pathname.match(CF_SUBMISSION_RE) ||
      window.location.pathname.match(CF_PROBLEMSET_SUB_RE);
    const rowText = (container.textContent ?? "").replace(/\s+/g, " ").trim();
    const verdictInfo = extractCfVerdict(rowText);
    if (!verdictInfo) return null;

    const subId =
      subMatch?.[2] ||
      container.getAttribute?.("data-submission-id") ||
      container.querySelector?.("a.view-source")?.textContent?.trim() ||
      "";

    return {
      external_submission_id: subId,
      raw_verdict: verdictInfo.raw_verdict,
      runtime_ms: parseCfTimeMs(rowText),
      memory_kb: parseCfMemoryKb(rowText),
      passed_test_count: verdictInfo.passed_test_count,
    };
  }

  /** Build a complete snapshot + verdict directly from a Codeforces submission view page. */
  extractSubmissionPageCapture(doc: Document, url: string): {
    snapshot: CodeSnapshot;
    verdict: ObservedVerdict;
  } | null {
    if (!isCodeforcesSubmissionPage(url)) return null;
    const code = this.readEditorCode(doc);
    if (!code.trim()) return null;

    const row = this.getVerdictContainer(doc, url);
    if (!row) return null;
    const verdict = this.parseVerdict(row);
    if (!verdict) return null;

    const snapshot: CodeSnapshot = {
      client_submission_uuid:
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `fs-cf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      source_code: code,
      raw_language: this.readSelectedLanguage(doc, url),
      captured_at: new Date().toISOString(),
      problem: this.extractProblemMetadata(doc),
      is_contest_submission: this.isLiveContest(doc),
    };
    return { snapshot, verdict };
  }

  /** Parse the latest matching submission row from Codeforces status page (`.../my` or `.../status`). */
  extractLatestStatusRow(doc: Document, expectedProblemId?: string): {
    verdict: ObservedVerdict;
    rowEl: HTMLElement;
    problemId: string;
    title: string;
  } | null {
    const rows = Array.from(
      doc.querySelectorAll("table.status-frame-datatable tr[data-submission-id]")
    ) as HTMLElement[];
    if (rows.length === 0) return null;

    for (const row of rows.slice(0, 5)) {
      const cells = row.querySelectorAll("td");
      const problemLink =
        (cells[3]?.querySelector('a[href*="/problem/"]') as HTMLAnchorElement | null) ||
        (row.querySelector('a[href*="/problem/"]') as HTMLAnchorElement | null);
      const parsedProb = parseContestAndIndexFromText(
        problemLink?.textContent ?? "",
        problemLink?.href ?? ""
      );
      if (
        expectedProblemId &&
        parsedProb.externalId &&
        parsedProb.externalId.toUpperCase() !== expectedProblemId.toUpperCase()
      ) {
        continue;
      }
      const verdict = this.parseVerdict(row);
      if (!verdict) {
        // Matching row is still judging/queued; stop so caller waits for it instead of grabbing an older row!
        return null;
      }
      return {
        verdict,
        rowEl: row,
        problemId: parsedProb.externalId,
        title: parsedProb.title,
      };
    }
    return null;
  }
}
