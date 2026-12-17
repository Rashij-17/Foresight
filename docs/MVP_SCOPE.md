# Foresight — Zero-Cost MVP Scope Definition

> **Purpose:** Establish a disciplined, realistic MVP boundary that a single CS student can build, verify, and demonstrate at **\$0 cost** without sacrificing Foresight's core differentiation.

---

## 1. MVP Philosophy

A common failure mode for ambitious portfolio projects is attempting all 15 modules simultaneously before a single end-to-end flow works. Foresight avoids this by defining a **Two-Stage Core Delivery**:

1. **Proof-of-Concept Core (Phases 1–6 & 8):** Delivers the essential Foresight loop—real Codeforces import, C++ static analysis, mistake classification, mistake fingerprinting, persistent mistake memory, and zero-LLM recommendations.
2. **Complete Zero-Cost MVP (Phases 1–10):** Adds Knowledge Mapping (Phase 7), Spaced Revision Scheduling (Phase 9), and the deterministic Foresight Intelligence Agent orchestrator (Phase 10), completing all core non-AI-mentor modules.

---

## 2. In-Scope vs. Deferred Matrix

| Capability | Proof-of-Concept Core (Phases 1–6, 8) | Full Zero-Cost MVP (Phases 1–10) | Post-MVP / Future (Phases 11–16) |
| :--- | :--- | :--- | :--- |
| **Auth & Custom User Model** | Register, login, JWT/session auth, onboarding profile | Same + full settings & export | — |
| **Platform Ingestion** | Codeforces API (`user.info`, `user.rating`, `user.status`, `problemset.problems`, optional authorized `includeSources`) + Manual/C++ file/CSV/URL import | Same | AtCoder, LeetCode, CodeChef, GfG, HackerRank adapters; Browser Extension |
| **Languages Analyzed** | **C++ only** (Tree-sitter + Cppcheck + Clang Static Analyzer + DSA rules) | **C++ only** | Python & Java analyzers |
| **Mistake Taxonomy** | 6-layer separation + core C++ rules (overflow, boundaries, init, nested loops, recursion base case, OOB, DS mismatch) + `UNKNOWN_INSUFFICIENT_EVIDENCE` | Full initial taxonomy + user confirm/dismiss/reclassify | Custom trained ML classifier augmenting rules |
| **Mistake Fingerprinting** | Deterministic AST + verdict + concept structural fingerprints + cosine matching | Same + lifecycle state transitions (`Newly detected` -> `Resolved`) | Clustering refinement |
| **Knowledge Mapping** | Basic topic verdict stats | Full 17-concept proficiency model + weakness typology (`Conceptual` vs `Implementation`) | Cross-platform difficulty calibration |
| **Recommendation Engine** | Content-based cosine similarity + mistake-relevance ranking + explanations | Full configurable formula + prerequisite DAG + user feedback loop | Collaborative/ML re-ranking |
| **Revision System** | — | Transparent SM-2-inspired spaced repetition for problems, fingerprints & concepts | Py-FSRS upgrade |
| **Intelligence Agent** | Sequential service calls | **Deterministic Python Intelligence Agent** with persistent run state, logs, tool registry & error recovery | Adaptive strategy tuning |
| **Analytics Dashboard** | Overview, Submissions, Mistake Intelligence, Recommendations | Full 9-tab UI (with AI Mentor tab gracefully showing local-setup/disabled state) | Pre-submit alerts tab/widget & extension sync |
| **Local AI Mentor (Ollama)** | — | Interface stub / template fallback only | Optional Ollama (`Qwen2.5-Coder` 1.5B/3B) grounded explanations |
| **Custom ML Model** | — | — | Scikit-learn training/eval pipeline (Phase 12) |
| **Predictive Prevention** | — | — | Pre-submit editor risk detector + contest lock (Phase 13) |

---

## 3. Explicit Non-Goals in MVP

To protect schedule quality, security, and zero-cost constraints, the MVP will **explicitly NOT**:

1. Execute or compile-and-run submitted user code against test suites.
2. Call any paid cloud LLM API (OpenAI, Anthropic, Gemini paid tier, etc.).
3. Scrape HTML behind Cloudflare/anti-bot walls or collect third-party passwords/cookies.
4. Claim 100% accuracy on automated Big-O complexity or root causes; uncertain findings always carry confidence labels or `UNKNOWN_INSUFFICIENT_EVIDENCE`.
5. Introduce Redis, Celery, microservices, CrewAI, or LangGraph prematurely.

---

## 4. MVP Acceptance Criteria (Proof of Concept Gate)

Before moving past the core MVP milestones, Foresight must pass an end-to-end verification on real data:

1. Sync a real Codeforces handle's `user.info`, `user.rating`, and `user.status` history without rate-limit errors, preserving `NULL` vs. `0` metrics accurately.
2. Accept C++ source code (via authorized `includeSources` or manual paste/upload) and detect at least 5 real mistake classes (e.g., 32-bit `int` overflow, uninitialized variable, off-by-one/out-of-bounds loop, missing recursive base case, unmemoized branching/nested loop complexity risk).
3. Persist identical structural mistakes across two *different* problems under the same **Mistake Fingerprint** and increment its recurrence counter.
4. Recommend relevant practice problems targeting that active fingerprint with a clear human-readable explanation—with **zero LLM dependencies**.
5. Pass automated backend tests (`pytest` / Django tests) and frontend smoke tests with zero critical security gaps.
