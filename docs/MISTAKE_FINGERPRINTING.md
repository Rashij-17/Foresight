# Foresight — Mistake Fingerprinting & Persistent Memory (Modules F & G)

**Mistake Fingerprinting** and **Persistent Personal Mistake Memory** are Foresight's flagship capabilities. They transform isolated submission errors into a longitudinal, cross-platform model of recurring learner habits.

---

## 1. The Core Problem Fingerprinting Solves

Suppose a learner gets `WA` or `RE` on three completely different problems:
1. **Binary Search** (`Codeforces 1600`): `while (l <= r)` with `r = mid` causes an infinite loop or wrong boundary.
2. **Sliding Window** (`LeetCode Medium`): `while (r < n)` accesses `nums[r + 1]` at the right boundary.
3. **Array Prefix** (`CodeChef`): `for (int i = 0; i <= n; i++) sum += a[i];` reads one past the end.

Traditional trackers record 3 unrelated failed problems across 3 different tags. **Foresight recognizes they share a common structural & conceptual root: `BOUNDARY_CONDITIONS :: INCLUSIVE_UPPER_BOUND_INDEXING`.**

---

## 2. Deterministic Fingerprint Construction (MVP)

Foresight starts with an **explainable deterministic fingerprinting pipeline** before introducing unsupervised clustering in later phases:

### Step 1: Canonical AST Subtree Normalization
Using Tree-sitter C++ AST nodes around the flagged lines (`start_line .. end_line`):
- Strip concrete identifier names (`ans`, `curr`, `arr`) -> replace with canonical role placeholders (`VAR_INT`, `VAR_VEC`, `IDX`).
- Strip literal constants except structurally meaningful ones (`0`, `1`, `-1`) -> `NUM`.
- Preserve relational operators (`<`, `<=`, `==`), arithmetic operators (`*`, `+`, `<<`), types (`int32`, `int64`, `vec`), and enclosing control structure (`FOR_LOOP`, `WHILE_LOOP`, `RECURSIVE_FN`, `IF_GUARD`).

### Step 2: Fingerprint Signature Components
A fingerprint combines:
1. **`category_code`** (e.g., `BOUNDARY_CONDITIONS`, `INTEGER_OVERFLOW`)
2. **`rule_code`** / static pattern identifier (e.g., `CPP_OFF_BY_ONE_LOOP`)
3. **`algorithmic_pattern`** (normalized control-flow motif, e.g., `LOOP_INDEX_PLUS_ONE`, `TWO_POINTER_WINDOW`, `BINARY_SEARCH_MID`, `MULTI_TESTCASE_RESET`)
4. **`ast_structural_hash`** (SHA-256 of normalized canonical AST subtree tokens)
5. **`verdict_context`** (`WA`, `TLE`, `RE`, `MLE`, `AC_SUBOPTIMAL`)
6. **`concept_tags`** (e.g., `["arrays", "binary-search"]`)
7. **`user_confirmation_weight`** (`1.0` if user-confirmed, `0.6–0.85` if rule-inferred)

### Step 3: Dense Feature Vector & Similarity Matching
Each fingerprint stores a sparse/dense **normalized feature vector** $\mathbf{v} \in \mathbb{R}^d$ encoding:
- One-hot `category_code` (weight `0.35`)
- One-hot `rule_code` / `algorithmic_pattern` (weight `0.30`)
- Normalized AST token bigrams / structural motifs (weight `0.20`)
- Verdict context (`0.10`) and concept overlap (`0.05`)

When a new `SubmissionMistake` arrives for user $u$:
1. **Exact Match:** Check if `(user_id, exact_canonical_key)` already exists (`category + rule_code + algorithmic_pattern`).
2. **Equivalence & Cosine Similarity Match:** Compute $\text{cos}(\mathbf{v}_{\text{new}}, \mathbf{v}_{\text{existing}})$ across user $u$'s active fingerprints in the same category. If $\text{cos} \ge 0.82$ (configurable threshold) or an explicit rule-based equivalence mapping applies, link the occurrence to the existing `MistakeFingerprint` instead of fragmenting memory.
3. **Create New Fingerprint:** Otherwise create a new `MistakeFingerprint` in status `NEWLY_DETECTED`.

---

## 3. Persistent Personal Mistake Memory Lifecycle (Module G)

Foresight models every fingerprint's evolution using an explicit **state machine**:

```mermaid
stateDiagram-v2
    [*] --> INSUFFICIENT_EVIDENCE : Single ambiguous/low-conf finding
    [*] --> NEWLY_DETECTED : Confidence >= threshold (1st occurrence)
    INSUFFICIENT_EVIDENCE --> NEWLY_DETECTED : User confirms or clearer evidence arrives
    NEWLY_DETECTED --> RECURRING : Occurrence >= 2 across distinct submissions/problems
    RECURRING --> UNDER_REVISION : Revision item scheduled or targeted practice started
    UNDER_REVISION --> IMPROVING : >= 2 independent clean attempts on relevant concepts without recurrence
    IMPROVING --> RESOLVED : >= 4 independent clean attempts over >= 14 days with 0 recurrences
    UNDER_REVISION --> RECURRING : Mistake recurs in new attempt
    IMPROVING --> RECURRING : Regression detected in new attempt
    RESOLVED --> RECURRING : Mistake reappears later (relapse)
```

### Anti-Premature-Resolution Rules (Strict Invariant)
1. **Never resolve on a single `AC`:** Fixing a typo and resubmitting the *same* problem (`attempt_sequence = 2`) only stops the immediate failure; it **does not** resolve a fingerprint.
2. **Independent Evidence Requirement:** Only **independent attempts** on *subsequent distinct problems* involving the same concept/pattern count toward `IMPROVING` (`>= 2` clean problems) and `RESOLVED` (`>= 4` clean problems spanning `>= 14` days without recurrence).
3. **User Control:** Users can inspect any fingerprint, view every linked submission and code snippet, **Confirm**, **Dismiss** (excluded from mastery penalties and logged as a rule false positive for evaluation), or **Reclassify**.
