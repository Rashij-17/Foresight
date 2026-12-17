# Foresight — System Design & Architecture

This document defines Foresight's modular monolith architecture, data flow pipelines, static analysis isolation model, and UI/UX design system.

---

## 1. Architectural Style: Modular Monolith

Foresight uses a **Modular Monolith** built on **Django + Django REST Framework** paired with a **React + TypeScript + Vite** Single-Page Application (SPA):

- **Why Modular Monolith over Microservices?**
  - Single transactional database boundary (SQLite locally -> PostgreSQL in production) for submissions, fingerprints, knowledge profiles, and recommendations.
  - Zero distributed IPC/broker overhead during Phases 1–10 on Windows PowerShell.
  - Clean internal Django app boundaries (`accounts`, `platforms`, `submissions`, `analysis`, `fingerprinting`, `knowledge`, `recommendations`, `revisions`, `agent`, `ai_mentor`, `ml_models`) allow future worker extraction without rewriting domain logic.

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph UI["Frontend SPA (React + TypeScript + Vite + Tailwind + Recharts)"]
        Nav["9 Views: Overview, Submissions, Mistake Intelligence, Knowledge Map,<br/>Recommendations, Revision, AI Mentor, Integrations, Settings"]
        Ext["Phase 15: Browser Extension (User-Authorized)"]
    end

    subgraph API["Django + DRF REST API Gateway (JWT / Owner-Scoped)"]
        AuthAPI["accounts API"]
        PlatAPI["platforms & integrations API"]
        SubAPI["submissions & import API"]
        IntelAPI["mistake intelligence & memory API"]
        KnowAPI["knowledge map & analytics API"]
        RecAPI["recommendations & revision API"]
        AgentAPI["agent orchestration API"]
        MentorAPI["Phase 11: optional AI mentor API"]
    end

    subgraph AgentLayer["Foresight Intelligence Agent (Module L — Deterministic Python)"]
        Orchestrator["AgentWorkflowRunner<br/>(Persistent State, Tool Registry, Logs, Recovery)"]
    end

    subgraph Engines["Deterministic Core Engines (Zero Paid LLM Dependency)"]
        Adapters["Platform Adapters (Codeforces, Manual/CSV/File, Future AtCoder)"]
        Normalizer["Data Normalization & Deduplication Layer"]
        StaticEngine["C++ Analysis Engine<br/>(Tree-sitter + Cppcheck + Clang SA + DSA Rules)"]
        Classifier["6-Layer Mistake Classification Engine"]
        Fingerprinter["Mistake Fingerprinting & Similarity Engine"]
        Memory["Persistent Personal Mistake Memory"]
        Knowledge["Knowledge Mapping & Weakness Diagnostics"]
        RecEngine["Content-Based + DAG Prerequisite Recommender"]
        RevEngine["Spaced Revision Scheduler (SM-2 -> Py-FSRS)"]
    end

    subgraph OptionalAI["Optional & Later-Phase Intelligence"]
        ML["Phase 12: Scikit-learn Mistake Classifier"]
        Predictor["Phase 13: Pre-Submit Risk Predictor (Contest-Gated)"]
        Ollama["Phase 11: Local Ollama Adapter (Qwen2.5-Coder) + Template Fallback"]
    end

    subgraph Storage["Persistence Layer"]
        DB[("SQLite (Local Dev) / PostgreSQL (Prod)")]
    end

    Nav --> AuthAPI & PlatAPI & SubAPI & IntelAPI & KnowAPI & RecAPI & AgentAPI & MentorAPI
    Ext -.-> SubAPI

    PlatAPI --> Adapters --> Normalizer
    SubAPI --> Normalizer
    Normalizer --> DB

    AgentAPI --> Orchestrator
    SubAPI --> Orchestrator
    Orchestrator --> StaticEngine --> Classifier --> Fingerprinter --> Memory
    Memory --> Knowledge --> RecEngine & RevEngine
    Orchestrator --> DB

    StaticEngine -.-> ML
    Memory -.-> Predictor
    MentorAPI --> Ollama
    Ollama -.-> Memory
```

---

## 3. End-to-End Data Flow Diagram

```mermaid
flowchart LR
    U["User / Codeforces API"] -->|Submission + Optional C++ Code| IN["Ingestion & Validation<br/>(UTF-8, <= 100 KB, Null vs 0 preserved)"]
    IN -->|Deduplicate + Attempt Seq| DB1[("Submission Store")]
    DB1 --> AG["Foresight Intelligence Agent"]
    AG -->|Step 3: Static Analysis| SA["Tree-sitter AST + Cppcheck + Clang SA + Rules"]
    SA -->|Step 4: Classify| CL["6-Layer Taxonomy Findings"]
    CL -->|Step 5: Fingerprint| FP["AST Structural Vector + Hash + Cosine Match"]
    FP -->|Step 6: Memory Update| MEM["MistakeFingerprint & Lifecycle State"]
    MEM -->|Step 7: Concept Mastery| KM["UserConceptMastery & Weakness Type"]
    KM -->|Step 8-9: Practice & Review| RR["Recommendations + Revision Queue"]
    MEM & KM & RR -->|Step 10: Analytics| UI["Analytics Dashboard (Mistake Recurrence Trend)"]
```

---

## 4. Submission Analysis Pipeline

```mermaid
flowchart TD
    S["Input: Normalized Submission"] --> V["1. Map Confirmed Platform Verdict<br/>(AC / WA / TLE / MLE / RE / CE / UNKNOWN)"]
    V --> C{"2. C++ Source Code<br/>Available?"}

    C -- No --> M["Metadata-Only Path:<br/>Record Verdict + Tag/Difficulty Signals<br/>(Status = metadata_only)"]
    C -- Yes --> P["3. Parse Untrusted Code via Tree-sitter<br/>(In-process AST, timeout & size capped)"]

    P --> E["4. Run Isolated External Static Analyzers (if installed)<br/>Cppcheck + Clang Static Analyzer (no link/exec, no network)"]
    P --> R["5. Run Custom C++ DSA Rule Engine<br/>(Bounds, Overflow, Init, Loops, Recursion, DS)"]

    E --> MERGE["6. Merge & Deduplicate Findings into 6 Epistemic Layers"]
    R --> MERGE
    M --> MERGE

    MERGE --> COMP["7. Conservative Complexity Estimate<br/>(Return INSUFFICIENT_EVIDENCE when ambiguous)"]
    COMP --> FING["8. Generate Mistake Fingerprints & Match History"]
    FING --> OUT["9. Persist Findings, Update Memory & Await User Feedback"]
```

### Critical Analysis Guarantees
1. **Untrusted Code Containment:** User code is **never** executed (`eval`, `exec`, compiled binary execution, or `g++ -o && ./a.out` are strictly prohibited on the application server).
2. **External Analyzer Isolation:** When invoking `cppcheck` or `clang --analyze`, Foresight passes `--syntax-only` / static-analysis-only flags inside a clean temporary directory containing *only* the sanitized `.cpp` file, disables arbitrary `#include` path traversal, enforces a hard `<= 5s` wall-clock timeout and memory cap, and falls back gracefully to Tree-sitter + Python rules if CLI binaries are unavailable.
3. **Null vs. Zero Integrity:** Unavailable runtime, memory, or `passed_test_count` remain `NULL` (`None`) throughout ingestion, analysis, and visualization so missing telemetry is never confused with `0 ms` or `0` passed tests.
4. **Cautious Complexity & Tag Policy:**
   - Nested loops are inspected for loop bounds, early `break`/`return`, two-pointer monotonic advancement, or amortized sliding-window increments before estimating $O(n^2)$.
   - Problem tags are treated as weak contextual priors, never proof that an alternative valid algorithm (e.g., sorting + two pointers vs. hash map) is wrong.

---

## 5. UI/UX Design Specification (Module O & Section 6)

### Visual Direction
- **Default Theme:** Dark mode (`#0B0F17` deep charcoal/navy canvas, `#111827` elevated surfaces, `#1F2937` subtle borders) with an accessible **Light mode toggle**.
- **Accent Palette:** Restrained indigo (`#6366F1`) and muted violet (`#8B5CF6`) for active states and primary actions; semantic status colors strictly reserved for verdicts and mistake severity.
- **Anti-Clutter Rules:** Zero decorative AI gradients, zero fake/placeholder metrics, clear empty/loading/error states, explicit badges distinguishing **Confirmed**, **Static Warning**, and **Inferred Hypothesis**.

### Primary Navigation (9 Views)

| Nav Item | Primary Purpose |
| :--- | :--- |
| **1. Overview** | Actionable summary centered on **Mistake Recurrence Reduction**, active recurring fingerprints, due revisions, and top targeted recommendations. |
| **2. Submissions** | Cross-platform submission table, `NULL` vs `0` honest telemetry, manual/CSV/`.cpp` import drawer, and side-by-side code + AST finding inspector. |
| **3. Mistake Intelligence** | Personal mistake memory browser: inspect fingerprints, lifecycle states (`Newly detected` -> `Resolved`), evidence lines, and **Confirm / Dismiss / Reclassify** controls. |
| **4. Knowledge Map** | 17+ DSA concept proficiency matrix showing score, evidence count, and weakness classification (*Conceptual* vs *Implementation* vs *Limited Practice* vs *Insufficient Data*). |
| **5. Recommendations** | Zero-LLM ranked practice queue with explicit human-readable reason tags, prerequisite context, and helpfulness feedback buttons. |
| **6. Revision** | Spaced-repetition queue for failed problems, recurring mistake fingerprints, and decaying concepts with self-assessment rating. |
| **7. AI Mentor** | Optional local Ollama (`Qwen2.5-Coder`) Socratic assistant grounded in submission evidence; cleanly displays template fallback & setup guide when Ollama is offline. |
| **8. Integrations** | Codeforces handle sync, optional encrypted API key (`includeSources`) consent toggle, CSV/JSON/file import tools, and adapter health status. |
| **9. Settings** | Onboarding preferences (language, experience, interview/CP goals, daily target), ranking weight sliders, consent controls, and data export/deletion. |
