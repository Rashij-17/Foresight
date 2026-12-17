# Foresight — Architectural Decision Records (ADRs)

---

## ADR-001: Modular Monolith (Django + React SPA)
- **Status:** Accepted
- **Decision:** Build the backend as a modular Django monolith (`accounts`, `platforms`, `submissions`, `analysis`, `fingerprinting`, `knowledge`, `recommendations`, `revisions`, `agent`, `ai_mentor`, `ml_models`) paired with a React + TypeScript + Vite SPA.
- **Rationale:** Minimizes operational overhead for a single student developer while keeping clean module boundaries and transactional consistency.

## ADR-002: Configure Custom Django User Model Before Initial Migrations
- **Status:** Accepted
- **Decision:** Define `accounts.User(AbstractUser)` and `AUTH_USER_MODEL = "accounts.User"` in Phase 1 prior to running the very first migration.
- **Rationale:** Changing `AUTH_USER_MODEL` after initial migrations causes painful migration history surgery across `admin`, `auth`, and foreign keys.

## ADR-003: SQLite for Local Dev, PostgreSQL for Production
- **Status:** Accepted
- **Decision:** Use Django ORM cleanly without SQLite/Postgres-specific raw SQL in core modules, switching via environment variables (`DATABASE_URL`).
- **Rationale:** Zero-setup local development on Windows PowerShell with clean production parity.

## ADR-004: Official Codeforces API + Optional Authorized `includeSources` + First-Class Manual/File/CSV Import
- **Status:** Accepted
- **Decision:**
  1. Integrate Codeforces official endpoints (`user.info`, `user.rating`, `user.status`, `problemset.problems`) with `>= 2.1s` pacing.
  2. Support `includeSources=true` *only* when a user voluntarily supplies and consents to encrypted storage of their own Codeforces API Key/Secret.
  3. Never scrape HTML behind anti-bot walls or store third-party passwords/session cookies; provide first-class `.cpp` upload, manual paste, CSV, and URL metadata import for all platforms.
- **Rationale:** Strictly legal, ToS-compliant, zero third-party credential liability.

## ADR-005: Untrusted Code Policy — Static Analysis Only (Zero Execution)
- **Status:** Accepted
- **Decision:** Treat all imported code as untrusted text. Use Tree-sitter in-process, custom DSA rules, and isolated static-analyzer-only CLI invocations (`cppcheck`, `clang --analyze` with strict timeouts, no linking/execution). Never compile-and-run user code on the app server.
- **Rationale:** Eliminates RCE risks while still providing deep C++ diagnostics.

## ADR-006: Six-Layer Epistemic Separation & Conservative Complexity Estimation
- **Status:** Accepted
- **Decision:** Explicitly separate confirmed verdicts, static findings, inferred root causes, user-confirmed mistakes, conceptual gaps, and optimization opportunities—and emit `UNKNOWN_INSUFFICIENT_EVIDENCE` whenever signals are ambiguous.
- **Rationale:** Prevents misleading learners with fabricated diagnoses or naive $O(n^2)$ assumptions on amortized nested loops.

## ADR-007: Custom Deterministic Python Agent (No CrewAI / LangGraph)
- **Status:** Accepted
- **Decision:** Build Foresight's 10-step orchestrator in plain typed Python (`AgentWorkflowRunner`) backed by persistent `AgentRun` records and tool interfaces.
- **Rationale:** Zero paid LLM dependency, deterministic testability, full explainability, and minimal dependency bloat.

## ADR-008: Local-First Optional Ollama Mentor (`Qwen2.5-Coder`) with Template Fallback
- **Status:** Accepted
- **Decision:** Abstract AI mentoring behind `BaseMentorProvider`, defaulting to `TemplateFallbackProvider` when Ollama is offline, and recommending `qwen2.5-coder:1.5b` or `3b` locally based on verified 16 GB RAM CPU-only hardware.
- **Rationale:** \$0 cost, full code privacy, and graceful degradation when AI services are unavailable or in 512 MB cloud demo tiers.

## ADR-009: Transparent SM-2-Inspired Revision Initially, `py-fsrs` Upgrade Path
- **Status:** Accepted
- **Decision:** Start Phase 9 with an easily auditable SM-2-inspired scheduler while reserving `fsrs_stability` and `fsrs_difficulty` columns for MIT-licensed `py-fsrs` (`fsrs`) later.
- **Rationale:** Simple, inspectable behavior in MVP with zero schema migration pain when upgrading.

## ADR-010: Strict `NULL` vs. `0` Telemetry Separation
- **Status:** Accepted
- **Decision:** Keep unavailable `runtime_ms`, `memory_kb`, and `passed_test_count` as SQL `NULL` (`None`) rather than defaulting to `0`.
- **Rationale:** Prevents corrupting acceptance/performance analytics with false zero values.
