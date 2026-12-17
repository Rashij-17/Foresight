# Foresight — Project Overview

> **Tagline:** *Learn from your past. Code better in the future.*

---

## 1. Executive Summary

**Foresight** is an original, privacy-conscious, zero-cost-first **personalized coding intelligence platform** built at the intersection of **Artificial Intelligence**, **Developer Tools**, and **Educational Technology**.

Existing competitive programming trackers and interview-prep dashboards measure **activity**—problems solved, daily streaks, contest rating deltas, and topic counts. While motivating, those metrics do not answer the question that actually governs engineering growth:

> *Why do I keep failing on the same types of bugs, time limits, and edge cases across different problems and platforms—and am I actually repeating those mistakes less often over time?*

Foresight shifts the unit of learning from **problem completion** to **personal mistake memory**. Every submission (failed or accepted) is treated as structured evidence that updates an evolving model of how a programmer thinks, where their implementations break, and which concepts need targeted reinforcement.

---

## 2. Core Problem Statement

Programmers practicing across LeetCode, Codeforces, CodeChef, GeeksforGeeks, HackerRank, and AtCoder repeatedly suffer from recurring failure modes:

- **Algorithmic & Complexity Failures:** Wrong algorithm selection, suboptimal data structures, `TLE` from hidden quadratic loops, `MLE` from oversized allocations.
- **Implementation & Boundary Bugs:** Off-by-one errors, incorrect loop termination (`<` vs. `<=`), uninitialized variables, missing recursive base cases, integer overflow in 32-bit types.
- **Edge-Case & Conceptual Blind Spots:** Missing empty/single-element/negative guards, conflating greedy feasibility with DP optimality, or repeating the same boundary mistake across unrelated topics.

Because judge verdicts (`WA`, `TLE`, `MLE`, `RE`, `CE`) are coarse and fragmented across platforms, learners lack a continuous, cross-platform memory of their *own* failure patterns.

---

## 3. Core Philosophy & Differentiation

Foresight is built around eight architectural pillars:

1. **Cross-Platform Personal Mistake Memory:** Unified normalized submission and mistake history across platforms via modular adapters and manual/file imports.
2. **Code-Level & Concept-Level Mistake Fingerprinting:** Recognizes the *same underlying mistake* (e.g., inclusive upper-bound indexing) even when it surfaces across a binary search, sliding window, and array problem.
3. **Evidence-Based Root-Cause Classification:** Strictly separates **verified facts** (platform verdicts, static analyzer diagnostics) from **inferred hypotheses** (probable root causes with confidence levels and code locations).
4. **Zero-Paid-API Core:** Fully functional offline and at \$0 using deterministic AST analysis, static analyzers, statistical mastery modeling, Scikit-learn/TF-IDF ranking, and a deterministic Python intelligence agent.
5. **Adaptive Targeted Practice & Revision:** Recommends problems based on *specific recurring mistakes* and decays/schedules revisions via spaced repetition.
6. **Measuring True Improvement:** Tracks the north-star metric: **mistake recurrence reduction across independent attempts**—never marking a weakness "resolved" from a single lucky `AC`.
7. **Privacy-Conscious, Local-First AI:** Optional natural-language mentoring runs locally via Ollama (`Qwen2.5-Coder`), grounded strictly in deterministic evidence, with zero external data sharing by default.
8. **Predictive Mistake Prevention (Later Phase):** Warns learners of personal historical risks *before* submission while automatically disabling assistance during live contests to preserve fair play.

---

## 4. Epistemic Classification Standard

Throughout every planning document, Foresight explicitly distinguishes four status labels:

| Label | Meaning | Example |
| :--- | :--- | :--- |
| **Verified Capability** | Checked against official docs, local environment inspection, or implemented code | Codeforces `user.status` supports `includeSources=true` only with signed API credentials belonging to the handle owner; local machine has 15.65 GB RAM and Python 3.14.0 |
| **Design Proposal** | Planned architecture, schema, or algorithm awaiting Phase 1+ build & testing | Deterministic 10-step Intelligence Agent, 6-layer mistake taxonomy, composite recommendation formula |
| **Assumption** | Explicit engineering premise requiring validation during build/evaluation | Users will supply C++ source code via authorized CF API keys or manual paste/upload in MVP; Python 3.14 wheel availability for ML/Tree-sitter needs verification in Phase 1 |
| **Future Enhancement** | Post-MVP capability deferred to Phases 6–16 | Custom Scikit-learn classifier, Ollama mentor, predictive pre-submit alerts, Chrome extension |

---

## 5. Technology Stack Summary

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, Recharts | Dark-first developer UI, interactive code/mistake inspection, Recharts analytics |
| **Backend** | Python, Django, Django REST Framework | Modular monolith REST API, custom `User` model, service layer, deterministic agent |
| **Database** | SQLite (local dev) / PostgreSQL (prod) | Zero-friction local setup with clean ORM migration to PostgreSQL |
| **Static Code Analysis** | Tree-sitter, Cppcheck, Clang Static Analyzer, Custom DSA rules | Untrusted C++ AST parsing and static diagnostics (never executes user code) |
| **ML & Recommendations** | NumPy, Pandas, Scikit-learn | TF-IDF, cosine similarity, feature vectors, later custom mistake classifier |
| **Agent & Optional AI** | Custom Python Deterministic Agent; Optional Ollama (`Qwen2.5-Coder`) | Workflow orchestration without LLM dependency; optional local natural-language mentor |
| **Testing & Tooling** | Pytest, Django TestCase, Vitest/RTL, Git, Windows PowerShell | Automated backend/frontend verification and incremental delivery |

---

## 6. Documentation Map

- [COMPETITOR_ANALYSIS.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/COMPETITOR_ANALYSIS.md) — Competitive landscape & Foresight differentiation
- [REQUIREMENTS.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/REQUIREMENTS.md) — Functional & non-functional requirements (Modules A–O)
- [MVP_SCOPE.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/MVP_SCOPE.md) — Strict zero-cost MVP boundary vs. later phases
- [PLATFORM_FEASIBILITY.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/PLATFORM_FEASIBILITY.md) — Verified API capabilities, rate limits & integration strategy
- [SYSTEM_DESIGN.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/SYSTEM_DESIGN.md) — Modular monolith architecture & data flow diagrams
- [DATABASE_DESIGN.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/DATABASE_DESIGN.md) — ER diagram, tables, custom user model & data invariants
- [MISTAKE_TAXONOMY.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/MISTAKE_TAXONOMY.md) — 6-layer epistemic separation & mistake categories
- [MISTAKE_FINGERPRINTING.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/MISTAKE_FINGERPRINTING.md) — AST fingerprinting, similarity & persistent mistake memory
- [KNOWLEDGE_MAPPING.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/KNOWLEDGE_MAPPING.md) — Concept taxonomy, proficiency math & weakness diagnostics
- [RECOMMENDATION_ENGINE.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/RECOMMENDATION_ENGINE.md) — Content-based filtering, prerequisite DAG, ranking & spaced revision
- [AGENT_DESIGN.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/AGENT_DESIGN.md) — Deterministic Foresight Intelligence Agent workflow
- [AI_ARCHITECTURE.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/AI_ARCHITECTURE.md) — Local-first Ollama mentor, ML classifier & predictive alerts
- [SECURITY_AND_PRIVACY.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/SECURITY_AND_PRIVACY.md) — Untrusted code containment, auth, secrets & fair-play controls
- [COST_ANALYSIS.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/COST_ANALYSIS.md) — Zero-cost guarantee, local hardware assessment & free hosting limits
- [EVALUATION_PLAN.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/EVALUATION_PLAN.md) — Success metrics, ablation baselines & anti-leakage protocol
- [DEVELOPMENT_ROADMAP.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/DEVELOPMENT_ROADMAP.md) — 16-phase incremental roadmap
- [DECISIONS.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/DECISIONS.md) — Architectural Decision Records (ADRs)
- [PROGRESS.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/PROGRESS.md) — Live milestone log
