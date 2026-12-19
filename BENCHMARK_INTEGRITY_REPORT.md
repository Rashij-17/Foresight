# Foresight — Benchmark Integrity Audit (`BENCHMARK_INTEGRITY_REPORT.md`)

**Evaluated Git Commit:** `5f3cb35b116823d19cf3a30ddd691505113f9272` (`fix/production-phase-4-validation`)  
**Audited Files:** [BENCHMARK_DATASET.json](file:///c:/Users/HP/OneDrive/Desktop/Foresight/BENCHMARK_DATASET.json), [build_benchmark_dataset.py](file:///c:/Users/HP/OneDrive/Desktop/Foresight/backend/analysis/build_benchmark_dataset.py), [evaluate_benchmark.py](file:///c:/Users/HP/OneDrive/Desktop/Foresight/backend/analysis/evaluate_benchmark.py)  
**Production Code Modified During Audit:** **None** *(strictly read-only)*

---

## 1. Executive Verdict

**`BENCHMARK_DATASET.json` is NOT a valid real-world generalization benchmark**, even though it contains zero exact raw duplicates and zero direct label leakage inside the static analyzer. Alpha-normalizing identifiers, strings, and numbers reveals that **73.3% (`110 / 150`) of the Phase 4 "holdout" split consists of identical or near-duplicate (`>= 0.85` similarity) structural templates from `dev`**.

Therefore, the Phase 4 `holdout` F1 of `0.9945` must be interpreted **strictly as regression coverage over 123 synthetic templates**, **NOT** as real-world competitive-programming accuracy.

---

## 2. Basic Hygiene Checks

| Check | Result | Assessment |
| :--- | :---: | :--- |
| Total cases / split balance | `300` (`150 dev` / `150 holdout`) | Balanced |
| Language balance | `100` C++ / `100` Python / `100` Java | Balanced |
| Unique `variant_group` values | `300 / 300` | **Misleading** — renamed clones were given separate `variant_group` strings (e.g., `py_bug_md1` vs `py_bug_md2`) |
| Exact raw string duplicates | `0` (`0` overlap between `dev` & `holdout`) | Clean on surface only |
| Multi-label cases (`>1` expected category) | **`0 / 300`** | **Gap** — multi-error solutions were omitted despite requirement |
| Ambiguous / insufficient-evidence cases | **`0 / 300`** | **Gap** — abstention on hard WA cases was untested |
| Clean cases with non-AC verdict | `0 / 120` | **Verdict confounding** — `verdict == "AC"` separates 100% of clean vs buggy cases |
| Buggy cases with AC verdict | `0 / 180` | **Verdict confounding** (see ablation below) |
| Buggy cases missing `expected_lines` | `0 / 180` | Clean |
| Clean cases with non-empty `expected_categories` | `0 / 120` | Clean |
| Direct label / ID / metadata leakage into rules | **None found** | `cpp_rules.py` and `multi_lang.py` receive only `(source_code, verdict)` |

---

## 3. Alpha-Normalized Template Leakage Analysis

After stripping comments, replacing string/char literals with `STR`, numbers with `NUM`, and non-keyword identifiers with `ID`:

| Language | Unique Bug Templates / Cases | Unique Clean Templates / Cases | Shared `dev`–`holdout` Templates | Holdout Cases With Identical `dev` Template |
| :--- | :---: | :---: | :---: | :---: |
| **C++** | `54 / 60` | `40 / 40` | `4` | **`6 / 50` (`12.0%`)** |
| **Python** | **`8 / 60`** | **`8 / 40`** | **`8`** | **`30 / 50` (`60.0%`)** |
| **Java** | **`7 / 60`** | **`8 / 40`** | **`5`** | **`24 / 50` (`48.0%`)** |
| **Total** | **`69 / 180`** | **`56 / 120`** | **`17`** | **`60 / 150` (`40.0%`)** |

- **Total unique alpha-normalized templates across all 300 cases:** **`123`** *(not 300)*.
- **Additional near-duplicate holdout cases (`SequenceMatcher >= 0.85` vs `dev`, excluding exact normalized matches):** **`50 / 150` (`33.3%`)**.
- **Combined exact-normalized + near-duplicate holdout overlap:** **`110 / 150` (`73.3%`)**.

### Root Cause in `build_benchmark_dataset.py`
- Python incorrect (`build_python_incorrect`): 6 loop generators producing 8–12 renamed copies (`f1..f12`, `grid1..grid10`, etc.), split alternating `k % 2` across `dev` and `holdout`.
- Python correct (`build_python_correct`): `for rep in range(5)` duplicating 8 snippets with `def v{rep}_`.
- Java incorrect (`build_java_incorrect`): 6–7 templates duplicated as `class S{i}`, `O{i}`, `Q{i}`, `C{i}`, `N{i}`, `Sc{i}`.
- Java correct (`build_java_correct`): `for rep in range(5)` duplicating 8 snippets as `class Ok{k}`.
- C++ correct (`build_cpp_correct`) was the **most genuinely diverse** split (`40 / 40` distinct snippets).

---

## 4. Category Imbalance & Evaluator Flaws

### Category Distribution (`BENCHMARK_DATASET.json`)
| Category | Count | Note |
| :--- | :---: | :--- |
| `COMPLEXITY` | `41` | Largest class |
| `BOUNDARY_CONDITIONS` | `32` | Well represented |
| `IMPLEMENTATION_ERROR` | `24` | Well represented |
| `INTEGER_OVERFLOW` | `22` | Well represented |
| `MEMORY_MANAGEMENT` | `22` | Well represented |
| `LOGICAL_ERROR` | `18` | Well represented |
| `INITIALIZATION` | `10` | C++ only |
| `EDGE_CASES` | `8` | Python bare `except` only |
| `RECURSION` | **`2`** | Severely underrepresented |
| `DATA_STRUCTURE_SELECTION` | **`1`** | Severely underrepresented |

### Evaluator Flaws in `evaluate_benchmark.py`
1. **Partial-match TP inflation (line 97):** `if exp_cats & pred_cats: tp += 1` counts a sample as `TP` even if extra wrong categories (`pred_cats - exp_cats`) are emitted simultaneously. Those spurious categories only appear in `by_category`, never in the sample-level confusion matrix.
2. **Line accuracy ignored:** `evaluate_benchmark.py` never checked `expected_lines` against `FindingDraft.start_line`.
3. **Subcategory / root-cause specificity ignored:** Only top-level `category_code` was verified.
4. **Abstention ambiguity:** `pred_cats == set()` is counted cleanly as `TN` on clean cases and `FN` on buggy cases, which is acceptable for binary detection, **but** no `expect_abstain` bucket existed to reward honest abstention on ambiguous WA cases.

---

## 5. Verdict-Dependence Ablation (`holdout`, `n = 150`)

Because `verdict == "AC"` perfectly separates clean vs buggy in `BENCHMARK_DATASET.json`, we ablated the verdict passed to the deterministic rules:

| Verdict Override | TP | FP | TN | FN | Precision | Recall | Binary F1 | FPR |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`ORIGINAL`** | `90` | `1` | `59` | `0` | `0.9890` | `1.0000` | `0.9945` | `1.67%` |
| **`ALL_AC`** | `74` | `1` | `59` | `16` | `0.9867` | `0.8222` | `0.8970` | `1.67%` |
| **`ALL_WA`** | `74` | `1` | `59` | `16` | `0.9867` | `0.8222` | `0.8970` | `1.67%` |
| **`ALL_TLE`** | `90` | `1` | `59` | `0` | `0.9890` | `1.0000` | `0.9945` | `1.67%` |

**Finding:** The rules do **NOT** cheat by echoing `verdict == "AC"` (`ALL_AC` still achieves `0.8970` F1 and `1.67%` FPR!). The `16`-case recall delta reflects **intentional TLE gating** on nested loops, `Scanner`, and unmemoized recursion. However, real-world submissions must never be evaluated solely on `verdict`-correlated synthetic benchmarks.

---

## 6. ML Comparison Methodology Flaw Found in Phase 4

In [PHASE_4_REPORT.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/PHASE_4_REPORT.md) and [BENCHMARK_REPORT.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/BENCHMARK_REPORT.md), **two different tasks were compared directly**:
- ML models (`DummyClassifier`, `LogisticRegression`, `LinearSVC`, `DecisionTree`, `RandomForest`) were scored using **multi-class `macro-F1`** across 11 category classes.
- The deterministic AST rule engine was scored using **binary F1**.

This invalidates a direct headline comparison (`0.8193` vs `0.9945`). Corrected **task-equivalent comparisons** (Task A Binary, Task B Single-Label Category, Task C Multi-Label) are reported in [INDEPENDENT_EVALUATION_REPORT.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/INDEPENDENT_EVALUATION_REPORT.md).

---

## 7. Recommendations

1. Retain `BENCHMARK_DATASET.json` strictly as a **fast regression suite** (never cite its `0.9945` F1 as real-world accuracy).
2. Always report **separate** metrics for: (a) synthetic template regression, (b) the frozen unseen Challenge dataset, and (c) future consented real-world submissions.
3. Require alpha-normalized de-duplication and multi-label + ambiguous buckets in all future benchmark versions.
