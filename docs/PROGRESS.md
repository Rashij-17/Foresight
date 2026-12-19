# Foresight — Progress Log

**Current Phase:** **All 16 Phases Complete (Phases 0–16)** — Full Zero-Cost Core + Local AI + Consent-Gated ML + Multi-Language Analysis + Live LeetCode Extension + Editorial UI!

---

## Phase Checklist (Phases 0–16)

| Phase | Milestone | Status | Notes |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Research, Feasibility, Architecture, Schema, Agent & Planning Docs | **Done** | All 19 `docs/*.md` + `README.md` complete |
| **Phase 1** | Project Init, Custom User Model, Django/React Skeleton & `/api/health/` | **Done** | `.venv` + Django `6.1.4` + `accounts.User` initial migrations + React/Vite/Tailwind shell |
| **Phase 2** | Authentication & Personalized User Onboarding | **Done** | `SimpleJWT` rotation/blacklist, `UserProfile`, onboarding, `IsOwner` isolation |
| **Phase 3** | Codeforces Official Sync + Authorized Fallback Imports | **Done** | `CodeforcesAdapter`, encrypted keys, C++/CSV/JSON/URL import, `NULL` vs `0` fidelity |
| **Phase 4** | Submission Dashboard & Verdict Analytics | **Done** | `GET /api/submissions/analytics/` + Recharts Overview |
| **Phase 5** | C++ Static Analysis (Tree-sitter, Cppcheck, Clang SA, Rules) & Taxonomy | **Done** | `tree-sitter-cpp`, isolated Cppcheck/Clang SA runners, 12 DSA rules, 6 epistemic layers, Mistake Intelligence UI; 31 backend + 5 frontend tests passing |
| **Phase 6** | Mistake Fingerprinting & Persistent Personal Mistake Memory | **Done** | `MistakeFingerprint`, `MistakeHistorySnapshot`, canonical AST tokens, cosine similarity (`>= 0.82`), anti-premature-resolution lifecycle; 36 backend + 8 frontend tests passing |
| **Phase 7** | Knowledge Mapping & Proficiency Estimation | **Done** | `knowledge` app (18 concepts, prerequisite DAG, Bayesian smoothing, `C_c` confidence, conceptual vs implementation weakness typology); 39 backend + 9 frontend tests passing |
| **Phase 8** | Personalized Recommendation Engine (Zero-LLM) | **Done** | `recommendations` app (24 metadata-only starter problems, prerequisite DAG boost, cosine similarity, Gaussian difficulty fit, heapq diversification, feedback API) + `RecommendationsSection` UI; 43 backend + 10 frontend tests passing |
| **Phase 9** | Intelligent Revision Scheduler | **Done** | `revision` app (SM-2 intervals `1→3→7→14→30`, 3 auto triggers, FSRS-ready columns) + `RevisionQueueSection` UI; 46 backend + 11 frontend tests passing |
| **Phase 10** | Custom Deterministic Foresight Intelligence Agent | **Done** | `agent` app (`AgentRun`, `AgentContext`, `ToolRegistry`, `DecisionPolicy`, 10-step orchestrator) + `AgentRunsPanel` UI; **Full Zero-Cost MVP complete**; 51 backend + 12 frontend tests passing |
| **Phase 11** | Optional Local AI Mentor (Ollama `Qwen2.5-Coder`) | **Done** | `mentor` app (`MentorSession`, `TemplateFallbackProvider`, `OllamaMentorProvider`, contest lockout `403`, progressive levels 1–3) + `MentorPanel` UI; 54 backend + 13 frontend tests passing |
| **Phase 12** | Custom Trained ML Mistake Classification Model | **Done** | `ml_classifier` app (`MLModelRun`, `GroupKFold` by `problem_id`, strict `allow_ml_training_consent` gate, baseline F1 promotion gate, joblib artifacts) |
| **Phase 13** | Predictive Mistake Prevention (Contest-Gated) | **Done** | `prevention` app (`POST /api/prevention/check/`, live contest lockout `403`, direct AST + concept-history alerts) + Practice Workspace **Check Risks** UI |
| **Phase 14** | Additional Platform Adapters & Python/Java Analysis | **Done** | Safe stdlib `ast` Python analyzer + Java structural rule engine (`multi_lang.py`) wired into `analyze_submission` & `prevention` |
| **Phase 15** | User-Authorized Browser Extension | **Done** | MV3 `Foresight Sync` v0.2.0 (`LeetCodeAdapter` + read-only `MAIN`-world Monaco bridge, contest lockout, offline retry queue, matte-black editorial popup/toast/badge); 6 extension tests passing, live-verified on LeetCode |
| **Phase 16** | Evaluation Benchmark, Security Audit, Deployment & Portfolio Docs | **Done** | `backend/analysis/benchmark.py` (C++/Python/Java recall benchmark) + `docs/EVALUATION_AND_SECURITY.md` security & verification matrix; all backend, frontend & extension tests passing |

---

## Log Entries

- **2026-12-19 (Phases 14 & 16 — Multi-Language Analysis, Benchmark & Security Audit Complete):** Completed the final roadmap milestones:
  - **Phase 14:** Built safe zero-execution Python (`ast` stdlib) and Java (bounded structural rule engine) static analysis pipelines (`backend/analysis/engine/multi_lang.py`), wired cleanly into both `analyze_submission()` and `check_pre_submit_risk()`.
  - **Phase 16:** Added multi-language deterministic evaluation benchmark (`backend/analysis/benchmark.py`) and full security/privacy audit + portfolio verification docs (`docs/EVALUATION_AND_SECURITY.md`); bumped `/api/health/` to `phase: 16`.

- **2026-12-19 (Phase 13 — Predictive Mistake Prevention):** Implemented contest-gated pre-submit risk checker (Module K):
  - Added `prevention` Django app exposing `POST /api/prevention/check/` inspecting draft C++ code via `run_cpp_static_pipeline` and cross-referencing active `MistakeFingerprint` memory for direct code-pattern and concept-history alerts (`is_confirmed_bug: false`, non-spoiler checklist tips).
  - Enforced **HTTP `403` live contest lockout** when `is_contest_active=True`, bumped `/api/health/` to `phase: 13`, and integrated **Check Risks** + alert display directly inside `PracticeWorkspacePanel` (hidden during Live Contest Mode).

- **2026-12-19 (Phase 12 — Local ML Mistake Classifier):** Implemented consent-gated, group-validated scikit-learn mistake classification (Module N):
  - Added `ml_classifier` Django app (`MLModelRun`, `ml_classifier.0001_initial`), strict static + metadata feature extractor (`NULL` vs `0` missingness indicator flags), and trainer supporting `LogisticRegression`, `DecisionTreeClassifier`, `RandomForestClassifier`, and `LinearSVC`.
  - Enforced strict opt-in consent (`allow_ml_training_consent == True` → HTTP `403` otherwise), `GroupKFold` splitting by `problem_id` to prevent cross-split leakage, and automatic promotion gating (`macro_f1 > DummyClassifier baseline`) with gitignored local `joblib` artifacts.
  - Exposed `GET /api/ml/status/`, `POST /api/ml/train/`, and `POST /api/ml/predict/`, and bumped `/api/health/` to `phase: 12`.

- **2026-12-19 (Phase 11 — Optional Local AI Mentor):** Implemented provider-independent Socratic AI Mentor (Module M):
  - Added `mentor` Django app (`MentorSession`, `mentor.0001_initial`), `BaseMentorProvider`, always-available `$0` `TemplateFallbackProvider`, and local-only `OllamaMentorProvider` (`http://127.0.0.1:11434`, default `qwen2.5-coder:1.5b`, `num_ctx: 2048` calibrated for CPU-only 16 GB RAM).
  - Enforced evidence grounding, anti-spoiler progressive hint levels (`1`: conceptual nudge, `2`: invariant/edge case, `3`: structural fix checklist), and live contest lockout (`HTTP 403` when `is_contest_submission=True`).
  - Exposed `GET /api/mentor/status/`, `POST /api/mentor/ask/`, and `GET /api/mentor/sessions/`, bumped `/api/health/` to `phase: 11`, and added `MentorPanel` inside `PracticeView` (`54` backend `pytest` tests and `13` frontend `vitest` tests passing).

- **2026-12-19 (Phase 15 — Foresight Sync Extension v0.2.0 & Live LeetCode Sync):** Completed the user-authorized MV3 Chrome extension with matte-black editorial UI and live LeetCode support:
  - Built `extension/src/adapters/leetcodeAdapter.ts` and standalone read-only `MAIN`-world `extension/src/content/leetcodeBridge.ts` to capture full Monaco editor buffers strictly on explicit `Submit` clicks or `Ctrl/Cmd+Enter` (zero keylogging, zero cookies/passwords).
  - Extracts slug, title, difficulty, topic tags, language, verdict (`AC`/`WA`/`TLE`/`MLE`/`RE`/`CE`), `runtime_ms` (`0` vs `null` fidelity), `memory_kb`, `passed_test_count`, and submission ID, ignoring stale pre-submit verdicts and transient judging states while enforcing live contest lockout on `/contest/` URLs.
  - Redesigned `popup.html`, `popup.ts`, in-page toast (`contentScript.ts`), and toolbar badge (`serviceWorker.ts`) to match Foresight's matte-black editorial design (`#101010`, `#151514`, `#F6EEE2`, `#FFC3A0`, `#FF7753`, `#AFC999`, `#EBBE7D`, `#FF9076`).
  - Updated `manifest.json` (`v0.2.0`), `vite.config.ts`, `registry.ts`, and `syncExtension.test.ts` (`6/6` tests passing, clean production `dist/` build, live-tested by user on LeetCode).

- **2026-12-18 (Phase 10 — Full Zero-Cost MVP Complete):** Implemented Custom Deterministic Foresight Intelligence Agent (Module L):
  - Added `agent` Django app (`AgentRun`, `agent.0001_initial`), typed `AgentContext`, mockable `ToolRegistry` wrapping all real deterministic engines (`StaticAnalyzerTool`, `FingerprintMatcherTool`, `KnowledgeUpdaterTool`, `RecommenderTool`, `RevisionSchedulerTool`), and rule-based `DecisionPolicy` (handling `FEEDBACK_RECONCILE` Steps 6–10 only, live contest lockout suppression, and graceful `partial_failure` degradation).
  - Implemented 10-step orchestrator (`observe → normalize → static_analysis → classify → fingerprint → memory_update → knowledge_update → recommend → revision_schedule → evaluate_improvement`) with per-step timing in ms and persisted audit trace.
  - Exposed `GET /api/agent/runs/`, `POST /api/agent/run/`, and `GET /api/agent/runs/<id>/`, bumped `/api/health/` to `phase: 10`, and added `AgentRunsPanel` inside `OverviewDashboard` (`51` backend `pytest` tests and `12` frontend `vitest` tests passing).

- **2026-12-18 (Phase 9):** Implemented Intelligent Spaced Revision Scheduler (Module J):
  - Added `revision` Django app (`RevisionItem`, `revision.0001_initial`) with reserved nullable `fsrs_stability` / `fsrs_difficulty` columns for seamless future `py-fsrs` upgrade.
  - Built `backend/revision/scheduler.py` auto-triggering items for failed problems (> 24h without AC or AC after >= 3 attempts), recurring/under-revision mistake fingerprints, and decaying weak concepts (> 21 days idle, proficiency < 70), using SM-2-inspired intervals (`1 → 3 → 7 → 14 → 30`) and ease clamping `[1.3, 2.8]`.
  - Exposed `GET /api/revision/`, `POST /api/revision/sync/`, `POST /api/revision/<id>/review/`, and `POST /api/revision/<id>/snooze/`, bumped `/api/health/` to `phase: 9`, and built `RevisionQueueSection` inside `PracticeView` (`46` backend `pytest` tests and `11` frontend `vitest` tests passing).

- **2026-12-18 (Phase 8):** Implemented Zero-LLM Personalized Recommendation Engine (Module I):
  - Added `recommendations` Django app (`RecommendationItem`, `recommendations.0001_initial`) with weighted composite scoring (`w1*MistakeMatch + w2*WeaknessUrgency + w3*DifficultyFit + w4*ContentSim + w5*RevisionPriority - w6*RecencyPenalty`), `heapq` ranking + primary-concept diversification, prerequisite DAG boosting (`CONCEPTUAL_WEAKNESS` + prerequisite `< 55`), cosine similarity, and deterministic template explanations.
  - Seeded 24 metadata-only canonical starter problems across all 18 concepts (`backend/recommendations/catalog.py`) with real public URLs, difficulty bands, and normalized tags (zero scraped problem statements).
  - Exposed `GET /api/recommendations/`, `POST /api/recommendations/refresh/`, and `PATCH /api/recommendations/<id>/feedback/`, bumped `/api/health/` to `phase: 8`, and added `RecommendationsSection` inside `PracticeView` (`43` backend `pytest` tests and `10` frontend `vitest` tests passing).

- **2026-12-18 (Phase 7):** Implemented Dynamic Knowledge Mapping & Proficiency Estimation:
  - Added `knowledge` Django app (`Concept`, `ConceptPrerequisite`, `ProblemConcept`, `UserConceptMastery`, `knowledge.0001_initial`) seeding all 18 canonical DSA concepts across Tiers 1–4, 21 prerequisite DAG edges, and deterministic platform tag aliases.
  - Built `backend/knowledge/estimator.py` implementing documented Bayesian smoothing (`alpha0=2.0`, baseline `35%`), difficulty weighting (`[800, 2600]`), recency decay (`lambda=0.015/day`), evidence confidence (`1 - exp(-0.25 * N)`), and 5 diagnostic weakness states (`INSUFFICIENT_DATA`, `LIMITED_PRACTICE`, `CONCEPTUAL_WEAKNESS`, `IMPLEMENTATION_WEAKNESS`, `PROFICIENT`).
  - Exposed `/api/knowledge/map/`, `/api/knowledge/recompute/`, and `/api/knowledge/concepts/<slug>/`, bumped `/api/health/` to `phase: 7`, and built `KnowledgeMapView` (`39` backend `pytest` tests and `9` frontend `vitest` tests passing).
- **2026-12-18 (Phase 6):** Implemented deterministic Mistake Fingerprinting & Persistent Personal Mistake Memory:
  - Added `MistakeFingerprint` and `MistakeHistorySnapshot` models plus `fingerprint`, `algorithmic_pattern`, and `ast_signature` fields on `SubmissionMistake` (`analysis.0002`).
  - Built `backend/analysis/fingerprinting.py` with Tree-sitter C++ identifier-stripped AST normalization, equivalence pattern mapping, L2-normalized sparse feature vectors + cosine similarity matching (`>= 0.82`), daily snapshots, and anti-premature-resolution lifecycle evaluation (`>= 2` independent clean distinct problems → `improving`, `>= 4` spanning `>= 14` days → `resolved`, same-problem retries ignored).
  - Exposed `/api/mistakes/fingerprints/`, `/api/mistakes/fingerprints/<id>/`, and `/api/mistakes/fingerprints/rebuild/`, bumped `/api/health/` to `phase: 6`, and built `MistakeMemorySection` inside `MistakeIntelligenceView`.
- **2026-12-18 (Automated Capture Workflow: Foresight Sync, Practice Workspace, VS Code Companion & Submission Evolution):**
  - Backend: Added idempotent `client_submission_uuid` deduplication (`submissions.0002`), `POST /api/submissions/sync-capture/` (auto-triggers C++ static analysis when not in contest mode and enforces live contest lockout when `is_contest_submission=true`), `GET /api/submissions/sync-status/`, and `GET /api/submissions/<id>/evolution/` (`backend/submissions/evolution.py`) comparing previous vs. current attempt diffs, resolved/persisting/new findings, and complexity deltas (`33` backend `pytest` tests passing).
  - Chrome MV3 Extension (`extension/`): Built modular TypeScript MV3 companion (`localMockAdapter`, gated external adapter policy, submit-only `snapshotManager`, bounded `verdictObserver`, `normalizer`, `authManager`, persistent `chrome.storage.local` + `chrome.alarms` retry `syncQueue`, pause/resume toggle, popup UI) verified against local `mock-judge/` (`3` extension `vitest` tests + `dist/` production build passing).
  - Workspace, Evolution UI & VS Code Companion: Added auto-saved **Foresight Practice Workspace** + **Live Contest Mode** lockout and **Submission Evolution** diff/findings comparator inside `frontend/src/components/SubmissionsView.tsx`, plus standalone local-first `companion/vscode-foresight/` VS Code extension.
- **2026-12-17 (Phase 5):** Implemented C++ static analysis engine and 6-layer mistake taxonomy:
  - Installed `tree-sitter==0.27.0` and `tree-sitter-cpp==0.23.4` (`cp314-win_amd64` verified).
  - Built in-process Tree-sitter AST parser (`<= 100 KB`, `<= 5000` lines, zero execution), isolated `cppcheck` & `clang++ --analyze` wrappers (with include-path sanitization, `shell=False`, `5s` timeout, and graceful fallback when absent), 12 C++ DSA rules, and conservative complexity estimation.
  - Created `MistakeCategory` (18 seeded categories), `SubmissionAnalysis`, and `SubmissionMistake` (`analysis.0001_initial`) separating 6 epistemic layers with user `Confirm / Dismiss / Reclassify` feedback.
  - Added `MistakeIntelligenceView` and inline analysis inside `SubmissionsView` (`31` backend `pytest` tests and `5` frontend `vitest` tests passing; Vite build verified).
- **2026-12-17 (Phase 4):** Implemented submission & verdict analytics dashboard:
  - Added deterministic `compute_user_submission_analytics` (`GET /api/submissions/analytics/?days=&platform=`) computing submission acceptance vs. distinct problem solve rate, 1st-attempt AC rate, `NULL`-safe runtime/memory averages with sample counts, verdict distribution, daily timeline, top tags, and Codeforces contest rating history.
  - Added `recharts` to `frontend/` and built `OverviewAnalytics` with dark-first interactive charts and honest empty states (`21` backend `pytest` tests and `3` frontend `vitest` tests passing; Vite production build verified).
- **2026-12-17 (Phase 3):** Implemented platform adapters and normalized submission ingestion:
  - Added `requests==2.34.2` and `cryptography==51.0.1` (Fernet encryption for optional Codeforces API credentials).
  - Built `BasePlatformAdapter`, `CodeforcesAdapter` (`user.info`, `user.rating`, `user.status`, `problemset.problems`, `apiSig` SHA-512 signing for optional `includeSources=true`, `>= 2.1s` pacing + retries), and non-scraping `parse_problem_url`.
  - Created `PlatformAccount`, `Problem`, and `Submission` models (`platforms.0001_initial`, `submissions.0001_initial`) preserving `NULL` vs `0` telemetry, deduplication, `<= 100 KB` untrusted code caps, and chronological `attempt_sequence`.
  - Added manual/file upload, `attach-code`, CSV, and JSON import endpoints plus `IntegrationsView` and `SubmissionsView` UI (`19` backend `pytest` tests and `3` frontend `vitest` tests passing; Vite build verified).
- **2026-12-17 (Phase 2):** Implemented authentication, onboarding, and personalized settings:
  - Added `djangorestframework-simplejwt==5.5.1` with access/refresh rotation and server-side token blacklisting on logout.
  - Added `UserProfile` (`accounts.0002_userprofile`) with preferred languages, experience level, learning/interview goals, daily targets, ranking weights, and opt-in privacy consent flags.
  - Implemented `/api/auth/{register,login,refresh,logout,me}/`, `/api/profile/`, `/api/profile/onboarding/`, and `/api/profiles/<pk>/` with `IsOwner` isolation and `AuthRateThrottle`.
  - Built React `AuthScreen`, `OnboardingWizard`, `SettingsView`, and session-aware `App` shell (`10` backend `pytest` tests and `2` frontend `vitest` tests passing; Vite production build verified).
- **2026-12-17 (Phase 1):** Initialized backend & frontend foundation:
  - Created `.gitignore`, `.env.example`, and Python `3.14.0` virtual environment (`.venv`).
  - Configured Django `6.1.4` + DRF `3.18.3` with custom `accounts.User` model (`AUTH_USER_MODEL = "accounts.User"`) prior to initial migrations (`accounts.0001_initial`).
  - Implemented `GET /api/health/` checking live DB connectivity (`200` / `503`).
  - Scaffolded React + TypeScript + Vite + Tailwind v4 dark-first 9-nav shell (`4` backend `pytest` tests and `2` frontend `vitest` tests passing; Vite production build verified).
- **2026-12-17 (Phase 0):** Completed comprehensive Phase 0 planning suite:
  - Inspected workspace and local Windows hardware (`i5-1334U`, `15.65 GB` RAM, `Python 3.14.0`, `Node v22.17.0`, `g++`).
  - Verified Codeforces API methods (`user.info`, `user.rating`, `user.status`, `problemset.problems`, authorized `includeSources=true`) and API limitations across LeetCode, CodeChef, AtCoder, GeeksforGeeks, and HackerRank.
  - Analyzed 7 competitors (`Codolio`, `LeetAnalyze`, `CodeCoach`, `LeetTrack`, `Codeforces Tracker`, `CF Analytics`, `NeetCode`) and defined 8 differentiators.
  - Authored all 19 architectural/design/evaluation specifications under `docs/` with Mermaid diagrams and epistemic status markers.
