import { beforeEach, describe, expect, it } from "vitest";
import {
  CodeforcesAdapter,
  extractCfVerdict,
  isCodeforcesStatusPage,
  isCodeforcesSubmissionPage,
  isCodeforcesSubmitPage,
} from "../src/adapters/codeforcesAdapter";
import { normalizeCapturePayload } from "../src/core/normalizer";

describe("CodeforcesAdapter (v0.3.0)", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    window.history.pushState({}, "", "/");
  });

  it("matches submission, submit, problem, and status URLs accurately", () => {
    expect(isCodeforcesSubmissionPage("https://codeforces.com/contest/1920/submission/245678901")).toBe(true);
    expect(isCodeforcesSubmissionPage("https://codeforces.com/problemset/submission/1920/245678901")).toBe(true);
    expect(isCodeforcesSubmissionPage("https://codeforces.com/gym/104000/submission/123")).toBe(true);
    expect(isCodeforcesSubmissionPage("https://codeforces.com/profile/tourist")).toBe(false);

    expect(isCodeforcesSubmitPage("https://codeforces.com/problemset/submit")).toBe(true);
    expect(isCodeforcesSubmitPage("https://codeforces.com/contest/1920/submit/A")).toBe(true);
    expect(isCodeforcesSubmitPage("https://codeforces.com/problemset/problem/1920/A")).toBe(true);

    expect(isCodeforcesStatusPage("https://codeforces.com/contest/1920/my")).toBe(true);
    expect(isCodeforcesStatusPage("https://codeforces.com/problemset/status?my=on")).toBe(true);
  });

  it("parses final verdicts and ignores pending/running states", () => {
    expect(extractCfVerdict("In queue")).toBeNull();
    expect(extractCfVerdict("Running on test 5")).toBeNull();
    expect(extractCfVerdict("Testing")).toBeNull();

    expect(extractCfVerdict("Accepted")).toEqual({ raw_verdict: "Accepted", passed_test_count: null });
    expect(extractCfVerdict("Wrong answer on test 7")).toEqual({
      raw_verdict: "Wrong Answer",
      passed_test_count: 6,
    });
    expect(extractCfVerdict("Time limit exceeded on test 12")).toEqual({
      raw_verdict: "Time Limit Exceeded",
      passed_test_count: 11,
    });
    expect(extractCfVerdict("Compilation error")).toEqual({
      raw_verdict: "Compilation Error",
      passed_test_count: null,
    });
    expect(extractCfVerdict("Runtime error on test 3")).toEqual({
      raw_verdict: "Runtime Error",
      passed_test_count: 2,
    });
  });

  it("extracts full source code, language, metrics, and submission ID from a CF submission page", () => {
    const url = "https://codeforces.com/contest/1920/submission/245678901";
    window.history.pushState({}, "", "/contest/1920/submission/245678901");
    document.body.innerHTML = `
      <div class="datatable">
        <table>
          <tr><th>#</th><th>Author</th><th>Problem</th><th>Lang</th><th>Verdict</th><th>Time</th><th>Memory</th></tr>
          <tr>
            <td>245678901</td>
            <td><a>coder</a></td>
            <td><a href="/contest/1920/problem/A">1920A - Satisfying Constraints</a></td>
            <td>GNU C++20 (64)</td>
            <td><span>Wrong answer on test 4</span></td>
            <td>46 ms</td>
            <td>1200 KB</td>
          </tr>
        </table>
      </div>
      <pre id="program-source-text">#include &lt;iostream&gt;\nint main() { return 0; }\n</pre>
    `;

    const adapter = new CodeforcesAdapter();
    expect(adapter.matchesDocument(document, url)).toBe(true);
    expect(adapter.isLiveContest(document)).toBe(false);

    const extracted = adapter.extractSubmissionPageCapture(document, url);
    expect(extracted).not.toBeNull();
    const payload = normalizeCapturePayload(extracted!.snapshot, extracted!.verdict);
    expect(payload.platform).toBe("codeforces");
    expect(payload.external_id).toBe("1920A");
    expect(payload.external_submission_id).toBe("245678901");
    expect(payload.title).toBe("Satisfying Constraints");
    expect(payload.language).toBe("cpp");
    expect(payload.verdict).toBe("WA");
    expect(payload.runtime_ms).toBe(46);
    expect(payload.memory_kb).toBe(1200);
    expect(payload.passed_test_count).toBe(3);
    expect(payload.source_code).toContain("#include <iostream>");
  });

  it("extracts pending status row and waits when the matching row is still judging", () => {
    window.history.pushState({}, "", "/problemset/status?my=on");
    document.body.innerHTML = `
      <table class="status-frame-datatable">
        <tbody>
          <tr data-submission-id="999001">
            <td><a class="view-source">999001</a></td>
            <td>now</td>
            <td>me</td>
            <td><a href="/problemset/problem/1920/B">1920B - Summation Game</a></td>
            <td>Python 3.12</td>
            <td>Running on test 3</td>
            <td>15 ms</td>
            <td>0 KB</td>
          </tr>
          <tr data-submission-id="999000">
            <td><a class="view-source">999000</a></td>
            <td>earlier</td>
            <td>me</td>
            <td><a href="/problemset/problem/1920/B">1920B - Summation Game</a></td>
            <td>Python 3.12</td>
            <td>Accepted</td>
            <td>10 ms</td>
            <td>400 KB</td>
          </tr>
        </tbody>
      </table>
    `;
    const adapter = new CodeforcesAdapter();
    // Must wait rather than grabbing older row 999000!
    expect(adapter.extractLatestStatusRow(document, "1920B")).toBeNull();

    // Once judging finishes on row 999001, returns the fresh submission.
    const verdictCell = document.querySelector('tr[data-submission-id="999001"] td:nth-child(6)')!;
    verdictCell.textContent = "Time limit exceeded on test 9";
    const match = adapter.extractLatestStatusRow(document, "1920B");
    expect(match).not.toBeNull();
    expect(match!.verdict.external_submission_id).toBe("999001");
    expect(match!.verdict.raw_verdict).toBe("Time Limit Exceeded");
    expect(match!.verdict.passed_test_count).toBe(8);
  });

  it("reads code & language from Codeforces submit form and detects active contests", () => {
    window.history.pushState({}, "", "/contest/2000/submit/C");
    document.body.innerHTML = `
      <div id="sidebar">Contest is running</div>
      <form class="submit-form">
        <input name="contestId" value="2000" />
        <select name="submittedProblemIndex">
          <option value="C" selected>C - Numeric String Template</option>
        </select>
        <select name="programTypeId">
          <option value="89" selected>GNU G++20 13.2 (64 bit, winlibs)</option>
        </select>
        <textarea id="sourceCodeTextarea">int main(){ return 0; }</textarea>
      </form>
    `;
    const adapter = new CodeforcesAdapter();
    expect(adapter.isLiveContest(document)).toBe(true);
    expect(adapter.readEditorCode(document)).toBe("int main(){ return 0; }");
    expect(adapter.readSelectedLanguage(document)).toContain("G++20");
    const meta = adapter.extractProblemMetadata(document);
    expect(meta.external_id).toBe("2000C");
    expect(meta.title).toBe("Numeric String Template");
  });
});
