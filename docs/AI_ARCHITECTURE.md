# Foresight — AI, ML & Predictive Architecture (Modules K, M, N)

Foresight follows a **Deterministic Core, Optional Local AI** architecture. None of the capabilities in this document are required for the zero-cost MVP (Phases 1–10) to function completely.

---

## 1. Module M: Optional Local AI Mentor (Phase 11)

### Provider-Independent Interface
`BaseMentorProvider` defines one contract:
- `is_available() -> bool`
- `generate_guidance(context: GroundedMentorContext) -> MentorResponse`

Concrete implementations:
1. **`TemplateFallbackProvider` (Always Available, \$0):** Formats deterministic findings, AST evidence lines, and corrective checklists into clear pedagogical guidance whenever no LLM is running.
2. **`OllamaMentorProvider` (Local-First, \$0):** Calls local Ollama HTTP API (`http://127.0.0.1:11434/api/chat`), zero external network egress.
3. **`OptionalCloudProvider` (Future, Disabled by Default):** Only enabled if user explicitly configures an API key, enables consent (`allow_external_llm_consent = True`), and passes rate-limit/budget guards.

### Hardware-Calibrated Model Selection (`Qwen2.5-Coder`)
Based on verified local machine specs (**Intel Core i5-1334U, 15.65 GB system RAM, integrated Intel Iris Xe Graphics, no discrete CUDA GPU**):

| Model (Ollama 4-bit `Q4_K_M`) | Download Size | Typical RAM Used | Expected CPU Speed | Recommendation for This Hardware |
| :--- | :---: | :---: | :---: | :--- |
| **`qwen2.5-coder:1.5b`** | ~1.0 GB | ~2.5–4 GB total | ~15–30 tok/s | **Best default for fast interactive hints** alongside Django + Vite + IDE |
| **`qwen2.5-coder:3b`** | ~1.9 GB | ~4–6 GB total | ~8–18 tok/s | **Best quality/speed balance** on 16 GB RAM CPU-only laptop |
| **`qwen2.5-coder:7b`** | ~4.7 GB | ~8–12+ GB (with context) | ~4–10 tok/s | **Heavy / optional**; keep context (`num_ctx`) capped (`<= 4096`) to avoid swapping |

### Evidence Grounding & Anti-Spoiler Rules
- The mentor receives **structured context**: problem metadata, confirmed verdict, static findings, AST line snippets, and user's recurring `MistakeFingerprint` summary.
- Prompt explicitly instructs the model to:
  - Reference *actual* observed findings and lines rather than guessing.
  - Provide progressive Socratic hints (Level 1: conceptual nudge, Level 2: invariant/edge-case clue, Level 3: structural fix guidance)—**never full solution code**.
  - Explicitly distinguish confirmed facts from hypotheses.

---

## 2. Module N: Custom Machine Learning Mistake Classifier (Phase 12)

Once enough labeled data is collected (manually verified benchmark cases + appropriately licensed datasets + **explicitly consented** user-confirmed `SubmissionMistake` records), Foresight trains an auxiliary supervised classifier to augment deterministic rules on ambiguous `WA`/`TLE` cases.

### Candidate Algorithms (Scikit-learn)
- **Logistic Regression** (interpretable linear baseline)
- **Decision Tree** (human-readable rule extraction)
- **Random Forest** & **Gradient Boosting** (`HistGradientBoostingClassifier` / `GradientBoostingClassifier`)
- **Support Vector Machine (LinearSVC / RBF)**

### Input Features (Strict Static + Metadata Features)
- Verdict (`WA`, `TLE`, `MLE`, `RE`), normalized runtime/memory ratios (with explicit missingness indicator flags—preserving `NULL` semantics!), problem difficulty, normalized concept tags.
- AST structural metrics: max loop nesting depth, loop count, recursion flag, memoization-table heuristic flag, 32-bit `int` arithmetic density, array/vector subscript expressions, conditional guard count, Cppcheck/Clang warning counts.

### Strict Anti-Leakage & Consent Rules
1. **No Unconsented Training:** Private user submissions are **excluded** from model training unless `allow_ml_training_consent = True`.
2. **Group-Aware Splitting:** Train/validation/test splits use `GroupKFold` / grouped splits **by `problem_id` and `user_id`** so the model never memorizes a specific problem or user quirk across splits.
3. **Evaluation Gate:** A trained ML model is only promoted to assist inference if it beats the deterministic rule baseline on macro-F1 and maintains an acceptable false-positive rate (`FPR`) on unseen problems.

---

## 3. Module K: Predictive Mistake Prevention (Phase 13 & 15)

Before a user submits code (in Foresight's pre-submit checker or future Phase 15 browser extension):
1. Parse the draft C++ code statically via Tree-sitter + fast rules.
2. Query the user's `MistakeFingerprint` memory for **active `RECURRING` / `UNDER_REVISION` patterns** matching the problem's concepts or detected code structures.
3. Surface **non-spoiler preventive checklists**:
   - *"Pre-Submit Risk Alert (Historical Pattern, Not a Confirmed Bug): You have 3 recurring `INTEGER_OVERFLOW` findings on math/prefix problems. Check `int` multiplications at line 24 before submitting."*
4. **Live Contest Fair-Play Gate:** If the problem/submission is flagged as belonging to an **active live contest** (via Codeforces contest timing check or user toggle), **predictive mistake alerts and AI mentor hints are automatically disabled**.
