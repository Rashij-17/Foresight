# Foresight — 16-Phase Incremental Development Roadmap

Foresight is built incrementally. No phase begins until the preceding phase passes its automated tests and verification gate.

---

## Phase-by-Phase Plan (Phases 0–16)

### Phase 0: Research, Architecture & Planning *(Current Phase — Complete, Awaiting Approval)*
- Inspect workspace/hardware, verify platform APIs, analyze 7 competitors, identify risks, finalize zero-cost MVP, design schema/agent/taxonomy/fingerprinting/recommender, and author all 19 planning docs + `README.md`.

### Phase 1: Project Initialization & Health Check
- Initialize Python virtual environment (verify Python 3.14 wheel compatibility or select 3.12/3.13 venv if needed), Django + DRF project (`backend/`), React + TypeScript + Vite + Tailwind + Recharts (`frontend/`), `.env.example`, `.gitignore`.
- Configure **custom `accounts.User` model** prior to initial migrations; configure SQLite dev DB and `/api/health/` endpoint + initial frontend shell with 9-item navigation layout (dark-first + light toggle).
- **Verification:** `manage.py check`, initial migrations apply cleanly, `/api/health/` test passes, Vite dev build succeeds.

### Phase 2: Authentication & Personalized Onboarding
- Implement registration, login, logout, JWT token rotation/blacklisting, `UserProfile` onboarding (preferred languages, experience level, learning/interview goals, daily practice target, settings), and strict `IsOwner` permissions.
- **Verification:** Pytest/Django auth & tenant-isolation tests (verifying User A cannot read User B's profile/data); frontend onboarding flow test.

### Phase 3: Codeforces Integration & Submission Ingestion
- Build `BasePlatformAdapter` + `CodeforcesAdapter` (`user.info`, `user.rating`, `user.status`, `problemset.problems`, optional encrypted `includeSources=true` with `apiSig`, `>= 2.1s` pacing).
- Build Manual Submission / C++ File Upload / CSV / URL-slug importer with duplicate prevention, `attempt_sequence` computation, and strict `NULL` vs `0` telemetry handling.
- **Verification:** Mocked Codeforces HTTP tests (rate limit, `includeSources` decoding, null telemetry) + live unauthenticated CF smoke test + deduplication tests.

### Phase 4: Submission Dashboard & Verdict Analytics
- Build Submissions list/detail UI, Integrations management UI, and Overview baseline charts (verdict distribution, acceptance rate, submission timeline, rating curve) using Recharts with explicit empty/loading/error states.
- **Verification:** API aggregation tests (`NULL` excluded from runtime averages) + frontend component tests.

### Phase 5: C++ Static Analysis Engine & 6-Layer Mistake Taxonomy
- Seed `MistakeCategory` taxonomy; implement Tree-sitter C++ parser + isolated optional Cppcheck & Clang Static Analyzer runners + 12 custom C++ DSA rules + conservative complexity estimator.
- Separate findings into the 6 epistemic layers with confidence levels and line locations; build code + finding inspector UI.
- **Verification:** Unit tests on curated buggy & clean C++ fixtures; security tests proving untrusted code is never executed and oversized/malformed files are rejected cleanly.

### Phase 6: Mistake Fingerprinting & Persistent Personal Mistake Memory *(PoC Core Milestone)*
- Implement deterministic AST structural normalization, feature vectors, canonical hashing, cosine similarity matching, and `MistakeFingerprint` lifecycle state machine (`Newly detected` -> `Improving` -> `Resolved`, never on 1 `AC`).
- Build Mistake Intelligence UI with **Confirm / Dismiss / Reclassify** actions and recurrence trend chart.
- **Verification:** Cross-problem fingerprinting tests (verifying same boundary error in two distinct problems links to one fingerprint) + lifecycle state transition tests.

### Phase 7: Knowledge Mapping & Proficiency Estimation
- Seed 18 canonical DSA concepts + prerequisite DAG; implement Bayesian-smoothed time-decayed proficiency formula and 4-way diagnostic typology (`Conceptual` vs `Implementation` vs `Limited Practice` vs `Insufficient Data`).
- Build Knowledge Map UI.
- **Verification:** Deterministic math unit tests for difficulty weighting, decay, confidence, and weakness classification.

### Phase 8: Personalized Recommendation Engine *(Zero-LLM Practice Loop Complete)*
- Implement content-based filtering (concept vector + optional TF-IDF on metadata + cosine similarity), priority queue selection, prerequisite DAG boosting, configurable ranking formula, solved-problem suppression, and natural-language reason generation.
- Build Recommendations UI with user helpfulness feedback.
- **Verification:** Ranking tests verifying weak concepts/active fingerprints outrank unrelated problems and solved problems are suppressed unless due for revision.

### Phase 9: Intelligent Revision Scheduler
- Implement transparent SM-2-inspired spaced repetition for failed problems, recurring fingerprints, and decaying concepts; build Revision Queue UI and review rating flow (reserving schema fields for `py-fsrs`).
- **Verification:** Interval progression, relapse reset, and fingerprint `UNDER_REVISION` linkage tests.

### Phase 10: Foresight Intelligence Agent Orchestration *(Full Zero-Cost MVP Complete)*
- Refactor/wire the 10-step workflow into `AgentWorkflowRunner` with `AgentContext`, `ToolRegistry`, `DecisionPolicy`, persistent `AgentRun` logs, graceful analyzer degradation, and `FEEDBACK_RECONCILE` runs.
- **Verification:** End-to-end integration tests tracing a C++ submission through all 10 steps + partial-failure recovery tests (e.g., `cppcheck` unavailable).

### Phase 11: Optional Local AI Mentor (Ollama)
- Implement `BaseMentorProvider`, `TemplateFallbackProvider`, and `OllamaMentorProvider` (`qwen2.5-coder:1.5b` / `3b` / `7b`), strictly grounded in stored submission & fingerprint evidence with anti-spoiler Socratic prompts; wire AI Mentor UI.
- **Verification:** Mocked Ollama tests + offline fallback tests + live local Ollama smoke check on available hardware.

### Phase 12: Custom Trained Machine Learning Mistake Classifier
- Build labeled dataset pipeline (verified benchmarks + consented user confirmations), train/evaluate Scikit-learn models (LogReg, Decision Tree, Random Forest, SVM, GBDT) using problem-grouped and user-grouped CV, and run Rule vs. ML vs. Hybrid evaluation.
- **Verification:** Evaluation script outputting Precision, Recall, F1, FPR, confusion matrix, and confirming zero data leakage.

### Phase 13: Predictive Mistake Prevention
- Build pre-submit C++ draft analyzer checking user's active `MistakeFingerprint` memory to emit non-spoiler preventive checklists, **automatically disabled during live contests**.
- **Verification:** Risk-matching tests + contest-lockout enforcement tests.

### Phase 14: Additional Platform Integrations & Languages
- Add `AtCoderAdapter` (AtCoderProblems metadata), enhanced authorized import adapters for LeetCode/CodeChef/GFG/HackerRank, and expand Tree-sitter static rules to Python and Java.
- **Verification:** Adapter contract tests + Python/Java static rule fixture tests.

### Phase 15: Browser Extension (User-Authorized)
- Build Chromium Manifest V3 extension allowing opt-in single-click submission capture and pre-submit checklists on supported platforms (auto-disabled during live contests).
- **Verification:** Extension message-passing & API auth integration tests.

### Phase 16: Comprehensive Testing, Security Audit, Deployment & Portfolio Polish
- Run full regression suite, security/OWASP checklist, Docker + PostgreSQL setup, optional free-tier demo deployment (Vercel + Render/Koyeb + Neon/Supabase), and finalize portfolio evaluation report & demo walkthrough.
