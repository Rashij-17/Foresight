# Foresight

> **Learn from your past. Code better in the future.**

**Foresight** is an original, privacy-conscious, zero-cost-first **personalized coding intelligence platform** that moves beyond problem counts and streaks to build a continuous personal mistake memory—identifying recurring coding failures, fingerprinting underlying root causes across platforms, tracking genuine improvement over time, and recommending targeted practice without requiring any paid AI APIs.

---

## Current Status

**Phase 6 (Mistake Fingerprinting & Persistent Personal Mistake Memory) is complete.**  
- Backend: In-process `tree-sitter-cpp` AST parser + canonical identifier-stripped fingerprinting, sparse cosine similarity matching (`>= 0.82`), `MistakeFingerprint` & `MistakeHistorySnapshot` persistence, anti-premature-resolution lifecycle evaluation (`newly_detected` → `recurring` → `under_revision` → `improving` → `resolved`), idempotent `POST /api/submissions/sync-capture/`, and `GET /api/submissions/<id>/evolution/`.
- Frontend: Midnight Aurora dark UI, **Personal Mistake Memory** lifecycle dashboard & AST token/timeline inspector inside **Mistake Intelligence**, **Practice Workspace** (auto-saved browser draft + 1-click auto-analysis + contest lockout), and **Submission Evolution** diff comparator.
- Companions & Safe Harness: Chrome MV3 **Foresight Sync** (`extension/`), local **`mock-judge/`** test harness (external platform extraction remains disabled without explicit platform permission), and **`companion/vscode-foresight/`** VS Code extension.
- Next up: **Phase 7 (Knowledge Mapping & Proficiency Estimation)**.

---

## What Makes Foresight Different

1. **Cross-Platform Personal Mistake Memory:** Unifies Codeforces official sync with compliant manual/file/CSV imports across platforms.
2. **Code-Level & Concept-Level Mistake Fingerprinting:** Links structurally similar bugs (e.g., off-by-one boundary errors) across unrelated problems and topics.
3. **Six-Layer Epistemic Honesty:** Strictly separates confirmed platform verdicts, static analyzer findings, inferred root causes, user-confirmed mistakes, conceptual gaps, and optimization opportunities.
4. **100% Zero-Paid-API Core:** Static C++ analysis (Tree-sitter + Cppcheck + Clang Static Analyzer + DSA rules), deterministic Python intelligence agent, statistical knowledge mapping, and content-based + prerequisite-DAG recommendations run completely without LLMs.
5. **Improvement Over Vanity Metrics:** Tracks whether the learner is **actually repeating previously identified mistakes less frequently** across independent attempts.
6. **Local-First Optional AI & ML:** Optional local Ollama mentor (`Qwen2.5-Coder`) and custom Scikit-learn classifier added in later phases with explicit consent and offline fallbacks.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, Recharts |
| **Backend & Agent** | Python, Django, Django REST Framework, Custom Deterministic Agent |
| **Database** | SQLite (local dev) -> PostgreSQL (production) |
| **Static Analysis (C++ First)** | Tree-sitter, Cppcheck, Clang Static Analyzer, Custom DSA Rules |
| **ML & Recommendations** | NumPy, Pandas, Scikit-learn, TF-IDF / Cosine Similarity, Prerequisite DAG |
| **Optional AI Mentor (Later)** | Local Ollama (`Qwen2.5-Coder` 1.5B/3B/7B) + Template Fallback |
| **Testing & Tooling** | Pytest, Django Automated Tests, Vitest/RTL, Git, Windows PowerShell |

---

## Documentation Index (`docs/`)

| Document | Focus |
| :--- | :--- |
| [PROJECT_OVERVIEW.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/PROJECT_OVERVIEW.md) | Vision, problem statement, philosophy & epistemic standard |
| [COMPETITOR_ANALYSIS.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/COMPETITOR_ANALYSIS.md) | Benchmark against 7 existing products & Foresight differentiation |
| [REQUIREMENTS.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/REQUIREMENTS.md) | Functional & non-functional requirements across Modules A–O |
| [MVP_SCOPE.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/MVP_SCOPE.md) | Zero-cost PoC & MVP boundary vs. later phases |
| [PLATFORM_FEASIBILITY.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/PLATFORM_FEASIBILITY.md) | Verified API capabilities (`Codeforces`, `AtCoder`, `LeetCode`, `CodeChef`, `GFG`, `HackerRank`) & risks |
| [SYSTEM_DESIGN.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/SYSTEM_DESIGN.md) | Modular monolith architecture, data flow, analysis pipeline & UI spec |
| [DATABASE_DESIGN.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/DATABASE_DESIGN.md) | ER diagram, schema tables, custom User model & invariants |
| [MISTAKE_TAXONOMY.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/MISTAKE_TAXONOMY.md) | 6 epistemic layers, mistake categories & C++ static rule suite |
| [MISTAKE_FINGERPRINTING.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/MISTAKE_FINGERPRINTING.md) | Structural AST fingerprinting, cosine matching & memory lifecycle |
| [KNOWLEDGE_MAPPING.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/KNOWLEDGE_MAPPING.md) | 18-concept map, proficiency math & weakness typology |
| [RECOMMENDATION_ENGINE.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/RECOMMENDATION_ENGINE.md) | Content-based + DAG recommender & spaced revision (`SM-2` -> `py-fsrs`) |
| [AGENT_DESIGN.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/AGENT_DESIGN.md) | Custom deterministic 10-step Python Intelligence Agent |
| [AI_ARCHITECTURE.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/AI_ARCHITECTURE.md) | Optional local Ollama mentor, Scikit-learn classifier & predictive alerts |
| [SECURITY_AND_PRIVACY.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/SECURITY_AND_PRIVACY.md) | Untrusted code containment, encryption, consent & contest fair-play |
| [COST_ANALYSIS.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/COST_ANALYSIS.md) | Zero-cost architecture, verified local hardware & free-tier hosting limits |
| [EVALUATION_PLAN.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/EVALUATION_PLAN.md) | Success metrics, Rule vs. ML vs. Hybrid ablation & anti-leakage protocol |
| [DEVELOPMENT_ROADMAP.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/DEVELOPMENT_ROADMAP.md) | 16-phase incremental engineering roadmap |
| [DECISIONS.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/DECISIONS.md) | Architectural Decision Records (ADRs) |
| [PROGRESS.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/docs/PROGRESS.md) | Live milestone & progress tracker |
