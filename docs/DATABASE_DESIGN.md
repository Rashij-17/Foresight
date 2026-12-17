# Foresight — Database Design

Foresight uses Django ORM targeting **SQLite** for local Phase 1–10 development and **PostgreSQL** for production. All queries in core modules avoid database-specific raw SQL to guarantee seamless portability.

> **Mandatory Django Rule:** A custom user model (`accounts.User` extending `AbstractUser`) **must** be configured via `AUTH_USER_MODEL = "accounts.User"` in Phase 1 **before running `makemigrations` or `migrate` for the first time**.

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    USER ||--|| USER_PROFILE : configures
    USER ||--o{ PLATFORM_ACCOUNT : connects
    USER ||--o{ SUBMISSION : owns
    USER ||--o{ MISTAKE_FINGERPRINT : accumulates
    USER ||--o{ USER_CONCEPT_MASTERY : tracks
    USER ||--o{ RECOMMENDATION : receives
    USER ||--o{ REVISION_ITEM : schedules
    USER ||--o{ AGENT_RUN : triggers

    PLATFORM_ACCOUNT ||--o{ SUBMISSION : imports
    PROBLEM ||--o{ SUBMISSION : attempted_in
    PROBLEM ||--o{ PROBLEM_CONCEPT : maps_to
    CONCEPT ||--o{ PROBLEM_CONCEPT : categorizes
    CONCEPT ||--o{ CONCEPT_PREREQUISITE : requires
    CONCEPT ||--o{ USER_CONCEPT_MASTERY : measures

    SUBMISSION ||--o{ SUBMISSION_MISTAKE : produces
    MISTAKE_CATEGORY ||--o{ SUBMISSION_MISTAKE : classifies
    MISTAKE_FINGERPRINT ||--o{ SUBMISSION_MISTAKE : groups
    MISTAKE_FINGERPRINT ||--o{ MISTAKE_HISTORY_SNAPSHOT : tracks_over_time

    SUBMISSION ||--o{ AGENT_RUN : analyzed_by
    SUBMISSION ||--o{ MENTOR_INTERACTION : discussed_in
    PROBLEM ||--o{ RECOMMENDATION : suggested_as
    PROBLEM ||--o{ REVISION_ITEM : scheduled_for
    MISTAKE_FINGERPRINT ||--o{ REVISION_ITEM : targets

    USER {
        bigint id PK
        string email UK
        string username UK
        string password_hash
        boolean onboarding_completed
        datetime date_joined
    }

    USER_PROFILE {
        bigint id PK
        bigint user_id FK
        json preferred_languages
        string experience_level
        string learning_goal
        string interview_goal
        int daily_practice_target_minutes
        json ranking_weights
        boolean allow_ml_training_consent
        boolean allow_external_llm_consent
        datetime updated_at
    }

    PLATFORM_ACCOUNT {
        bigint id PK
        bigint user_id FK
        string platform
        string handle
        text encrypted_api_key
        text encrypted_api_secret
        boolean include_sources_consent
        string sync_status
        string last_synced_submission_id
        datetime last_synced_at
    }

    CONCEPT {
        bigint id PK
        string slug UK
        string name
        string group_name
        int difficulty_tier
    }

    CONCEPT_PREREQUISITE {
        bigint id PK
        bigint concept_id FK
        bigint prerequisite_id FK
        float weight
    }

    PROBLEM {
        bigint id PK
        string platform
        string external_id
        string title
        string canonical_url
        string difficulty_label
        int difficulty_numeric
        string constraints_summary
        json raw_tags
        string metadata_license_note
    }

    PROBLEM_CONCEPT {
        bigint id PK
        bigint problem_id FK
        bigint concept_id FK
    }

    SUBMISSION {
        bigint id PK
        bigint user_id FK
        bigint problem_id FK
        bigint platform_account_id FK
        string external_submission_id
        string import_source
        string language
        string verdict
        int passed_test_count
        int runtime_ms
        int memory_kb
        int attempt_sequence
        boolean is_contest_submission
        text source_code
        string source_code_sha256
        string estimated_time_complexity
        string estimated_space_complexity
        string analysis_status
        datetime submitted_at
        datetime created_at
    }

    MISTAKE_CATEGORY {
        bigint id PK
        string code UK
        string name
        string default_layer
        text description
    }

    MISTAKE_FINGERPRINT {
        bigint id PK
        bigint user_id FK
        bigint category_id FK
        string fingerprint_hash UK
        string title
        string algorithmic_pattern
        json feature_vector
        json related_concepts
        string lifecycle_status
        string severity
        float evidence_confidence
        int occurrence_count
        int independent_success_streak
        datetime first_seen_at
        datetime last_seen_at
    }

    SUBMISSION_MISTAKE {
        bigint id PK
        bigint submission_id FK
        bigint category_id FK
        bigint fingerprint_id FK
        string epistemic_layer
        string source_tool
        string rule_code
        float confidence
        int start_line
        int end_line
        json evidence_payload
        text explanation
        text corrective_action
        string user_feedback_status
        bigint reclassified_category_id FK
        datetime created_at
    }

    MISTAKE_HISTORY_SNAPSHOT {
        bigint id PK
        bigint fingerprint_id FK
        date window_date
        int occurrences_in_window
        int independent_attempts_in_window
        string lifecycle_status
    }

    USER_CONCEPT_MASTERY {
        bigint id PK
        bigint user_id FK
        bigint concept_id FK
        float proficiency_score
        float evidence_confidence
        string diagnostic_status
        int attempts_count
        int accepted_count
        int mistake_count
        datetime last_practiced_at
        datetime updated_at
    }

    RECOMMENDATION {
        bigint id PK
        bigint user_id FK
        bigint problem_id FK
        bigint target_fingerprint_id FK
        float total_score
        json score_components
        text explanation_reason
        string status
        string user_feedback
        datetime created_at
    }

    REVISION_ITEM {
        bigint id PK
        bigint user_id FK
        string target_type
        bigint problem_id FK
        bigint fingerprint_id FK
        bigint concept_id FK
        float interval_days
        float ease_factor
        float fsrs_stability
        float fsrs_difficulty
        int repetition_count
        datetime due_at
        datetime last_reviewed_at
        string status
    }

    AGENT_RUN {
        bigint id PK
        bigint user_id FK
        bigint submission_id FK
        string trigger_type
        string status
        string current_step
        json step_outputs
        json tool_invocations
        text error_message
        datetime started_at
        datetime finished_at
    }

    MENTOR_INTERACTION {
        bigint id PK
        bigint user_id FK
        bigint submission_id FK
        string provider_name
        string model_name
        int hint_level
        text prompt_summary
        text response_text
        boolean used_template_fallback
        datetime created_at
    }
```

---

## 2. Critical Schema Design Decisions & Invariants

### 2.1 Null vs. Zero Telemetry Invariant (`Submission`)
- `passed_test_count`, `runtime_ms`, and `memory_kb` **MUST** be nullable (`null=True, blank=True`).
- If Codeforces or a manual entry omits memory consumption or test count, the database stores `NULL`. `0` is strictly reserved for an actual measured `0 ms` runtime or `0` passed tests.
- UI serializers and Recharts aggregators explicitly skip `NULL` values in averages and render `"Unavailable"` in tables.

### 2.2 Attempt Sequencing & Deduplication (`Submission`)
- `attempt_sequence` is computed chronologically per `(user_id, problem_id)` ordered by `(submitted_at, id)`.
- Deduplication enforces:
  1. Partial/conditional unique constraint on `(user_id, platform_account_id, external_submission_id)` when `external_submission_id` is non-null.
  2. Secondary deduplication check via `(user_id, problem_id, source_code_sha256, verdict)` within manual/CSV imports so users do not accidentally double-count the exact same paste.

### 2.3 Epistemic Separation (`SubmissionMistake`)
- `epistemic_layer` enum strictly enforces the 6 layers:
  1. `CONFIRMED_VERDICT`
  2. `STATIC_FINDING`
  3. `INFERRED_ROOT_CAUSE`
  4. `USER_CONFIRMED`
  5. `CONCEPTUAL_GAP`
  6. `OPTIMIZATION_OPPORTUNITY`
- `source_tool` enum: `platform_api`, `tree_sitter`, `cppcheck`, `clang_sa`, `dsa_rule_engine`, `fingerprint_aggregator`, `ml_classifier`, `user_input`.
- User corrections (`user_feedback_status`: `pending`, `confirmed`, `dismissed`, `reclassified`) preserve the original machine finding for auditability and precision/false-positive evaluation.

### 2.4 Encrypted Optional Credentials (`PlatformAccount`)
- `encrypted_api_key` and `encrypted_api_secret` are stored only if the user explicitly opts in to Codeforces `includeSources=true`, encrypted at rest using Fernet (`cryptography`) keyed by an environment-managed key (`FIELD_ENCRYPTION_KEY`), never returned in API GET responses.

### 2.5 Custom ML Model Registry (`MLModelArtifact`, Phase 12)
- Tracks `model_name`, `algorithm` (`logreg`, `random_forest`, `svm`, `gbdt`), `version`, `feature_schema_version`, `train_problem_count`, `metrics_json` (precision, recall, F1, FPR), `artifact_path`, and `is_active`.
