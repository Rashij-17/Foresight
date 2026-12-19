# Foresight — Recommendation, Knowledge & Revision Engine (`RECOMMENDATION_ENGINE.md`)

Zero-LLM, deterministic personalization pipeline connecting **Mistake Memory → Knowledge Map → Spaced Revision → Problem Recommendations**.

---

## 1. Knowledge Map Scoring (`backend/knowledge/estimator.py`)

### Difficulty Normalization (Unified in Phase 4)
Both `submissions/services.py` and `knowledge/estimator.py` now share identical difficulty bands:
- `easy` → **`1000`**
- `medium` → **`1500`**
- `hard` → **`2000`**
- default / unknown → **`1400`**
- Weight: $w_p = 0.5 + \frac{\text{clip}(d_p, 800, 2600) - 800}{1800} \in [0.5, 1.5]$

### Per-Problem Outcome Score ($s_p \in [0, 1]$)
1. First-attempt AC → `1.00`
2. AC on attempt $m > 1$ → $\max(0.45, 1.00 - 0.15(m - 1))$
3. No AC → `0.00`
4. **Deduplicated mistake penalty (Phase 4):** Non-verdict, non-dismissed findings are deduplicated by **`(rule_code, start_line)`** (highest confidence kept), preventing repeat analyses from double-counting penalties.
5. **Resolution decay (Phase 4):** If the learner later solved the problem (`AC`), historical mistake penalties are multiplied by **`0.5×`**. Capped at `0.35`.

### Bayesian Smoothing & Recency Decay
- Prior baseline: `BASELINE_PROFICIENCY = 0.35`, `PRIOR_ALPHA_0 = 2.0`
- Recency decay: $\lambda_p = e^{-0.015 \cdot \Delta\text{days}}$
- Diagnostic status priority:
  1. `distinct_problems < 3` → **`INSUFFICIENT_DATA`** (never shows fake mastery!)
  2. Conceptual errors & low proficiency → **`CONCEPTUAL_WEAKNESS`**
  3. Implementation errors / partial WA & low proficiency → **`IMPLEMENTATION_WEAKNESS`**
  4. **Active recurring fingerprints (`recurring_fp_count > 0`) (Phase 4):** Always surfaces as `CONCEPTUAL_WEAKNESS` / `IMPLEMENTATION_WEAKNESS` even when raw score ≥ 70%.
  5. Score ≥ 70%, confidence ≥ 0.65, 0 recurring, practiced ≤ 30d → **`PROFICIENT`**
  6. Otherwise → **`LIMITED_PRACTICE`**

---

## 2. Recommendation Ranking (`backend/recommendations/engine.py`)

Composite score (weights customizable per user in Settings):
$$\text{score} = w_m \cdot \text{MistakeMatch} + w_w \cdot \text{WeaknessUrgency} + w_d \cdot \text{DifficultyFit} + w_c \cdot \text{ContentSim} + w_r \cdot \text{RevisionPriority} - w_p \cdot \text{RecencyPenalty}$$

- **Phase 4 fix:** `RevisionPriority` now queries live **`RevisionItem(status=DUE)`** records directly (boosting matching problems, fingerprints, and concepts to `1.0`!).
- **Prerequisite DAG boost:** If a target concept is `CONCEPTUAL_WEAKNESS` and a prerequisite scores `< 55`, the prerequisite receives a boost.
- **API fix:** `RecommendationListView` now returns the true filtered `count` (not truncated by `limit`).
- **Known scale note:** Candidate ranking currently loads `Problem.objects.all()`; when the global catalog exceeds ~500 rows in production, add DB pre-filtering by user target concepts + difficulty band.

---

## 3. Spaced Repetition Scheduler (`backend/revision/scheduler.py`, `H-09` Fixed)

- **Intervals:** `1 → 3 → 7 → 14 → 30 days`
- **Ease factor:** Clamped to `[1.3, 2.8]` (default `2.5`)
- **Outcomes:**
  - `clean`: advance step / `interval * ease`, `ease + 0.1` (marks `MASTERED` at `>= 30d` & `reps >= 5`)
  - `hint`: `max(1, round(interval * 1.2))`
  - `failed`: reset `interval=1, reps=0`, `ease - 0.2`, mark fingerprint `manual_revision_marked=True` and recompute lifecycle via `recompute_fingerprint_lifecycle()` (Phase 4 fix — no raw status mutation!)
- **`H-09` Relapse Re-Opening (Phase 4):** `MASTERED` items automatically reopen to `DUE` (`interval_days=1`, `repetition_count=0`) if:
  1. A newer `WA`/`TLE`/`MLE`/`RE` submission occurs after `last_reviewed_at` (`problem:<id>`),
  2. A recurring fingerprint has `last_seen_at > last_reviewed_at` (`fingerprint:<id>`), or
  3. A weak concept remains idle `> 21` days with proficiency `< 70%` (`concept:<slug>`).
- **Concurrency & Performance:** Wrapped in `transaction.atomic()` with `get_or_create` idempotency; eliminated N+1 `fp.occurrences.order_by(...)` query by sorting prefetched occurrences in Python.
