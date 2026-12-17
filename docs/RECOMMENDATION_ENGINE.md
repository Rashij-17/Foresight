# Foresight — Personalized Recommendation & Revision Engine (Modules I & J)

Foresight's recommendation and revision engines operate **100% deterministically without an LLM**, combining content-based filtering, graph prerequisites, priority queues, and spaced repetition.

---

## 1. Recommendation Pipeline

```mermaid
flowchart LR
    P["Problem Catalog<br/>(Codeforces + Imported Problems)"] --> F1["1. Eligibility Filter<br/>(Exclude Solved unless Due for Revision;<br/>Match Connected Platforms & Goal)"]
    M["Active Mistake Fingerprints<br/>+ Concept Weaknesses"] --> Q["2. Priority Queue of Learning Targets<br/>(Highest Recurrence & Weakness Urgency)"]
    Q --> PR["3. Prerequisite DAG Check<br/>(If DP weak & Recursion weak -> boost Recursion)"]
    F1 --> SIM["4. Content Feature & Cosine Similarity<br/>(Concept Vector + Difficulty + Optional TF-IDF)"]
    PR --> RANK["5. Configurable Weighted Ranking Formula"]
    SIM --> RANK
    RANK --> EXP["6. Deterministic Reason Generator<br/>(Human-readable 'Why Recommended')"]
    EXP --> UI["7. Top-N Recommendations + User Feedback"]
```

---

## 2. Candidate Filtering & Graph Prerequisite Mapping

1. **Solved Problem Suppression:** Problems already solved cleanly (`AC`) by the user are excluded from fresh practice recommendations *unless* they have an active `due` `RevisionItem`.
2. **Prerequisite Directed Acyclic Graph (DAG):** Stored in `ConceptPrerequisite`:
   - `arrays` $\to$ `two-pointers`, `sliding-window`, `binary-search`
   - `recursion` $\to$ `backtracking`, `trees`, `dynamic-programming`
   - `trees` $\to$ `heaps`, `graphs`
   - `hashing` $\to$ `sliding-window`
   If a learner shows a `CONCEPTUAL_WEAKNESS` in a target concept $c$ *and* a prerequisite $p \to c$ has `proficiency_score < 55`, the recommender boosts prerequisite problems for $p$ and states why.

---

## 3. Feature Representation & Cosine Similarity

Each problem $i$ is represented by a feature vector $\mathbf{x}_i$:
- Multi-hot normalized concept vector (`arrays`, `two-pointers`, `dp`, etc.)
- Normalized difficulty band scalar
- **Optional TF-IDF Vector (`TfidfVectorizer`):** Computed *only* over problem titles, normalized tags, and **appropriately licensed or user-authored metadata/notes** (never bulk-scraped copyrighted problem statements).

The user's active **Remediation Target Vector** $\mathbf{u}$ weights concepts and mistake-associated tags proportional to:
- Active `RECURRING` / `UNDER_REVISION` mistake fingerprint frequencies
- Concept proficiency deficit $(100 - M_c)$

Content similarity uses cosine similarity:
$$\text{sim}(\mathbf{u}, \mathbf{x}_i) = \frac{\mathbf{u} \cdot \mathbf{x}_i}{\|\mathbf{u}\|_2 \|\mathbf{x}_i\|_2}$$

---

## 4. Configurable Composite Ranking Formula

Each candidate problem $i$ receives a transparent composite score:

$$\text{Score}(i) = w_1 \cdot \text{MistakeMatch}(i) + w_2 \cdot \text{WeaknessUrgency}(i) + w_3 \cdot \text{DifficultyFit}(i) + w_4 \cdot \text{ContentSim}(i) + w_5 \cdot \text{RevisionPriority}(i) - w_6 \cdot \text{RecencyPenalty}(i)$$

Default weights (configurable per user in `UserProfile.ranking_weights` and tuned via explicit recommendation feedback):
- $w_1 = 0.30$ (`MistakeMatch`: alignment with user's top active `MistakeFingerprint` concepts/patterns)
- $w_2 = 0.25$ (`WeaknessUrgency`: deficit on target concept or unmastered prerequisite)
- $w_3 = 0.20$ (`DifficultyFit`: Gaussian zone-of-proximal-development fit around user's target rating $\mu_{\text{target}} \pm 200$, slightly easier when `CONCEPTUAL_WEAKNESS` is detected)
- $w_4 = 0.15$ (`ContentSim`: cosine similarity to recent struggle submissions)
- $w_5 = 0.10$ (`RevisionPriority`: boost if tied to an overdue fingerprint/concept)
- $w_6 = 0.20$ (`RecencyPenalty`: penalizes problems recently dismissed or attempted in last 7 days)

### Priority Queue Selection & Reason Generation
Candidates are pushed into a bounded min/max priority queue (`heapq`), diversified across top active mistakes (so the user doesn't receive 10 identical problems), and paired with deterministic template reasons assembled from the highest-contributing score terms:
> *"Recommended because you have 3 recurring `BOUNDARY_CONDITIONS` mistakes on array/two-pointer problems, and this 1300-rated Codeforces problem matches your target difficulty zone."*

---

## 5. Intelligent Spaced Revision Scheduler (Module J)

Triggers `RevisionItem` creation for:
1. **Failed problems** (`WA`, `TLE`, `MLE`, `RE`) once 24 hours pass without clean `AC`, or `AC`s that required $\ge 3$ attempts.
2. **Recurring mistake fingerprints** (`RECURRING` status) paired with a representative problem.
3. **Decaying weak concepts** (not practiced in `> 21` days with proficiency `< 70`).

### Initial Transparent Scheduler (MVP — Phase 9)
Uses an SM-2-inspired deterministic schedule:
- Initial intervals: `1 day -> 3 days -> 7 days -> 14 days -> 30 days`
- User review outcome adjusts interval and ease factor $E \in [1.3, 2.8]$:
  - **Clean Independent Solve (No recurring mistake):** `interval = round(interval * E)`, `E = min(2.8, E + 0.1)`
  - **Solved with Hint / Minor Bug:** `interval = max(1, round(interval * 1.2))`
  - **Repeated Same Mistake / Failed:** Reset `interval = 1 day`, `E = max(1.3, E - 0.2)`, keep fingerprint in `UNDER_REVISION`/`RECURRING`

### Post-MVP Upgrade: `py-fsrs` (`fsrs` on PyPI, MIT License)
Verified MIT-licensed Python package `fsrs` implements the **Free Spaced Repetition Scheduler (FSRS)** modeling memory *Stability* and *Difficulty*. `RevisionItem` already reserves `fsrs_stability` and `fsrs_difficulty` columns so Phase 9+ can upgrade seamlessly without schema breaking changes.
