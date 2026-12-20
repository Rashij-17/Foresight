# Foresight — 300-Case Benchmark Evaluation Report (`BENCHMARK_REPORT.md`)

**Dataset:** [BENCHMARK_DATASET.json](file:///c:/Users/HP/OneDrive/Desktop/Foresight/BENCHMARK_DATASET.json) (reproducible generator: `backend/analysis/build_benchmark_dataset.py`)  
**Evaluator:** `backend/analysis/evaluate_benchmark.py`  
**Total Cases:** **300** (`60` buggy + `40` clean per language across C++, Python, Java)  
**Split:** **150 `dev` / 150 `holdout`** (grouped by `variant_group` to avoid split leakage). Detection rules were fixed using compiler/AST semantics and `dev` observations only — **never tuned to `holdout`**.

> **Honesty notice:** This is a deterministic **synthetic** benchmark covering documented trap classes and hard negatives (not private user submissions or an exhaustive wild corpus). Wild competitive-programming recall will be lower for problem-specific logical errors, where Foresight abstains honestly (`UNKNOWN_INSUFFICIENT_EVIDENCE`).

---

## 1. Before vs. After — Untouched Held-Out Split (`n = 150`)

| Metric | BEFORE (`holdout`) | AFTER (`holdout`) | Change |
| :--- | :---: | :---: | :---: |
| **True Positives (TP)** | `80` | **`90`** | **+10** |
| **False Positives (FP)** | `14` | **`1`** | **−13** |
| **True Negatives (TN)** | `46` | **`59`** | **+13** |
| **False Negatives (FN)** | `10` | **`0`** | **−10** |
| **Precision** | `0.8511` | **`0.9890`** | **+0.1379** |
| **Recall** | `0.8889` | **`1.0000`** | **+0.1111** |
| **F1-Score** | `0.8696` | **`0.9945`** | **+0.1249** |
| **False Positive Rate (FPR)** | **`23.33%`** | **`1.67%`** | **−21.66 pts** |
| **False Negative Rate (FNR)** | `11.11%` | **`0.00%`** | **−11.11 pts** |
| **Detection Coverage** | `63.33%` | `60.67%` | Cleaner abstention on clean code |
| **Abstention Rate** | `36.67%` | `39.33%` | Clean solutions properly silent |
| **Avg Latency** | `0.393 ms` | **`0.419 ms`** | `< 0.5 ms / submission` |
| **P95 Latency** | `1.293 ms` | **`1.398 ms`** | `< 1.5 ms / submission` |

### Before vs. After — Dev Split (`n = 150`)

| Metric | BEFORE (`dev`) | AFTER (`dev`) | Change |
| :--- | :---: | :---: | :---: |
| TP / FP / TN / FN | `81 / 17 / 43 / 9` | **`90 / 0 / 60 / 0`** | −17 FP, −9 FN |
| Precision / Recall / F1 | `0.8265 / 0.9000 / 0.8617` | **`1.0000 / 1.0000 / 1.0000`** | +0.1383 F1 |
| FPR | `28.33%` | **`0.00%`** | −28.33 pts |

---

## 2. Per-Language Breakdown (`holdout`, `n = 50` each)

| Language | TP | FP | TN | FN | Precision | Recall | F1 | FPR (Before → After) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **C++** (`30` bug / `20` clean) | `30` | `1` | `19` | `0` | `0.9677` | `1.0000` | `0.9836` | `20.00%` → **`5.00%`** |
| **Java** (`30` bug / `20` clean) | `30` | `0` | `20` | `0` | `1.0000` | `1.0000` | `1.0000` | `50.00%` → **`0.00%`** |
| **Python** (`30` bug / `20` clean) | `30` | `0` | `20` | `0` | `1.0000` | `1.0000` | `1.0000` | `0.00%` → **`0.00%`** (`dev`: `25%` → `0%`) |

---

## 3. Per-Category Performance (`holdout`, AFTER)

| Category | TP | FP | FN | Precision | Recall | F1 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `BOUNDARY_CONDITIONS` | `16` | `1` | `0` | `0.9412` | `1.0000` | `0.9697` |
| `COMPLEXITY` | `20` | `1` | `0` | `0.9524` | `1.0000` | `0.9756` |
| `DATA_STRUCTURE_SELECTION` | `1` | `0` | `0` | `1.0000` | `1.0000` | `1.0000` |
| `EDGE_CASES` | `4` | `0` | `0` | `1.0000` | `1.0000` | `1.0000` |
| `IMPLEMENTATION_ERROR` | `12` | `0` | `0` | `1.0000` | `1.0000` | `1.0000` |
| `INITIALIZATION` | `5` | `0` | `0` | `1.0000` | `1.0000` | `1.0000` |
| `INTEGER_OVERFLOW` | `11` | `0` | `0` | `1.0000` | `1.0000` | `1.0000` |
| `LOGICAL_ERROR` | `9` | `0` | `0` | `1.0000` | `1.0000` | `1.0000` |
| `MEMORY_MANAGEMENT` | `11` | `0` | `0` | `1.0000` | `1.0000` | `1.0000` |
| `RECURSION` | `1` | `0` | `0` | `1.0000` | `1.0000` | `1.0000` |

### Remaining Single Holdout False Positive (Unresolved — Logged Honestly)
- **`cpp_ok_036`** (`BOUNDARY_CONDITIONS`): `"track max element safely"` (`int m = a[0];` inside valid function with `for (int v : a)` — inspect/refine empty-check heuristic in a future iteration).

### Legacy 8-Case Micro-Benchmark (`analysis/benchmark.py`)
- **`cpp_off_by_one`:** **Fixed** (`matched: true` — previously missed!).
- **`java_int_overflow`:** **`matched: false`** (snippet is bare `"long prod = a * b;\n"` with **no type declarations** for `a`/`b`; our Phase 4 type-aware rule intentionally refuses to guess untyped Java identifiers to keep Java FPR at `0%`!).
- Overall legacy 8-case recall: **7 / 8 (`0.875`)** — now failing only the untyped Java fragment while passing the real raw C-array off-by-one bug.

---

## 4. ML Classifier Comparison vs. Majority Baseline (`dev` → `holdout`)

| Model | Holdout Accuracy | Holdout Macro-F1 |
| :--- | :---: | :---: |
| `majority_baseline` (`DummyClassifier`) | `0.4000` | `0.0519` |
| `logistic_regression` | `0.8133` | `0.5826` |
| `linear_svc` | `0.8133` | `0.5866` |
| `decision_tree` (depth 5) | `0.9000` | `0.7002` |
| `random_forest` (60 trees, depth 6) | `0.9333` | `0.8193` |
| **Deterministic AST Rule Engine** | **`0.9933` (`149/150`)** | **F1 `0.9945`** |

**Conclusion:** Keep the deterministic AST rule engine as Foresight's primary diagnostic engine. ML classifiers remain strictly **optional, consent-gated, and advisory** (`MLModelRun` stored in Postgres `BinaryField` with HMAC-SHA256 verification).
