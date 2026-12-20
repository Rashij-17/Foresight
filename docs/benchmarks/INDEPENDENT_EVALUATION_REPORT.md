# Foresight — Independent Evaluation Report (`INDEPENDENT_EVALUATION_REPORT.md`)

**Evaluated Git Commit:** `5f3cb35b116823d19cf3a30ddd691505113f9272` (`fix/production-phase-4-validation`)  
**Frozen Challenge Dataset:** [INDEPENDENT_CHALLENGE_DATASET.json](file:///c:/Users/HP/OneDrive/Desktop/Foresight/INDEPENDENT_CHALLENGE_DATASET.json)  
**SHA-256 (Frozen Before Evaluation):** `13006d79a935acb4557d5bf6e1bfeb7d11bf0bcba4f4b6b30d0229a71637a3b0`  
**Rule Tuning Against Challenge Dataset:** **None** *(zero production rule edits)*

---

## 1. Dataset Design & Cross-Dataset Independence

| Property | Value |
| :--- | :---: |
| Total unseen cases | **`150`** (`50` C++, `50` Python, `50` Java) |
| Exact raw overlap with `BENCHMARK_DATASET.json` | **`0`** |
| Mean max similarity vs `BENCHMARK_DATASET.json` | **`0.4592`** |
| Cases with similarity `>= 0.85` vs Phase 4 dataset | `8` *(short helpers / constraint pairs: `ch_cpp_009`, `ch_py_029/030`, `ch_java_020/029/030/031/047`)* |
| Bucket breakdown | `bug_complete_solution` (`48`), `valid_complete` (`33`), `incorrect_but_efficient` (`21`), `multi_mistake` (`15`), `valid_unconventional` (`12`), `constraint_dependent` (`9`), `insufficient_evidence` (`6`), `ambiguous_fragment` (`3`), `correct_but_inefficient` (`3`) |
| Labels | `96` incorrect (`66` detectable structural/constraint + `30` subtle/ambiguous `expect_abstain`), `54` correct (`AC`) |
| Multi-label cases | **`15`** (`2` simultaneous expected categories each) |

---

## 2. Corrected ML vs. Deterministic Rules Comparison (Task-Equivalent)

All ML models were trained strictly on Phase 4 `dev` (`n = 150`) using **code-only TF-IDF features** (no IDs, no labels, no verdicts). Note that deterministic rules naturally accept `(source_code, verdict)` in production; we report `rules_no_verdict_all_AC` alongside `rules_with_verdict` for full fairness.

### Task A — Binary Mistake Detection (`bug` vs `clean`)

#### On Frozen Challenge Dataset (`n = 150`, includes 30 subtle/ambiguous bugs)
| Model / Engine | Accuracy | Precision | Recall | Binary F1 | Macro-F1 | FPR | Confusion (`TP/FP/TN/FN`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`rules_with_verdict`** | **`0.7333`** | **`0.8784`** | `0.6771` | `0.7647` | **`0.7285`** | **`16.67%`** | `65 / 9 / 45 / 31` |
| `rules_no_verdict_all_AC` | `0.6600` | `0.8571` | `0.5625` | `0.6792` | `0.6588` | **`16.67%`** | `54 / 9 / 45 / 42` |
| `majority_baseline` | `0.6400` | `0.6400` | `1.0000` | `0.7805`* | `0.3902` | `100.00%` | `96 / 54 / 0 / 0` |
| `logistic_regression` | `0.6400` | `0.6419` | `0.9896` | `0.7787` | `0.4072` | `98.15%` | `95 / 53 / 1 / 1` |
| `linear_svc` | `0.6800` | `0.6967` | `0.8854` | `0.7798` | `0.5972` | `68.52%` | `85 / 37 / 17 / 11` |
| `decision_tree` | `0.6267` | `0.6923` | `0.7500` | `0.7200` | `0.5800` | `59.26%` | `72 / 32 / 22 / 24` |
| `random_forest` | `0.6533` | `0.6507` | `0.9896` | `0.7851`* | `0.4443` | `94.44%` | `95 / 51 / 3 / 1` |

*\*Why Binary F1 alone misleads:* `majority_baseline` scores `0.7805` Binary F1 purely by predicting `"bug"` on all 150 examples (`FPR = 100%`, `Macro-F1 = 0.3902`). On **Macro-F1** and **FPR**, deterministic AST rules decisively outperform every ML model (`0.7285` vs best ML `0.5972`; FPR `16.67%` vs best ML `59.26%`).

#### On Original Phase 4 Holdout (`n = 150`, template-leaked — regression only)
| Model / Engine | Accuracy | Precision | Recall | Binary F1 | Macro-F1 | FPR |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`rules_with_verdict`** | **`0.9933`** | **`0.9890`** | **`1.0000`** | **`0.9945`** | **`0.9930`** | **`1.67%`** |
| `decision_tree` | `0.8600` | `0.8224` | `0.9778` | `0.8934` | `0.8448` | `31.67%` |
| `random_forest` | `0.7933` | `0.7438` | `1.0000` | `0.8531` | `0.7524` | `51.67%` |
| `linear_svc` | `0.7400` | `0.7179` | `0.9333` | `0.8116` | `0.6961` | `55.00%` |
| `logistic_regression` | `0.6733` | `0.6475` | `1.0000` | `0.7860` | `0.5479` | `81.67%` |
| `majority_baseline` | `0.6000` | `0.6000` | `1.0000` | `0.7500` | `0.3750` | `100.00%` |

*(Compare to Challenge above: ML collapses catastrophically when templates change — e.g. `decision_tree` drops from `0.8448` → `0.5800` Macro-F1, `random_forest` from `0.7524` → `0.4443`!)*

---

### Task B — Single-Label Category Classification (Primary Category vs `"NONE"`)

#### On Challenge Single-Label Subset (`n = 135`, excludes 15 multi-label cases)
| Model / Engine | Accuracy | Macro-F1 | Weighted F1 |
| :--- | :---: | :---: | :---: |
| **`rules_with_verdict`** | **`0.7556`** | **`0.7627`** | **`0.7307`** |
| `linear_svc` | `0.5037` | `0.4136` | `0.4771` |
| `decision_tree` | `0.4074` | `0.1985` | `0.3792` |
| `random_forest` | `0.4519` | `0.1271` | `0.3477` |
| `logistic_regression` | `0.4519` | `0.1096` | `0.3241` |
| `majority_baseline` | `0.4667` | `0.0707` | `0.2970` |

#### On Original Phase 4 Holdout (`n = 150`, regression only)
| Model / Engine | Accuracy | Macro-F1 | Weighted F1 |
| :--- | :---: | :---: | :---: |
| **`rules_with_verdict`** | **`0.9933`** | **`0.9965`** | **`0.9934`** |
| `linear_svc` | `0.7600` | `0.5865` | `0.7408` |
| `random_forest` | `0.6800` | `0.5409` | `0.6694` |
| `logistic_regression` | `0.6800` | `0.5293` | `0.6579` |
| `decision_tree` | `0.6267` | `0.4360` | `0.6041` |
| `majority_baseline` | `0.4000` | `0.0519` | `0.2286` |

*(Note: Single-label ML models cannot be directly compared on Task C multi-label classification without wrapping in One-vs-Rest / multi-output estimators; Task C is therefore evaluated for the deterministic rule engine only.)*

---

### Task C — Multi-Label Mistake Detection (`multi_mistake` bucket, `n = 15`)

| Metric | Value |
| :--- | :---: |
| Exact-set match (`predicted == expected`) | **`10 / 15` (`66.7%`)** |
| Both errors caught (`>= 2` expected categories) | **`10 / 15` (`66.7%`)** |
| Micro TP / FP / FN | **`25 / 0 / 5`** |
| Micro Precision | **`1.0000`** *(zero spurious categories)* |
| Micro Recall | **`0.8333`** |
| Micro F1 | **`0.9091`** |

Partial catches (`1 / 2` found): `ch_cpp_018`, `ch_cpp_021`, `ch_java_017`, `ch_java_019`, `ch_java_021`.

---

## 3. Root-Cause Accuracy Breakdown (Frozen Challenge Dataset)

| Metric | Result | Denominator / Meaning |
| :--- | :---: | :--- |
| Detectable bug flagged | **`63 / 66` (`95.5%`)** | `bug_complete_solution` (48) + `multi_mistake` (15) + constraint TLE (3) |
| Correct category (any hit) | **`63 / 66` (`95.5%`)** | Matches at least one expected root-cause category |
| Correct category (ALL hits) | **`58 / 66` (`87.9%`)** | Full match including all multi-label categories |
| Correct subcategory | **`63 / 66` (`95.5%`)** | Rule code / explanation matches expected root-cause subtype |
| **Exact affected-line accuracy** | **`42 / 66` (`63.6%`)** | `start_line` equals expected bug line exactly |
| **Within ±1 line accuracy** | **`52 / 66` (`78.8%`)** | `abs(start_line - expected_line) <= 1` |
| Extra wrong category rate (on detectable bugs) | **`1 / 66` (`1.5%`)** | Emitted an unexpected extra category |
| Unnecessary warning rate (FPR on clean `AC`) | **`9 / 54` (`16.7%`)** | **C++: `7/18`**, **Java: `2/18`**, **Python: `0/18`** |
| Honest abstention on subtle/ambiguous cases | **`28 / 30` (`93.3%`)** | **Python: `10/10`**, **Java: `10/10`**, **C++: `8/10`** |
| Overall abstention rate | **`76 / 150` (`50.7%`)** | Includes clean `AC` + subtle/ambiguous `WA` + 3 missed bugs |

### Per-Language Challenge Summary (`n = 50` each)
| Language | Detectable Bugs (`All Cats Hit`) | Clean `AC` False Positives | Subtle/Ambiguous Abstained |
| :--- | :---: | :---: | :---: |
| **Python** | **`22 / 22` (`100.0%`)** | **`0 / 18` (`0.0%`)** | **`10 / 10` (`100.0%`)** |
| **Java** | `17 / 22` (`77.3%`) | `2 / 18` (`11.1%`) | **`10 / 10` (`100.0%`)** |
| **C++** | `19 / 22` (`86.4%`) | **`7 / 18` (`38.9%`)** | `8 / 10` (`80.0%`) |

---

## 4. Real Production Bugs Exposed by the Independent Challenge Set

*All recorded verbatim without tuning rules:*

### High-Impact False Positives (9 clean `AC` + 2 subtle `WA` flagged incorrectly)
1. **C++ nested-loop heuristic over-fires on `O(V+E)` / `O(n log log n)` / `O(n)` algorithms AND `AC` small-`n` solutions:**
   - `ch_cpp_035` (Dijkstra — `while (!pq.empty()) { for (auto [v,w] : g[u]) }`)
   - `ch_cpp_038` (Sieve of Eratosthenes — `for (m = p*p; m <= n; m += p)`)
   - `ch_cpp_039` (Monotonic stack — `for { while (!st.empty()) }`)
   - `ch_cpp_025` (0/1 Knapsack WA — flagged as `COMPLEXITY` instead of abstaining on DP direction)
   - `ch_cpp_027` (BFS WA — flagged as `COMPLEXITY` instead of abstaining on visited timing)
   - `ch_cpp_029`, `ch_cpp_050` (valid `AC` nested loops under `n <= 80` / `n <= 50`)
2. **C++ `while (true)` unconditional return (`ch_cpp_040`):** Collatz loop falsely flagged as missing return (`IMPLEMENTATION_ERROR`).
3. **C++ `a[0]` after `if (a.empty()) return 0;` (`ch_cpp_047`):** Same root cause as Phase 4's `cpp_ok_036` — empty-guard check not recognized.
4. **Java `i <= a.length - 1` (`ch_java_047`):** Naive `<= ... length` check fails to ignore `- 1`!
5. **Java `String +=` on tiny `AC` (`ch_java_030`):** Flags `MEMORY_MANAGEMENT` on `AC` with `n <= 20`.

### High-Impact False Negatives (8 missed or partial detections)
1. **Java `String +=` with non-literal RHS (`ch_java_007`, `014`, `017`, `019`):** Rule missed `+= words[i]`, `+= digits[i]`, `+= sc.next()`.
2. **Java subscript `tags[i] == "ok"` (`ch_java_021`):** Rule missed array element compared to String literal with `==`.
3. **C++ raw-array loop starting at `i = 2` (`ch_cpp_003`):** Missed `dp[100]` overflow at `i <= 100`.
4. **C++ range-for loop variable type (`ch_cpp_018`):** Missed `int x` from `for (int x : w)` in `long long e = x * factor;`.
5. **Challenge-label caveat (`ch_cpp_021`):** `vector<int> big(1000000000); for (int i = 0; i <= n; ++i) big[i] = i;` — `i <= n` is not provably OOB relative to literal size `1e9` without knowing `n >= 1e9`, so rule abstaining on the bound is actually defensible.

---

## 5. Explainability Audit (36 Sampled Outputs; 22 Flagged)

| Required Field | Completeness (on `22` flagged items) | Findings / Gaps |
| :--- | :---: | :--- |
| `category_code` | **`22 / 22`** | Always present |
| `start_line` (in file bounds) | **`22 / 22`** | Always valid line index |
| `explanation` (`>= 20` chars) | **`22 / 22`** | Always readable prose |
| `corrective_action` | **`22 / 22`** | Always populated |
| `evidence_payload` / `evidence_level` | **`22 / 22`** | Always present |
| `confidence` (`[0, 1]`) | **`22 / 22`** | Note: heuristic score, NOT calibrated probability |
| **`snippet` in `evidence_payload`** | **`19 / 22`** | Missing on `CPP_PASS_CONTAINER_BY_VALUE` (`ch_cpp_005`, `018`) and `CPP_INTEGER_DIVISION_LOSS` (`ch_cpp_007`) |
| **`concept` in `evidence_payload`** | **`13 / 22`** | **Missing on all 9 flagged C++ sample items** (Python & Java populate it) |

All 14 abstained items in the 36-item sample (clean `AC` + `insufficient_evidence`) cleanly produced zero fabricated bug findings.
