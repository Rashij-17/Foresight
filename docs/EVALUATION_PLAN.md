# Foresight — Evaluation & Benchmarking Plan

Foresight treats evaluation as an engineering requirement, not an afterthought. Every heuristic, ML model, recommendation strategy, and optional LLM mentor must demonstrate measurable value over simpler baselines.

---

## 1. Core Success Metrics (Section 12)

| Metric | Definition | How Measured |
| :--- | :--- | :--- |
| **1. Mistake Detection Precision** | $\frac{TP}{TP + FP}$ across flagged static & inferred mistakes | Golden benchmark suite of labeled C++ submissions + user `confirmed` vs `dismissed` feedback |
| **2. Root-Cause Classification Accuracy** | Multi-class accuracy & macro-F1 across taxonomy categories | Held-out labeled dataset (grouped by problem & user to prevent leakage) |
| **3. False Positive Rate (FPR)** | $\frac{FP}{FP + TN}$ on clean `AC` and unrelated buggy solutions | Clean C++ test fixtures + dismissed-finding rate in user logs |
| **4. Recommendation Relevance** | Precision@K, NDCG@K, and user helpfulness rating | Offline weak-topic/fingerprint alignment + explicit UI thumbs-up/down & completion rate |
| **5. Mistake Recurrence Reduction** *(North-Star Metric)* | Change in mistake occurrence rate per 10 submissions for a tracked fingerprint before vs. after targeted practice/revision | Longitudinal `MistakeHistorySnapshot` windows (e.g., first 30 days vs. next 30 days) |
| **6. Independent Reattempt Success** | Success rate on *unseen problems* targeting a previously recurring fingerprint (without repeats) | `Submission` attempt_sequence=1 outcomes on recommended/revision problems |
| **7. Topic Improvement** | Delta in `UserConceptMastery.proficiency_score` accompanied by rising `evidence_confidence` | Pre/post time-window comparison on `CONCEPTUAL_WEAKNESS` / `IMPLEMENTATION_WEAKNESS` topics |
| **8. Analysis Processing Time** | Wall-clock p50 / p95 latency per submission (Tree-sitter vs. Cppcheck vs. Clang SA vs. Agent total) | Timed via `AgentRun.tool_invocations` instrumentation |
| **9. API Dependency** | Fraction of core functionality working offline / with zero external API keys | Automated integration tests run with network disabled (`100%` target for analysis/memory/recommender) |
| **10. Cost per Analyzed Submission** | Total external API/compute billing per submission | Tracked across modes (`\$0.00` for Deterministic, ML, and Local Ollama) |

---

## 2. Three-Way Comparative Study (Rule-Based vs. Traditional ML vs. Hybrid + Optional LLM)

In Phases 11–12, Foresight will run a controlled ablation benchmark across three configurations on a **problem-grouped, user-grouped test split** (minimum 150–300 manually verified C++ submissions across all major mistake categories):

| Configuration | Components Active | Evaluated Dimensions |
| :--- | :--- | :--- |
| **Baseline A: Deterministic Rules Only** | Tree-sitter + Cppcheck + Clang SA + DSA Rules | Precision, Recall, Macro-F1, FPR, Latency, Cost (`\$0`) |
| **Baseline B: Traditional ML Only** | Scikit-learn (`LogReg` / `RandomForest` / `GBDT`) on AST + verdict features | Precision, Recall, Macro-F1, FPR, Latency, Cost (`\$0`) |
| **System C: Hybrid Rules + ML (+ Optional Ollama Explanation)** | High-precision deterministic rules + ML tie-breaker/probability calibration + grounded Ollama hints | Does ML improve recall on ambiguous `WA`/`TLE` without spiking FPR? Does Ollama improve learner hint clarity without hallucinations or spoilers? |

### Anti-Data-Leakage Rules
- **No problem overlap** between train and test folds (`GroupKFold(groups=problem_id)`).
- **No user overlap** when evaluating generalization across users (`GroupKFold(groups=user_id)`).
- **No synthetic test-set inflation:** Synthetic C++ test cases built for unit testing rules are kept separate from real Codeforces benchmark evaluation metrics and clearly labeled in reports.
