export interface CategoryCoachMeta {
  plainTitle: string;
  interviewImpact: string;
  checklistTip: string;
  focusTopics: string[];
}

export const CATEGORY_COACH_MAP: Record<string, CategoryCoachMeta> = {
  BOUNDARY_CONDITIONS: {
    plainTitle: "Loop Bounds & Off-by-One Indexing",
    interviewImpact:
      "In Google/Amazon 45-min interviews, off-by-one bugs (`<=` vs `<`, `i+1` out of range, binary search mid loops) turn an optimal idea into failed edge tests.",
    checklistTip:
      "Dry-run index `0`, index `n - 1`, and size `n = 1` on paper before finalizing.",
    focusTopics: ["Arrays", "Two Pointers", "Sliding Window", "Binary Search"],
  },
  INTEGER_OVERFLOW: {
    plainTitle: "32-bit Integer Overflow",
    interviewImpact:
      "Very common trap when constraints hit `10^5`–`10^9`. Interviewers watch whether you spot `int * int` overflow or bit-shift limits without needing hints.",
    checklistTip:
      "Whenever `N >= 10^5` or values hit `10^9`, cast to `1LL * a * b` and check `1LL << k`.",
    focusTopics: ["Math & Number Theory", "Binary Search", "Dynamic Programming"],
  },
  INITIALIZATION: {
    plainTitle: "Uninitialized State & Container Setup",
    interviewImpact:
      "Garbage local variables or `memset` misuse cause non-deterministic behavior during live coding dry runs.",
    checklistTip:
      "Always initialize accumulators/flags (`= 0`, `= false`) and prefer `vector.assign(...)` over `memset`.",
    focusTopics: ["Arrays", "Dynamic Programming", "Graphs"],
  },
  EDGE_CASES: {
    plainTitle: "Missing Edge-Case Guards",
    interviewImpact:
      "Big-tech rubrics explicitly score edge-case coverage: empty input, single element, duplicates, negative numbers, and already-sorted arrays.",
    checklistTip:
      "List 4 edge inputs at the top of your whiteboard before walking through normal test cases.",
    focusTopics: ["Arrays", "Strings", "Trees", "Graphs"],
  },
  COMPLEXITY: {
    plainTitle: "Time / Space Bottleneck (TLE Risk)",
    interviewImpact:
      "Producing an `O(N^2)` nested loop, inner `sort`, or unmemoized recursion when `N = 10^5` usually fails the optimality bar.",
    checklistTip:
      "State `N` constraints aloud first; if `N > 5000`, avoid `O(N^2)` loops or repeated sorting inside loops.",
    focusTopics: ["Hashing", "Two Pointers", "Sorting & Greedy", "Dynamic Programming"],
  },
  ALGORITHM_SELECTION: {
    plainTitle: "Wrong Algorithmic Approach",
    interviewImpact:
      "Jumping into code with Greedy when Dynamic Programming, BFS/DFS, or Binary Search on Answer is required wastes critical interview minutes.",
    checklistTip:
      "Test your greedy/approach against a small counterexample before writing code.",
    focusTopics: ["Dynamic Programming", "Graphs", "Sorting & Greedy", "Binary Search"],
  },
  DATA_STRUCTURE_SELECTION: {
    plainTitle: "Suboptimal Data Structure Choice",
    interviewImpact:
      "Using linear scans instead of a Hash Map, Heap, Monotonic Stack, or Queue costs asymptotic speed and cleaner code signal.",
    checklistTip:
      "Ask: do I need fast lookup (`unordered_map`), sorted/top-K (`priority_queue`), or recent min/max (`deque/stack`)?",
    focusTopics: ["Hashing", "Heaps", "Stacks", "Queues"],
  },
  RECURSION: {
    plainTitle: "Recursion Base Case & Stack Overflow",
    interviewImpact:
      "Tree, Graph DFS, and Backtracking interview questions break immediately if base cases or visited guards are missing or out of order.",
    checklistTip:
      "Write base cases as lines 1–2 of your recursive function before making any recursive calls.",
    focusTopics: ["Recursion", "Trees", "Backtracking", "Graphs"],
  },
  MEMORY_MANAGEMENT: {
    plainTitle: "Heavy Copies & Memory Overhead",
    interviewImpact:
      "Passing large `vector`/`string` parameters by value inside DFS/DP functions triggers hidden `O(N)` copies and TLE/MLE.",
    checklistTip:
      "Pass read-only containers by `const &` and mutable DP/graph tables by `&`.",
    focusTopics: ["Graphs", "Dynamic Programming", "Strings"],
  },
  IMPLEMENTATION_ERROR: {
    plainTitle: "Missing Return or Control-Flow Slip",
    interviewImpact:
      "Leaving a branch without a `return` on a non-void helper triggers undefined behavior in C++ interviews.",
    checklistTip:
      "Ensure every `if/else` path and the end of non-void helpers explicitly returns a value.",
    focusTopics: ["Binary Search", "Recursion", "Trees"],
  },
  LOGICAL_ERROR: {
    plainTitle: "State Update or Invariant Bug",
    interviewImpact:
      "Loop progress or state transitions drift from the intended invariant mid-problem.",
    checklistTip:
      "Trace one tricky iteration step-by-step updating every variable on screen.",
    focusTopics: ["Two Pointers", "Sliding Window", "Dynamic Programming"],
  },
  CONCEPTUAL_UNDERSTANDING: {
    plainTitle: "Core Concept Review Needed",
    interviewImpact:
      "Underlying pattern recognition is shaky—drilling foundations before timed mocks pays off fastest.",
    checklistTip:
      "Review 2 medium-easy foundational problems in this topic without a timer first.",
    focusTopics: ["Recursion", "Dynamic Programming", "Graphs"],
  },
};

export function getCategoryCoach(categoryCode: string, fallbackName: string): CategoryCoachMeta {
  return (
    CATEGORY_COACH_MAP[categoryCode] ?? {
      plainTitle: fallbackName,
      interviewImpact:
        "Reviewing past failures on this pattern helps prevent repeat slips in timed coding rounds.",
      checklistTip: "Re-read your failing test cases and add a quick pre-submit check.",
      focusTopics: [],
    }
  );
}
