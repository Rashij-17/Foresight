# Foresight — Knowledge Mapping & Proficiency Estimation (Module H)

Foresight refuses to display arbitrary "mastery percentages" with opaque math. Every proficiency score and diagnostic label is produced by a **documented, inspectable deterministic formula**.

---

## 1. Canonical Concept Taxonomy (18 Core Concepts)

Platform tags (e.g., Codeforces `dp`, `dfs and similar`, `two pointers`, LeetCode `Dynamic Programming`) are normalized onto a unified concept graph:

| Tier | Concepts |
| :--- | :--- |
| **Tier 1 — Foundations** | `arrays`, `strings`, `hashing`, `math-number-theory` |
| **Tier 2 — Linear & Search Patterns** | `two-pointers`, `sliding-window`, `binary-search`, `sorting-greedy` |
| **Tier 3 — Core Data Structures** | `linked-lists`, `stacks`, `queues`, `heaps`, `trees` |
| **Tier 4 — Paradigms & Advanced** | `recursion`, `backtracking`, `graphs`, `dynamic-programming`, `bit-manipulation` |

---

## 2. Documented Proficiency Estimation Formula

For each `(user, concept)` pair with submission events $e_1, \dots, e_k$ on distinct problems $p$:

### Step 1: Per-Problem Outcome Score $s_p \in [0, 1]$
To avoid punishing learners unfairly for iterative debugging on one problem while rewarding clean independent solves:
- Take the learner's **first independent session** and **final outcome** on problem $p$:
  - Clean `AC` on attempt 1 with zero severe static warnings: $s_p = 1.00$
  - `AC` after $m > 1$ attempts: $s_p = \max(0.45,\ 1.00 - 0.15 \cdot (m - 1))$
  - Unsolved / non-`AC` only: $s_p = 0.00$
- **Mistake Severity Penalty:** Subtract $\min(0.35,\ \sum \text{severity\_weight} \times \text{confidence})$ for unaddressed recurring mistake fingerprints triggered on $p$ (ignoring `dismissed` findings).

### Step 2: Difficulty Weight $w_p$
Normalized difficulty $d_p \in [800, 3500]$ (Codeforces rating directly; mapped bands for other platforms):
$$w_p = 0.5 + \frac{\text{clip}(d_p, 800, 2600) - 800}{1800}$$
So an 800-rated problem carries weight `0.50`, 1700 carries `1.00`, and 2600 carries `1.50`.

### Step 3: Recency Time Decay $\lambda_p$
$$\lambda_p = \exp\left(-0.015 \cdot \Delta t_p\right)$$
where $\Delta t_p$ is days since the problem attempt (half-life $\approx 46$ days). Recent practice and successful revisions carry stronger signal than stale solves from months ago.

### Step 4: Bayesian-Smoothed Proficiency Score $M_c \in [0, 100]$
To prevent 1 easy `AC` from falsely showing `100%` mastery:
$$M_c = 100 \times \frac{\alpha_0 \cdot 0.35 + \sum_{p} w_p \cdot \lambda_p \cdot s_p}{\alpha_0 + \sum_{p} w_p \cdot \lambda_p}$$
with prior pseudo-count $\alpha_0 = 2.0$ centered at `35%` baseline.

### Step 5: Evidence Confidence $C_c \in [0, 1]$
$$C_c = 1 - \exp\left(-0.25 \cdot N_{\text{distinct\_problems}}\right)$$
- $N = 0 \implies C_c = 0.00$
- $N = 3 \implies C_c \approx 0.53$
- $N = 8 \implies C_c \approx 0.86$

---

## 3. Diagnostic Weakness Typology

Instead of a single score, Foresight classifies each concept into one of four actionable states:

| Diagnostic Status | Condition | What It Tells the Learner |
| :--- | :--- | :--- |
| **`INSUFFICIENT_DATA`** | $N_{\text{distinct\_problems}} < 3$ | Not enough evidence yet—avoid overinterpreting score. |
| **`LIMITED_PRACTICE`** | $N_{\text{distinct\_problems}} \in [3, 5]$ OR days since last practice $> 30$ with low error rate | Concept is rusty or under-sampled; schedule breadth practice. |
| **`CONCEPTUAL_WEAKNESS`** | High failure rate on `ALGORITHM_SELECTION`, `CONCEPTUAL_UNDERSTANDING`, `COMPLEXITY`, or `RECURSION` on the topic ($M_c < 55$) | Learner struggles to recognize or formulate the right algorithmic model—prioritize prerequisite review & medium-easy scaffolded problems. |
| **`IMPLEMENTATION_WEAKNESS`** | Learner picks viable algorithms (high concept attempts or `passedTestCount > 0`), but repeatedly loses to `BOUNDARY_CONDITIONS`, `INTEGER_OVERFLOW`, `INITIALIZATION`, or `EDGE_CASES` | Understanding is present, but translation to bug-free C++ fails—target boundary/debugging drills & pre-submit checklists. |
| **`PROFICIENT`** | $M_c \ge 70$, $C_c \ge 0.65$, and zero active `RECURRING` fingerprints in the topic | Solid command; maintain via low-frequency spaced review. |
