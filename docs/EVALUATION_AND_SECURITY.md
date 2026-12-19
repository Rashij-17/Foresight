# Foresight — Evaluation Benchmark & Security Audit (Phase 16)

All 16 phases of Foresight (**Phases 0–16**) are complete. This document summarizes the security audit checklist, multi-language evaluation benchmark, and reproducible test commands.

---

## 1. Security & Privacy Audit Matrix

| Control | Implementation | Status |
| :--- | :--- | :--- |
| **Authentication & JWT Security** | `SimpleJWT` access/refresh rotation with server-side token blacklisting on logout + `AuthRateThrottle` | Verified (`accounts` tests) |
| **Multi-Tenant Owner Isolation** | Every query and mutation scopes strictly to `request.user` (`IsOwner` / owner-filtered querysets returning `404` on cross-user access) | Verified across all API tests |
| **Zero Untrusted Code Execution** | C++ uses `tree-sitter-cpp`, Python uses stdlib `ast`, Java uses bounded structural rules — **never** `exec`, `eval`, or compiling user code | Verified |
| **Input & Resource Caps** | Untrusted source code capped at `100 KB` and `5,000` lines; external analyzer calls (optional Cppcheck/Clang) use `shell=False` and `5s` timeout | Verified |
| **Zero Credential / Cookie Scraping** | Official Codeforces API (`apiSig` Fernet-encrypted optional keys), opt-in submit-only MV3 extension (no keylogging, no LeetCode cookies/passwords) | Verified (`extension` tests) |
| **Live Contest Fair-Play Lockout** | Automated analysis, AI Mentor hints (`403`), and pre-submit prevention alerts (`403`) automatically disabled when `is_contest_submission=True` or `/contest/` URL detected | Verified (`mentor`, `prevention`, `extension` tests) |
| **ML Consent & Anti-Leakage** | Local `scikit-learn` training enforces live DB `allow_ml_training_consent == True` (`403` otherwise), `GroupKFold` by `problem_id`, and baseline macro-F1 promotion gate; artifacts gitignored | Verified (`ml_classifier` tests) |
| **Local-First AI Privacy** | Optional Ollama mentor connects exclusively to `http://127.0.0.1:11434` (zero external egress) with always-available `$0` `TemplateFallbackProvider` | Verified (`mentor` tests) |

---

## 2. Deterministic Evaluation Benchmark

Run from `backend/`:

```powershell
..\.venv\Scripts\python.exe -m analysis.benchmark
```

Latest verified result (2026-12-19): **7 / 8 matched (`recall = 0.875`)** across C++, Python, and Java:
- Matched: `cpp_int_mul_overflow`, `cpp_nested_loop_tle`, `py_mutable_default`, `py_nested_loop_tle`, `java_off_by_one`, `java_int_overflow`, `java_string_eq`
- Known gap surfaced by benchmark: `cpp_off_by_one` (`for (int i = 0; i <= n; ++i) a[i] = i;` on raw fixed C-array `int a[5]` — current rule targets `<= a.size()` / `vector` bounds)

---

## 3. Verification Commands

```powershell
# Backend (all 12 Django apps)
cd backend
..\.venv\Scripts\pytest.exe

# Frontend (React 19 + TypeScript + Vite + Tailwind v4)
cd frontend
npm run build
npm test

# Chrome MV3 Extension (Foresight Sync v0.2.0)
cd extension
npm run build
npm test
```

---

## 4. Architecture Highlight (Zero-Cost Core)

- **Backend**: Django 6.1, DRF, SimpleJWT, SQLite (dev) / PostgreSQL-ready, `tree-sitter-cpp`, `scikit-learn`
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, custom Canvas optical magnification hero (**The Foresight Lens**), matte-black editorial design system (`#101010` / `#F6EEE2` / `#FFC3A0` / `#FF7753`)
- **Extension**: Chrome MV3 TypeScript extension (`Foresight Sync v0.2.0`) with live **LeetCode** Monaco bridge + offline retry queue
- **Intelligence Pipeline**: 10-step deterministic agent orchestrating static analysis → 6-layer taxonomy → AST fingerprinting → Bayesian Knowledge Map → zero-LLM recommendations → SM-2 (FSRS-ready) spaced repetition → optional local Ollama mentor → consent-gated ML classifier → contest-gated pre-submit risk prevention.
