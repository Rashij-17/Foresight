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
});
