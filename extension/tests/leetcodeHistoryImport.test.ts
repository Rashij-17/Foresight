import { beforeEach, describe, expect, it, vi } from "vitest";
import { LeetCodeAdapter } from "../src/adapters/leetcodeAdapter";

describe("LeetCode history & tag resilience", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    document.head.innerHTML = "";
  });

  it("extracts topic tags from __NEXT_DATA__ when Topics accordion is collapsed", () => {
    window.history.pushState({}, "", "/problems/merge-intervals/");
    const script = document.createElement("script");
    script.id = "__NEXT_DATA__";
    script.type = "application/json";
    script.textContent = JSON.stringify({
      props: {
        pageProps: {
          question: {
            topicTags: [
              { name: "Array", slug: "array" },
              { name: "Sorting", slug: "sorting" },
            ],
          },
        },
      },
    });
    document.head.appendChild(script);

    const adapter = new LeetCodeAdapter();
    const meta = adapter.extractProblemMetadata(document);
    expect(meta.external_id).toBe("merge-intervals");
    expect(meta.tags).toEqual(["array", "sorting"]);
    window.history.pushState({}, "", "/");
  });

  it("still prefers visible DOM tag anchors when present", () => {
    window.history.pushState({}, "", "/problems/valid-parentheses/");
    document.body.innerHTML = `
      <div class="text-title-large"><a href="/problems/valid-parentheses/">20. Valid Parentheses</a></div>
      <div class="text-difficulty-easy">Easy</div>
      <a href="/tag/string/">String</a>
      <a href="/tag/stack/">Stack</a>
    `;

    const adapter = new LeetCodeAdapter();
    const meta = adapter.extractProblemMetadata(document);
    expect(meta.title).toBe("Valid Parentheses");
    expect(meta.difficulty).toBe("easy");
    expect(meta.tags).toEqual(["string", "stack"]);
    window.history.pushState({}, "", "/");
  });

  it("ignores Run Code 'Accepted' in console-result and downgrades partial testcase passes", () => {
    const adapter = new LeetCodeAdapter();

    // 1) console-result showing Accepted (from prior Run Code) must NOT be captured as AC!
    document.body.innerHTML = `<div data-e2e-locator="console-result">Accepted</div>`;
    const consoleEl = document.querySelector('[data-e2e-locator="console-result"]') as HTMLElement;
    expect(adapter.parseVerdict(consoleEl)).toBeNull();

    // 2) console-result showing Compile Error or Wrong Answer IS still captured
    consoleEl.textContent = "Wrong Answer";
    expect(adapter.parseVerdict(consoleEl)?.raw_verdict).toBe("Wrong Answer");

    // 3) submission-result with partial testcases (45 / 57) must NOT be marked Accepted!
    document.body.innerHTML = `
      <div class="submission-panel">
        <span data-e2e-locator="submission-result">Accepted</span>
        <span>45 / 57 testcases passed</span>
      </div>
    `;
    const subEl = document.querySelector('[data-e2e-locator="submission-result"]') as HTMLElement;
    const partial = adapter.parseVerdict(subEl);
    expect(partial?.raw_verdict).toBe("Wrong Answer");
    expect(partial?.passed_test_count).toBe(45);

    // 4) submission-result with ALL testcases passing (57 / 57) IS accepted!
    document.body.innerHTML = `
      <div class="submission-panel">
        <span data-e2e-locator="submission-result">Accepted</span>
        <span>57 / 57 testcases passed</span>
      </div>
    `;
    const fullEl = document.querySelector('[data-e2e-locator="submission-result"]') as HTMLElement;
    const accepted = adapter.parseVerdict(fullEl);
    expect(accepted?.raw_verdict).toBe("Accepted");
    expect(accepted?.passed_test_count).toBe(57);
  });
});
