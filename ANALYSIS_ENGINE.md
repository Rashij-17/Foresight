# Foresight — Analysis Engine Architecture (`ANALYSIS_ENGINE.md`)

Zero-execution, deterministic static intelligence engine supporting **C++** (`tree-sitter-cpp`), **Python** (stdlib `ast`), and **Java** (comment-stripped, literal-safe, type-aware structural scan). Zero paid APIs, zero `eval`/`exec`/compilation of untrusted user code.

---

## 1. End-to-End Intelligence Pipeline

```mermaid
flowchart LR
    Sub["Captured Submission\n(code + verdict + telemetry)"] --> Gate{"Contest Lockout?"}
    Gate -- Yes --> StoreOnly["Record Metadata Only\n(skip analysis)"]
    Gate -- No --> Engine["Language Static Pipeline\n(C++ AST / Py AST / Java Rules)"]
    Engine --> Layers["6-Layer Epistemic Classification\n(Confirmed vs Static vs Inferred vs Opt)"]
    Layers --> FP["Fingerprinting & Memory\n(cross-attempt recurrence, overrides preserved)"]
    FP --> Evo["Evolution Diff\n(C++ / Python / Java)"]
    FP --> KM["Knowledge Map\n(Bayesian smoothing, dedup, decay)"]
    KM --> Rev["SM-2 Revision Scheduler\n(re-opens mastered on relapse)"]
    FP --> Rec["Recommendation Engine\n(composite score + DAG + due revisions)"]
    KM --> Rec
    Rev --> Rec
```

---

## 2. Six-Layer Epistemic Separation

| Layer | Meaning | Example |
| :--- | :--- | :--- |
| `CONFIRMED_VERDICT` | Objective judge outcome (confidence `1.0`) | `VERDICT_WA`, `VERDICT_TLE`, `VERDICT_MLE`, `VERDICT_RE`, `VERDICT_CE` |
| `STATIC_FINDING` | Direct structural defect in parsed code | `CPP_DIV_BY_ZERO`, `CPP_MISSING_RETURN`, `PY_MUTABLE_DEFAULT_ARG`, `PY_NESTED_LIST_ALIASING`, `JAVA_STRING_REF_EQUALITY` |
| `INFERRED_ROOT_CAUSE` | Plausible defect conditioned on verdict/context | `CPP_OFF_BY_ONE_LOOP`, `CPP_INT_MUL_OVERFLOW`, `JAVA_INT_MUL_OVERFLOW`, `PY_UNMEMOIZED_RECURSION` |
| `OPTIMIZATION_OPPORTUNITY` | Valid-but-potentially-suboptimal pattern | `CPP_PASS_CONTAINER_BY_VALUE`, `JAVA_STRING_CONCAT_LOOP` |
| `USER_CONFIRMED` | Developer confirmed/reclassified finding | Overrides inferred layer |
| `CONCEPTUAL_GAP` | Aggregated weak concept across ≥3 problems | Linked in Knowledge Map |

When static rules find no matching trap on a failed submission, Foresight **abstains honestly** (`UNKNOWN_INSUFFICIENT_EVIDENCE` / `STATIC_CLEAN_BUT_WA`) instead of fabricating a root cause.

---

## 3. Core Algorithms & Phase 4 Fixes

### C++ (`backend/analysis/engine/cpp_rules.py`, Tree-sitter AST)
- **Per-function scoping:** `zero_indexed_vectors`, `array_sizes`, `array_size_exprs`, and `fn_int32` are scoped strictly per `function_definition`.
- **Raw & dynamic boundaries:** Detects `<= .size()`, `<= g[0].size()`, `i <= n` on `vector(n)`, `i <= N` / `i <= n` on raw C-arrays (`int a[5]`), constant OOB `a[5]`, unguarded `a[i+1]`, and both symmetric binary-search stagnation bugs (`l = mid` w/ floor mid and `r = mid` w/ ceil mid).
- **Control-flow-aware returns:** `_stmt_definitely_returns()` walks `if/else` and `switch/default` branches recursively (fixes valid branch false positives).
- **Exact size checks:** `CPP_OVERSIZED_ALLOC` inspects only the **first** constructor arg (`vector<T> v(SIZE, ...)`), never fill values like `vector<int> dist(n, 1e9)`.
- **Direct parameter inspection:** `CPP_PASS_CONTAINER_BY_VALUE` checks only the function's direct `parameter_list` (ignoring nested lambdas).
- **Added AST rules:** `CPP_ASSIGN_IN_CONDITION`, `CPP_DIV_BY_ZERO`, `CPP_INTEGER_DIVISION_LOSS`.
- **Initialization:** Recognizes both `cin >> v` and `scanf(..., &v)`.
- **Sort detection:** Checks exact AST callee name (`sort`, `std::sort`, `stable_sort`), never substring matching `my_sort`.

### Python (`backend/analysis/engine/multi_lang.py`, stdlib `ast`)
- **Per-function state isolation:** `fn_has_recursion`, `fn_has_memo`, and `fn_self_calls` reset cleanly per function node.
- **New AST rule:** `PY_NESTED_LIST_ALIASING` detects `[[0] * m] * n` and `n * [[0] * m]`.
- **Context-aware range rule:** `PY_RANGE_PLUS_ONE` flags `range(len(seq) + 1)` / `range(0, len(seq) + 1)` while ignoring valid `range(1, n + 1)`.
- **Constant-bounded inner loops:** Excluded from `max_depth` complexity inflation (e.g. `range(26)`).
- **Safety:** Size cap raises `UntrustedCodeValidationError` cleanly (caught by `analyze_submission`).

### Java (`backend/analysis/engine/multi_lang.py`)
- **Comment stripping (1:1 line numbers):** `_strip_java_comments_preserve_lines()` strips `/* ... */` and `// ...` while preserving string literals and line indices.
- **Literal-safe brace & operator scans:** `_strip_java_literals()` prevents false brace drift and false `==` hits on `char` literals or `s.equals("a") && x == 1`.
- **Per-method type tracking:** `JAVA_INT_MUL_OVERFLOW` distinguishes `int * int` from `long * long` and `(long) a * b`.

### Fingerprinting & Evolution
- **Fingerprinting (`analysis/fingerprinting.py`):** True mean confidence (not `max`), strict concept overlap for AC clean streaks (untagged AC never boosts unrelated streaks), language-appropriate tokenization for Python/Java snippets, and preserved user overrides (`is_dismissed`, `user_note`, `manual_revision_marked`) across rebuilds.
- **Evolution (`submissions/evolution.py`):** Now analyzes **C++, Python, and Java**, keys findings by `(category.code, rule_code, start_line)` so duplicate findings don't collide, and exposes `diff_truncated: bool`.

---

## 4. Safety Limits & Known Limitations
- **Input caps:** `100 KB` UTF-8 and `5,000` lines per submission.
- **Zero execution:** User code is never compiled, executed, or passed to `eval`/`exec`.
- **Remaining limitations:** Java lacks a full grammar AST (only bounded structural scan); interprocedural/aliasing/data-flow analysis across multiple helper functions is out of scope for free-tier latency; `cppcheck`/`clang++` require the optional Docker image.
