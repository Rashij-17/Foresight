# Foresight — Detection Coverage Matrix (`DETECTION_COVERAGE.md`)

Every rule below runs **in-process, zero-execution, zero-cost** inside Django.

| Mistake Category | Rule Code | Languages | Detection Approach | Epistemic Layer | Known Limitations |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `BOUNDARY_CONDITIONS` | `CPP_OFF_BY_ONE_LOOP` | C++ | Tree-sitter AST (`.size()`, `g[0].size()`, `vector(n)`, raw C-array `a[N]`/`a[n]`) | Inferred Root Cause | Only flags 0-based loops (`= 0`) |
| `BOUNDARY_CONDITIONS` | `CPP_OOB_INDEX` | C++ | Tree-sitter AST (constant OOB, unguarded `a[i+1]`) | Static / Inferred | Single-function scope |
| `BOUNDARY_CONDITIONS` | `CPP_BSEARCH_INFINITE_LOOP` | C++ | Tree-sitter AST (both `l=mid` w/ floor mid & `r=mid` w/ ceil mid) | Inferred Root Cause | Standard `l/lo/left`, `r/hi/right` names |
| `BOUNDARY_CONDITIONS` | `PY_RANGE_PLUS_ONE` | Python | stdlib `ast` (`range(len(x)+1)`, skips `range(1, n+1)`) | Static Finding | Does not flag custom bound vars |
| `BOUNDARY_CONDITIONS` | `JAVA_OFF_BY_ONE_BOUND` | Java | Comment/literal-stripped structural scan (`<= .length`/`.size()`) | Static Finding | Single-line loop headers |
| `INTEGER_OVERFLOW` | `CPP_INT_MUL_OVERFLOW` | C++ | Tree-sitter AST (per-function `int32` tracking, incl. `n*(n+1)`) | Inferred Root Cause | Assumes standard 32-bit `int` |
| `INTEGER_OVERFLOW` | `CPP_INT_SHIFT_OVERFLOW` | C++ | Tree-sitter AST (`1 << k` without `1LL`) | Inferred Root Cause | Safe `k < 31` constants skipped |
| `INTEGER_OVERFLOW` | `CPP_ACCUMULATE_INT_OVERFLOW` | C++ | Tree-sitter AST (`accumulate(..., 0)` in `long long` fn) | Inferred Root Cause | Single-function return-type check |
| `INTEGER_OVERFLOW` | `JAVA_INT_MUL_OVERFLOW` | Java | Per-method `int` vs `long` type tracker | Inferred Root Cause | Requires visible `int` declarations |
| `INITIALIZATION` | `CPP_UNINIT_VAR` | C++ | Tree-sitter AST (skips `cin >>`, `scanf`, prior assign) | Static Finding | Conservative single-fn flow |
| `INITIALIZATION` | `CPP_MEMSET_TRAP` | C++ | Tree-sitter AST (flags non-`0/-1/0x3f` fills) | Static Finding | — |
| `INITIALIZATION` | `CPP_SUSPICIOUS_VEC_INIT` | C++ | Tree-sitter AST (`vector(n)` + `push_back`) | Inferred Root Cause | — |
| `COMPLEXITY` | `CPP_SUSPICIOUS_NESTED_LOOP` / `REVIEW` | C++ | Tree-sitter AST (excludes const `<=64`, log steps, two-ptr) | Inferred / Opt | No constraint parsing |
| `COMPLEXITY` | `CPP_STRLEN_IN_LOOP` | C++ | Tree-sitter AST | Inferred Root Cause | — |
| `COMPLEXITY` | `CPP_SORT_INSIDE_LOOP` | C++ | Tree-sitter AST (exact callee match) | Inferred / Opt | — |
| `COMPLEXITY` | `CPP_UNMEMOIZED_RECURSION` | C++ | Tree-sitter AST (branching >= 2 without `dp`/`memo`) | Inferred Root Cause | Heuristic memo detection |
| `COMPLEXITY` | `PY_NESTED_LOOP_TLE` | Python | stdlib `ast` (skips const `range(<=64)`) | Inferred Root Cause | Triggered on `TLE` verdict |
| `COMPLEXITY` | `PY_UNMEMOIZED_RECURSION` | Python | stdlib `ast` (per-fn `>=2` self-calls w/o `@cache`) | Inferred Root Cause | Triggered on `TLE` verdict |
| `COMPLEXITY` | `JAVA_NESTED_LOOP_TLE` / `JAVA_SLOW_SCANNER` | Java | Literal-stripped structural scan | Inferred Root Cause | Triggered on `TLE` verdict |
| `DATA_STRUCTURE_SELECTION` | `CPP_LINEAR_FIND_IN_LOOP` | C++ | Tree-sitter AST (`std::find` in loop) | Inferred / Opt | — |
| `MEMORY_MANAGEMENT` | `CPP_OVERSIZED_ALLOC` | C++ | Tree-sitter AST (checks **first** size arg >= `1e8` only) | Inferred Root Cause | Skips fill values like `(n, 1e9)` |
| `MEMORY_MANAGEMENT` | `CPP_PASS_CONTAINER_BY_VALUE` | C++ | Tree-sitter AST (direct `parameter_list` only) | Optimization | Skips lambdas |
| `MEMORY_MANAGEMENT` | `JAVA_STRING_CONCAT_LOOP` | Java | Literal-stripped scan (`+= "..."` in loop) | Optimization | — |
| `IMPLEMENTATION_ERROR` | `CPP_MISSING_RETURN` | C++ | Recursive control-flow check (`if/else`, `switch/default`) | Static Finding | Conservative on complex `goto`/throws |
| `IMPLEMENTATION_ERROR` | `PY_MUTABLE_DEFAULT_ARG` | Python | stdlib `ast` | Static Finding | — |
| `IMPLEMENTATION_ERROR` | `PY_NESTED_LIST_ALIASING` | Python | stdlib `ast` (`[[0]*m]*n` & reversed) | Static Finding | — |
| `IMPLEMENTATION_ERROR` | `PY_SYNTAX_ERROR` | Python | stdlib `ast.parse` | Static Finding | — |
| `EDGE_CASES` | `PY_BARE_EXCEPT` | Python | stdlib `ast` | Static Finding | — |
| `LOGICAL_ERROR` | `CPP_ASSIGN_IN_CONDITION` | C++ | Tree-sitter AST (`if (x = k)`) | Static Finding | — |
| `LOGICAL_ERROR` | `CPP_DIV_BY_ZERO` | C++ | Tree-sitter AST (literal `/ 0`) | Static Finding | Constant `0` only |
| `LOGICAL_ERROR` | `CPP_INTEGER_DIVISION_LOSS` | C++ | Tree-sitter AST (`double r = int / int`) | Inferred Root Cause | Direct declarations |
| `LOGICAL_ERROR` | `CPP_INFINITE_LOOP_RISK` | C++ | Tree-sitter AST (`while (true)` w/o `break`/`return`/`exit`) | Inferred Root Cause | — |
| `LOGICAL_ERROR` | `JAVA_STRING_REF_EQUALITY` | Java | Comment-stripped literal regex (`"..." == var`) | Static Finding | Only literal-adjacent `==`/`!=` |
| `RECURSION` | `CPP_RECURSION_NO_BASE` | C++ | Tree-sitter AST | Inferred Root Cause | — |
| `UNKNOWN_INSUFFICIENT_EVIDENCE` | `STATIC_CLEAN_BUT_WA` / `NO_SOURCE_CODE_ATTACHED` | All | Honest abstention when no structural trap exists | Inferred (Insufficient) | Intentional anti-hallucination |
