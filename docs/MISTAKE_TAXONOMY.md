# Foresight — Mistake Classification Engine & Taxonomy (Modules D & E)

Foresight's credibility depends on **epistemic honesty**: never presenting a static heuristic or statistical guess as a proven runtime fact.

---

## 1. Six-Layer Epistemic Separation

Every diagnostic record emitted for a submission belongs to exactly one of six layers:

| Layer Code | Layer Name | Meaning | Default Confidence | Example |
| :--- | :--- | :--- | :---: | :--- |
| **`CONFIRMED_VERDICT`** | Confirmed Platform Verdicts | Ground-truth outcome reported by the judge or user import | `1.00` (if platform-synced) | `TLE`, `WA`, `RE`, `MLE`, `CE`, `AC` |
| **`STATIC_FINDING`** | Static Analysis Findings | Verifiable structural/compiler-front-end properties observed directly in C++ AST/Cppcheck/Clang SA | `0.80–0.98` | Uninitialized local variable `ans` at line 14; missing return in non-void function |
| **`INFERRED_ROOT_CAUSE`** | Inferred Root Causes | Probabilistic causal hypothesis linking verdict + static signals + constraints | `0.40–0.85` | `32-bit int` overflow in `a * b` likely caused `WA` |
| **`USER_CONFIRMED`** | User-Confirmed Mistakes | Findings explicitly confirmed or reclassified by the learner | `1.00` | User confirms `Boundary Condition: <= vs <` on line 22 |
| **`CONCEPTUAL_GAP`** | Conceptual Knowledge Gaps | Cross-submission pattern indicating repeated difficulty in a topic/concept | `0.60–0.90` | 3 failures in DP state transition across distinct problems |
| **`OPTIMIZATION_OPPORTUNITY`** | Optimization Opportunities | Improvements flagged on `AC` or valid code without claiming failure | `0.50–0.85` | Passing `vector<int>` by value inside recursion (`AC`, high memory/time) |

---

## 2. Structured Mistake Category Taxonomy

| Category Code | Category Name | Typical Signals |
| :--- | :--- | :--- |
| **`ALGORITHM_SELECTION`** | Algorithm Selection | `TLE`/`WA` where code structure (e.g., brute-force subsets/greedy choice) conflicts with problem scale/constraints |
| **`COMPLEXITY`** | Complexity (Time / Space) | `TLE`/`MLE` or `AC` near limit with deep nested loops, unmemoized branching recursion, sorting inside loops, or oversized allocations |
| **`DATA_STRUCTURE_SELECTION`** | Data Structure Selection | Linear `std::find` / array scan inside loops on large inputs where ordered set/hash map/heap is indicated |
| **`EDGE_CASES`** | Edge Cases | `WA` with `passedTestCount > 0` combined with missing guards for `n == 0`, `n == 1`, negative values, or duplicates |
| **`LOGICAL_ERROR`** | Logical Errors | `WA` with invariant mismatch, condition inversion, or unreset state across test cases (`while(t--)`) |
| **`IMPLEMENTATION_ERROR`** | Implementation Errors | General coding bugs (shadowed variables, wrong comparator strict weak ordering, misplaced `break`) |
| **`INITIALIZATION`** | Initialization | Uninitialized primitives, `memset` misuse (non-`0`/`-1` byte values), or uninitialized DP/visited arrays between test cases |
| **`BOUNDARY_CONDITIONS`** | Boundary Conditions | Off-by-one indexing (`i <= n` on `0`-indexed vector of size `n`), binary search `l <= r` vs `l < r` mid-update infinite loops, out-of-bounds access |
| **`RECURSION`** | Recursion | Missing or unreachable base case, missing memoization check, excessive stack depth risk |
| **`INTEGER_OVERFLOW`** | Integer Overflow | 32-bit `int` multiplication (`a * b`), `1 << k` (instead of `1LL << k`), prefix sums, or `INT_MAX` arithmetic without `long long` |
| **`MEMORY_MANAGEMENT`** | Memory Management | `MLE` / `RE`, oversized static/vector allocations (`1e8+`), dangling references, vector reallocation invalidation, unnecessary large auxiliary DS |
| **`CONCEPTUAL_UNDERSTANDING`** | Conceptual Understanding | Cross-submission recurring failures on a shared concept across distinct problems |
| **`UNKNOWN_INSUFFICIENT_EVIDENCE`** | Unknown / Insufficient Evidence | Emitted when source code is missing or static signals are ambiguous—prevents fabricated diagnoses |

---

## 3. Initial C++ Static Analysis Rules (Module D)

Every finding returns a structured object:
```json
{
  "category": "INTEGER_OVERFLOW",
  "epistemic_layer": "INFERRED_ROOT_CAUSE",
  "source_tool": "dsa_rule_engine",
  "rule_code": "CPP_INT_MUL_OVERFLOW",
  "start_line": 18,
  "end_line": 18,
  "evidence": "int res = a * b; // 'a' and 'b' declared as 32-bit int",
  "explanation": "Multiplying two 32-bit signed integers overflows before assignment if |a*b| > 2.14e9.",
  "confidence": 0.78,
  "corrective_action": "Cast operands before multiplication (1LL * a * b) or declare inputs as long long."
}
```

### Target C++ Ruleset (Phase 5 MVP)

| Rule Code | Target Mistake | Analyzer Source | Conservative Guardrails |
| :--- | :--- | :--- | :--- |
| `CPP_UNINIT_VAR` | Uninitialized variables | Clang SA / Cppcheck / Tree-sitter | Distinguishes global zero-init from local uninitialized primitives |
| `CPP_OOB_INDEX` | Potential out-of-bounds access | Cppcheck / Tree-sitter | Checks `i <= vec.size()` or fixed array index exceeding static bound |
| `CPP_OFF_BY_ONE_LOOP` | Off-by-one / loop boundary | Tree-sitter AST rule | Flags `<= v.size()` or `a[i+1]` inside `i < n` without `i + 1 < n` guard |
| `CPP_INT_OVERFLOW` | Potential integer overflow | Tree-sitter AST rule | Checks `int * int`, `1 << k` (when `k >= 30` plausible), `accumulate(..., 0)` on `long long` |
| `CPP_MISSING_RETURN` | Missing return statement | Clang SA / Tree-sitter | Checks non-void control-flow paths lacking `return` |
| `CPP_SUSPICIOUS_VEC_INIT` | Suspicious vector initialization | Tree-sitter AST rule | Flags `vector<int> v(n, m)` vs `vector<vector<int>>` size swaps or large `vector` inside tight loops |
| `CPP_UNNECESSARY_AUX_DS` | Unnecessary auxiliary DS / copies | Tree-sitter AST rule | Flags pass-by-value `vector`/`string`/`map` in functions/loops (`Optimization Opportunity`) |
| `CPP_NESTED_LOOP_RISK` | Suspicious nested loops | Tree-sitter AST rule | Inspects inner bound (constant vs `log` vs `n`) and early exits; **never blindly assumes $O(n^2)$** |
| `CPP_RECURSION_NO_BASE` | Missing recursive base case | Tree-sitter AST rule | Checks self-recursive functions with no conditional `return` before recursive call |
| `CPP_INFINITE_LOOP_RISK` | Potential infinite loop | Tree-sitter / Cppcheck | Flags `while(true)` without `break`/`return`, or binary search `l = mid` without progress guard |
| `CPP_REDUNDANT_COMPUTE` | Redundant computations | Tree-sitter AST rule | Flags `strlen`/`.size()` or sorting/building prefix structures inside loops |
| `CPP_MEMSET_NON_TRIVIAL` | Initialization bug | Cppcheck / Tree-sitter | Flags `memset(arr, 1, sizeof(arr))` (byte-wise initialization trap) |

---

## 4. Complexity Estimation Policy

- Foresight computes **conservative structural complexity estimates** (`O(1)`, `O(log n)`, `O(n)`, `O(n log n)`, `O(n^2)`, `O(2^n)` or `INSUFFICIENT_EVIDENCE`).
- **Explicit Refusal Rule:** If loop bounds depend on input values not tied to `n`, amortized pointers (`while (j < n && ... ) j++` inside `for (i = 0..n)`), or complex helper calls, Foresight outputs `INSUFFICIENT_EVIDENCE` rather than fabricating $O(n^2)$.
- Problem tags are **never** used to reject a user's algorithm choice automatically; they only inform similarity and weakness context.
