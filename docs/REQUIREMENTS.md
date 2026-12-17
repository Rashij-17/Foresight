# Foresight — Requirements Specification (Modules A–O)

This document formalizes all functional and non-functional requirements across Modules A through O, tracing each capability to its target delivery phase.

---

## 1. Functional Requirements by Module

| Module | ID | Requirement | Target Phase |
| :--- | :--- | :--- | :--- |
| **A: Auth & Profiles** | **FR-A1** | Register, log in, log out, refresh/revoke tokens using a **custom Django `User` model** configured prior to initial migrations. | Phase 2 |
| **A: Auth & Profiles** | **FR-A2** | Onboarding flow capturing preferred languages, experience level, learning goals, interview-prep goals, daily practice targets, and privacy/AI settings. | Phase 2 |
| **A: Auth & Profiles** | **FR-A3** | Strict multi-tenant isolation: every user's submissions, code, mistakes, fingerprints, and mastery records remain private and owner-scoped. | Phase 2 |
| **B: Platform Adapters** | **FR-B1** | Independent adapter interface (`BasePlatformAdapter`) decoupling core domain models from external platforms. | Phase 3 |
| **B: Platform Adapters** | **FR-B2** | Codeforces official API adapter: `user.info`, `user.rating`, `user.status`, `problemset.problems`, plus optional user-authorized `includeSources=true` using encrypted user-supplied API key/secret. | Phase 3 |
| **B: Platform Adapters** | **FR-B3** | First-class fallback ingestion: manual submission entry, C++ source file upload, CSV import, problem URL metadata parsing (non-bypass), and user-authorized JSON import. | Phase 3 |
| **B: Platform Adapters** | **FR-B4** | Additional adapters (AtCoder via official/community JSON, LeetCode/CodeChef/GFG/HackerRank via authorized import/extension). | Phase 14–15 |
| **C: Submission Tracking** | **FR-C1** | Normalized submission record: submission ID, user, platform, problem ID/title/difficulty/tags, language, source code (optional), timestamp, verdict, runtime, memory, passed test count, attempt sequence. | Phase 3–4 |
| **C: Submission Tracking** | **FR-C2** | Track both successful (`AC`) and unsuccessful attempts; compute per-(user, problem) attempt sequence; deduplicate imports via `(user, platform, external_id)` and code hashes. | Phase 3–4 |
| **C: Submission Tracking** | **FR-C3** | **Null vs. Zero distinction:** Store `NULL` (`None`) when runtime, memory, or `passed_test_count` is unavailable; never coerce missing metrics to `0`. | Phase 3 |
| **D: Code Analysis Engine** | **FR-D1** | Initial C++ support using **Tree-sitter**, **Cppcheck**, **Clang Static Analyzer**, and **custom DSA-specific static rules**. Python & Java added in later phases. | Phase 5 (C++), Phase 14+ (Py/Java) |
| **D: Code Analysis Engine** | **FR-D2** | Detect/flag: uninitialized variables, potential out-of-bounds access, off-by-one errors, incorrect loop boundaries, potential integer overflow, missing return statements, suspicious vector initialization, unnecessary auxiliary data structures, suspicious nested loops, missing recursive base cases, potential infinite loops, redundant computations. | Phase 5 |
| **D: Code Analysis Engine** | **FR-D3** | Estimate time/space complexity conservatively when sufficient structural evidence exists; explicitly return `INSUFFICIENT_EVIDENCE` when bounds are dynamic/ambiguous. Never assume every nested loop is $O(n^2)$ or that platform tags dictate the only valid algorithm. | Phase 5 |
| **D: Code Analysis Engine** | **FR-D4** | Never execute or link-and-run untrusted user code on the application server; isolate any external static analyzer CLI invocations with strict timeouts, memory caps, and no arbitrary filesystem/network access. | Phase 5 |
| **E: Mistake Classification** | **FR-E1** | Separate findings into 6 distinct layers: Confirmed Platform Verdicts, Static Analysis Findings, Inferred Root Causes, User-Confirmed Mistakes, Conceptual Knowledge Gaps, Optimization Opportunities. | Phase 5 |
| **E: Mistake Classification** | **FR-E2** | Support full category taxonomy (Algorithm selection, Complexity, Data structure selection, Edge cases, Logical errors, Implementation errors, Initialization, Boundary conditions, Recursion, Integer overflow, Memory management, Conceptual understanding, plus `UNKNOWN_INSUFFICIENT_EVIDENCE`). | Phase 5 |
| **E: Mistake Classification** | **FR-E3** | Every inferred finding outputs: category, evidence, code location (`start_line`, `end_line`), explanation, confidence/evidence level, and suggested corrective action. | Phase 5 |
| **F: Mistake Fingerprinting** | **FR-F1** | Generate deterministic structural + conceptual mistake fingerprints combining category, normalized AST features, structural hash, algorithmic pattern, verdict, concepts, static flags, and user confirmation. | Phase 6 |
| **F: Mistake Fingerprinting** | **FR-F2** | Match/cluster similar fingerprints across distinct problems and topics using cosine similarity and deterministic equivalence rules. | Phase 6 |
| **G: Mistake Memory** | **FR-G1** | Persist per-user mistake occurrences, fingerprints, frequencies, first/last seen timestamps, related problems, severity, evidence level, and improvement history. | Phase 6 |
| **G: Mistake Memory** | **FR-G2** | Allow users to inspect, confirm, dismiss, or reclassify findings; classify fingerprint lifecycle (`Newly detected`, `Recurring`, `Under revision`, `Improving`, `Resolved`, `Insufficient evidence`). Never mark `Resolved` after a single `AC`. | Phase 6 |
| **H: Knowledge Mapping** | **FR-H1** | Maintain dynamic concept proficiency across 17+ DSA concepts with a documented deterministic formula (no arbitrary percentages). | Phase 7 |
| **H: Knowledge Mapping** | **FR-H2** | Classify topic diagnostics into: `Conceptual weakness`, `Implementation weakness`, `Limited practice`, or `Insufficient data`. | Phase 7 |
| **I: Recommendations** | **FR-I1** | Zero-LLM content-based recommender using cosine similarity, TF-IDF (only on appropriately licensed text/metadata), weighted ranking, priority queues, and prerequisite graph mapping. | Phase 8 |
| **I: Recommendations** | **FR-I2** | Provide explicit natural-language reasons per recommendation; suppress already-solved problems unless scheduled for revision; support configurable ranking weights and user feedback. | Phase 8 |
| **J: Revision System** | **FR-J1** | Spaced repetition scheduler for failed problems, recurring mistake fingerprints, weak concepts, and key patterns using a transparent SM-2-inspired formula initially (Py-FSRS in later phase). | Phase 9 |
| **K: Predictive Alerts** | **FR-K1** | Pre-submit risk warnings grounded in user's personal mistake memory; prioritize checklists/hints (no full solutions); distinguish preventive warnings from detected bugs; **auto-disable during live contests**. | Phase 13 & 15 |
| **L: Intelligence Agent** | **FR-L1** | Custom deterministic Python agent orchestrating the 10-step analysis-to-recommendation workflow with persistent state, tool interfaces, structured I/O, logging, error recovery, and user feedback hooks (no CrewAI/LangGraph). | Phase 10 |
| **M: Local AI Mentor** | **FR-M1** | Provider-independent interface supporting optional local **Ollama** (`Qwen2.5-Coder` 1.5B/3B/7B) with automatic template fallback when unavailable; strictly grounded in stored submission/mistake evidence; opt-in only for any external calls. | Phase 11 |
| **N: Custom ML Model** | **FR-N1** | Train and evaluate supervised mistake classifiers (LogReg, Random Forest, Decision Trees, SVM, Gradient Boosting) using labeled/user-confirmed data with strict problem/user-grouped train/test splits and explicit consent. | Phase 12 |
| **O: Analytics Dashboard** | **FR-O1** | Dark-first (light toggle) dashboard with Recharts visualizations across 9 main views, highlighting **mistake recurrence reduction over time**. | Phase 4–10 |

---

## 2. Non-Functional Requirements

| Category | Requirement | Target / Control |
| :--- | :--- | :--- |
| **Zero Paid APIs** | Core platform must operate at \$0/month with zero mandatory external LLM keys or paid SaaS dependencies. | Deterministic engines + SQLite/free Postgres + local Ollama optional |
| **Untrusted Code Safety** | Never execute user code; isolate static analyzer subprocesses (`cppcheck`, `clang --analyze`) with no network, read-only temp dir, strict timeouts (`<= 5s`), and payload size limit (`<= 100 KB`). | AST + static analysis only; zero execution |
| **Privacy & Consent** | User isolation (`request.user` object permissions), optional encrypted storage for CF API keys, zero collection of platform passwords/cookies, no external LLM transmission without explicit opt-in. | Encrypted secrets, opt-in flags, `.env` secrets |
| **Explainability** | No black-box percentages or silent guesses; every score and recommendation exposes its contributing factors and evidence. | Documented formulas + JSON `reason_breakdown` |
| **Performance** | Standard dashboard queries `< 300 ms`; single C++ submission static analysis `< 3 s` synchronously (Tree-sitter `< 100 ms`, Cppcheck/Clang bounded). | Indexed DB queries + bounded timeouts |
| **Portability** | Smooth execution on Windows PowerShell + Python venv locally, and containerized Linux/PostgreSQL in deployment. | Standard Django ORM + Docker option later |
| **Testability** | Every phase includes automated unit, integration, and regression tests before advancing. | `pytest`, Django `APITestCase`, Vitest/RTL |
