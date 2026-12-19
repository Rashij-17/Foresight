# Foresight — Production-Readiness Audit Report

**Audit Date:** 2026-12-19  
**Repository Commit Audited:** `21a225f` (`main`)  
**Audit Scope:** Strictly read-only inspection of `backend/` (all 12 Django apps + `config/`), `frontend/`, `extension/`, `companion/vscode-foresight/`, `mock-judge/`, environment config, git history, dependencies, and automated diagnostics. **No application code, config, or database files were modified.**

---

## Executive Summary

Foresight has a remarkably solid architectural core for a zero-cost, privacy-first MVP: **all 81 automated unit/integration tests pass** (`62/62` backend, `13/13` frontend, `6/6` extension), **zero paid APIs are required**, **zero secrets or database files are committed to git**, and **owner-level tenant isolation is consistently enforced** across user-owned API endpoints.

However, **Foresight is NOT production-ready yet**. Before deploying publicly, several critical/high-priority gaps must be fixed:

1. **Deployment blockers:** SQLite is hardcoded (`DATABASE_URL` is never parsed), `backend/requirements.txt` is missing 7 installed ML packages (`scikit-learn`, `numpy`, `scipy`, `joblib`, etc.) and production WSGI/DB packages (`gunicorn`, `psycopg`, `whitenoise`), Django production security headers are unset, and **no PWA assets exist** (`manifest`, service worker, icons).
2. **Auth/sync race conditions:** Both the frontend (`client.ts`) and Chrome extension (`authManager.ts`) lack a single-flight lock on `/api/auth/refresh/` while the backend enables `ROTATE_REFRESH_TOKENS` + `BLACKLIST_AFTER_ROTATION`, causing random forced logouts under concurrent requests.
3. **Security & data-integrity bugs:** Signed Codeforces `apiKey`/`apiSig` query params can leak into `last_error` and HTTP `502` responses on network errors; `SyncCaptureView` still runs static analysis and leaks metadata during live contest lockout; `rebuild_user_memory()` wipes all user fingerprint overrides (`is_dismissed`, `user_note`, `manual_revision_marked`); extension logout does not clear User A's queued submissions.
4. **Live browser UI testing was blocked** in this session because Chrome remote debugging (`DevToolsActivePort`) was not enabled; visual viewport and click-through verification remains pending.

### Severity Breakdown

| Severity | Count | Summary |
| :--- | :---: | :--- |
| **Critical** | 5 | JWT refresh race condition (web + extension), hardcoded SQLite / no Postgres config, missing production security headers & `DEBUG=True` default, `localStorage` JWT XSS risk, missing `requirements.txt` ML & prod deps |
| **High Priority** | 20 | Codeforces key leakage, stuck `syncing` on decryption errors, global CF problemset sync open to any user, unbounded CSV/JSON DoS, contest lockout leakage in `SyncCaptureView`, `rebuild_user_memory()` wipes user overrides, broken Agent `static_analysis` tuple parsing, `OLLAMA_ENABLED` ignored, ML ephemeral artifacts / `joblib.load` / missing consent check on predict, mastered revision items never re-triggered, C++/Python/Java rule bugs, missing PWA assets, extension `isProcessing` deadlock / queue race / logout leak / `doc.body` verdict false positives / observer leak / no SPA routing / mock-judge in prod manifest / missing prod host permissions, unbuilt VS Code companion + unused refresh token, frontend truncated `[:200]` Attempts chart, hero denominator math, filter-corrupted summary counts, no URL routing, missing ML UI, tablet header breakpoint mismatch, no `AbortController`, monolithic 895.7 KB bundle |
| **Medium Priority** | 18 | Backend unhandled 500s & timing side-channel, `AuthRateThrottle` gaps, fingerprinting bugs & dead cosine merge, `evolution.py` C++-only, analytics inconsistencies, `knowledge` double-counting, `recommendations` ignoring `RevisionItem` & full catalog scan, `agent` manual-only, `mentor` silent fallback, `ml_classifier` `LinearSVC`/schema/revocation, `prevention` blocking CLI, extension selector/code-truncation/retry/SW-alarm/sender/a11y/popup bugs, frontend `multipart` bypass, unscoped draft storage, destructive disconnect w/o confirmation, missing safe-area insets & `< 44px` touch targets, a11y gaps, `npm audit` vulnerabilities in dev deps (`vitest`/`tinypool`) |
| **Optional Improvements** | 8 | Hardcoded `health_check` metadata, unused `allow_external_llm_consent` flag, small positive-only benchmark (8 cases), URL-encoding in CF `apiSig`, extension `base: "./"` & toast timer, companion packaging metadata, `AnimatedNumber` flash & motion toggle scope, stale onboarding copy |

---

## 1. What Was Actually Tested vs Not Tested

> **Strict honesty notice:** Only commands and inspections listed below were actually executed in this session.

### Actually Executed & Verified
| Check | Command / Method | Exact Result |
| :--- | :--- | :--- |
| Backend unit & integration tests | `cd backend; ..\.venv\Scripts\pytest.exe` | **62 / 62 passed** (65.68s) across all 12 Django apps |
| Frontend unit & shell tests | `cd frontend; npm test` (`vitest run`) | **13 / 13 passed** (`src/App.test.tsx`, 8.82s). Note: jsdom stderr logged unimplemented `HTMLCanvasElement.getContext` and `window.scrollTo` warnings |
| Extension unit tests | `cd extension; npm test` (`vitest run`) | **6 / 6 passed** (`tests/syncExtension.test.ts`, 2.25s) |
| Multi-language analysis benchmark | `cd backend; ..\.venv\Scripts\python.exe -m analysis.benchmark` | **7 / 8 matched (`recall = 0.875`)**; missed `cpp_off_by_one` on raw C array |
| Django deployment check | `.\.venv\Scripts\python.exe backend\manage.py check --deploy` | **5 warnings**: `security.W004`, `W008`, `W012`, `W016`, `W018` |
| Django migration drift check | `.\.venv\Scripts\python.exe backend\manage.py makemigrations --check --dry-run` | **No changes detected** |
| Dependency audit (`pip freeze`) | `.\.venv\Scripts\pip.exe freeze` vs `backend/requirements.txt` | **7 installed packages missing** from `requirements.txt` |
| Dependency security (`npm audit`) | `npm audit` in `frontend/` and `extension/` | **3 vulnerabilities (1 moderate, 2 critical)** in both (`@vitest/mocker`, `vitest`, `tinypool` — devDependencies) |
| Built artifact sizes | `Get-ChildItem frontend\dist, extension\dist` | Frontend: `index-BZhA03-E.js` **917,197 B (895.7 KB)**, `index-iSNnpYIa.css` **41,553 B (40.6 KB)**, `index.html` **941 B** |
| Git & secret hygiene scan | `git ls-files` & `git log --all --name-only` | `.env` does not exist locally; **0** `.env`, `.sqlite3`, `.pem`, `.key`, `.joblib` files tracked or in git history |
| SQLite read-only inspection | Python `sqlite3` (`mode=ro`) on `backend/db.sqlite3` | **573,440 B**; populated (`1` user, `23` submissions, `41` problems, `2` platform accounts, `5` fingerprints, `3` analyses, `10` mistakes, `13` recommendations, `8` revisions, `1` agent run, `1` mentor session, `0` ML runs, `43` migrations) |
| Dev port check | `Get-NetTCPConnection -LocalPort 8000,5173` | Both ports were already listening locally (`127.0.0.1:8000`, `::1:5173`) |
| Static deep code audit | Full read-only inspection across `backend/`, `frontend/`, `extension/`, `companion/`, `mock-judge/` | Complete (exact file/line citations below) |

### NOT Tested (Blocked / Out of Scope)
- **Live browser UI click-through (`http://localhost:5173`):** Blocked because Chrome DevTools MCP could not connect (`ENOENT: C:\Users\HP\AppData\Local\Google\Chrome\User Data\DevToolsActivePort` — Chrome remote debugging not enabled). As a result, live desktop (`1440×900`) and mobile (`390×844`) viewport screenshots, live horizontal-overflow checks, live console/network errors, and live authenticated clicks were **not** performed.
- **Live LeetCode / Codeforces production sync** and **live Ollama inference**.
- **`frontend` / `extension` fresh `npm run build`:** Existing `dist/` artifacts were inspected; build was not re-run during this read-only audit.
- **`companion/vscode-foresight/` compilation/runtime:** Not built (`node_modules/` and `out/` do not exist).
- **Load/stress testing & PostgreSQL migration testing.**

---

## 2. Complete Technology Stack

| Layer | Technologies & Versions (Verified) |
| :--- | :--- |
| **Backend** | Python `3.14.0`, Django `6.1.4`, Django REST Framework `3.18.3`, `djangorestframework_simplejwt==5.5.1` (`PyJWT==2.15.1`), `django-cors-headers==4.9.0`, `python-dotenv==1.2.4`, `requests==2.34.2`, `cryptography==51.0.1` (Fernet), `pytest==9.2.0`, `pytest-django==4.14.0` |
| **Static Analysis & ML** | `tree-sitter==0.27.0`, `tree-sitter-cpp==0.23.4`, Python stdlib `ast`, Java bounded line/regex rules, optional CLI `cppcheck`/`clang++` (`shell=False`), `scikit-learn==1.10.0`, `numpy==2.5.5`, `scipy==1.18.1`, `joblib==1.6.0` (note: ML pkgs missing from `requirements.txt`) |
| **Database** | SQLite (`backend/db.sqlite3`) — PostgreSQL is documented in comments/`.env.example` but **not wired** in `settings.py` |
| **Frontend** | React `19.1.0`, TypeScript `5.8.3`, Vite `6.3.5`, Tailwind CSS `4.1.7` (`@tailwindcss/vite`), Recharts `3.11.3`, `lucide-react` `0.511.0`, Vitest `3.1.3` / `3.2.7`, Testing Library, `jsdom` |
| **Browser Extension** | Chrome Manifest V3 (`Foresight Sync`), TypeScript `5.8.3`, Vite `6.3.5`, Vitest `3.1.3`, zero runtime deps; `MAIN`-world Monaco bridge (`leetcodeBridge.ts`) |
| **VS Code Companion** | TypeScript, VS Code Extension API (`@types/vscode`), zero runtime deps (**source only — unbuilt**) |
| **Dev Test Harness** | `mock-judge/` — static HTML/CSS/JS simulating judge DOM verdicts (zero deps) |
| **Optional Local AI** | Ollama HTTP API (`http://127.0.0.1:11434`, default `qwen2.5-coder:1.5b` in code / `:3b` in `.env.example`) + deterministic `$0` template fallback |
| **PWA** | **Not implemented** (only `<meta name="theme-color" content="#101010">` and `viewport-fit=cover` in `frontend/index.html`) |

---

## 3. Working vs. Partially Implemented vs. Missing Features Matrix

| Feature Area | Status | Notes |
| :--- | :---: | :--- |
| JWT auth, register, login, logout, onboarding, profile CRUD | **Working** | Token rotation/blacklist active; race condition & timing/throttle gaps exist |
| Health check endpoint (`/api/health/`) | **Working** | Returns hardcoded `"phase": 16` / `"ai_mode": "deterministic_core"` |
| Codeforces API sync (public + optional Fernet-encrypted keys) | **Working (with bugs)** | Works, but network error can leak `apiKey`/`apiSig` and bad key sticks `syncing` |
| Manual / file / JSON / CSV submission ingestion | **Working (with bugs)** | CSV `csv_text` lacks byte/row caps; JSON lacks total byte cap; `import-json` has no UI |
| Submission list, filters, detail, code viewer | **Working (partial)** | Hard-capped at `[:200]` with no pagination; no keyboard row nav |
| Submission analytics (verdicts, timeline, tags, CF rating) | **Working (partial)** | Server-aggregated; `rating_history` ignores `days`; Overview bar chart uses capped client array |
| C++ static analysis (Tree-sitter AST, 6-layer taxonomy) | **Working (partial)** | Benchmark 7/8; several FPs (`CPP_MISSING_RETURN`, `vector(n, 1e9)`) & global-scope leaks |
| Python & Java static analysis | **Partial** | Python leaks `has_recursion`/`has_memo` across functions; Java regex has false positives |
| Mistake memory fingerprinting & inspector | **Partial** | `rebuild_user_memory()` wipes user overrides; Python/Java tokenized as C++; dead cosine merge |
| Submission evolution diff | **Partial** | C++-only; collapses duplicate `(category, rule_code)` findings; silent 200-line diff cap |
| Knowledge Map (18-concept Bayesian DAG + UI) | **Working (partial)** | Interactive skill graph & card list; mistake double-counting & difficulty mismatch |
| Zero-LLM Recommendation Engine | **Working (partial)** | 24-problem starter catalog + formula disclosure; ignores `RevisionItem`; summary drift on filter |
| SM-2 Spaced Revision Scheduler | **Working (partial)** | Mastered items never re-trigger; N+1 query; summary drift on filter; FSRS schema reserved only |
| 10-Step Deterministic Intelligence Agent | **Partial** | `static_analysis` step always reports `findings: 0` (tuple bug); triggers destructive rebuild; manual-only |
| Socratic AI Mentor (Ollama + Template Fallback) | **Partial** | Template fallback works honestly; `OLLAMA_ENABLED` is ignored; UI only renders latest session |
| Predictive Mistake Prevention (contest-gated) | **Working (partial)** | Client-trusted contest flag; C++ calls blocking external CLI analyzers |
| Local Consent-Gated ML Classifier (`ml_classifier`) | **Partial (Backend only)** | Missing from `requirements.txt` & **no frontend UI**; local joblib storage; no consent check on predict |
| Chrome MV3 Extension (`Foresight Sync`) | **Partial** | Live capture works per prior user test, but has SW lock/queue/refresh/logout/`doc.body`/SPA/manifest issues |
| VS Code Companion (`companion/vscode-foresight/`) | **Partial** | Real source code, uses `SecretStorage`, but **unbuilt**, C++-only, refresh token unused |
| PWA (manifest, service worker, icons, offline) | **Missing** | `frontend/public/` does not exist |
| URL routing / History API / deep linking | **Missing** | State-only navigation; refresh resets to Overview |
| Code splitting (`React.lazy`) & DRF pagination | **Missing** | Single 895.7 KB JS bundle; hard `[:200]`/`[:100]` slices |
| Background job queue / PostgreSQL config / prod hardening | **Missing** | Syncs, CLI tools, and ML training run synchronously inside HTTP requests; SQLite only |
| Enforcement of `allow_external_llm_consent` | **Missing** | Stored in DB & shown in Settings, never read in backend |
| Precision / negative-case analysis benchmark | **Missing** | Only 8 positive cases in `analysis/benchmark.py` |

---

## 4. All 17 Required Audit Checks — Summary Matrix

| # | Audit Check | Verdict | Key Finding IDs |
| :-: | :--- | :--- | :--- |
| 1 | Incomplete features | **Issues found** | H-09, H-17, H-20, M-15, O-02 |
| 2 | Non-functional buttons & interactions | **Mostly clean** | No dead/stub buttons found in frontend or extension popup; minor gaps: missing disconnect confirmation (M-13), unused API exports (`importJsonSubmissions`, `getSyncStatus`, `codeforces/problemset/sync/` — M-15), `"revision"`/`"mentor"` nav IDs collapse into `<PracticeView />` (H-16) |
| 3 | Hardcoded or mock data | **No fake analytics** | Illustrative lens snippets (`ForesightLens.tsx:14-127`) & starter catalog (`catalog.py`) are labeled/legit; **misleading real-looking bugs**: `agent` `findings: 0` (H-06), hardcoded `health_check` phase (O-01), disagreeing difficulty bands (M-06) |
| 4 | Incorrect analytics & calculations | **Issues found** | H-13, H-14, H-15, M-06, M-07, M-08, M-17 |
| 5 | Broken API connections | **Issues found** | C-01, H-01, H-06, H-07, H-17, M-12 |
| 6 | Database inconsistencies | **Issues found** | C-02, H-02, H-03, H-05, H-09, M-01, M-09 |
| 7 | Authentication & authorization issues | **Issues found** | C-01, C-04, H-03, H-04, H-08, H-11, M-02, M-03 |
| 8 | Missing error handling | **Issues found** | H-02, H-04, H-18, M-01, M-10, M-12, M-14 |
| 9 | Performance problems | **Issues found** | H-19, M-04, M-08, M-09, M-11 |
| 10 | Mobile responsiveness | **Issues found** | H-17 (breakpoint), M-16 (safe-area, `< 44px` touch targets); live mobile viewport test blocked |
| 11 | Unnecessary / drifted dependencies | **Issues found** | C-05 (`requirements.txt` missing 7 pkgs + prod pkgs), M-18 (`npm audit` 3 vulns in devDeps); zero unused runtime deps |
| 12 | Hardcoded localhost URLs | **Issues found** | H-12 (extension/companion/backend defaults — itemized in Section 6) |
| 13 | Exposed credentials & env config | **Partial risk** | **0 secrets committed** in git/history; **risk:** CF `apiKey`/`apiSig` URL leak in errors (H-01), `DEBUG=True` default (C-03), `OLLAMA_ENABLED` ignored (H-07) |
| 14 | Browser extension sync issues | **Major issues** | C-01, H-10, H-11, H-12, M-14 |
| 15 | Incorrect mistake detection | **Major issues** | H-10 (C++/Py/Java rules), M-05 (fingerprinting/evolution), O-03 (7/8 benchmark) |
| 16 | Production compatibility w/ Vercel | **Incompatible (backend)** | C-02, C-05, H-07, H-08, M-11 — **frontend works on Vercel; backend does NOT** (see Section 7) |
| 17 | Paid API deps & operating costs | **Clean (\$0 core)** | **Zero paid APIs**; only free Codeforces API & optional local Ollama (see Section 7) |

---

## 5. Detailed Findings

### Critical

#### C-01 — JWT 401 Refresh Race Condition Causes Random Forced Logouts (Web + Extension)
- **Problem:** Backend enables `ROTATE_REFRESH_TOKENS: True` and `BLACKLIST_AFTER_ROTATION: True` (`ACCESS_TOKEN_LIFETIME = 30m`). Neither the frontend nor the Chrome extension uses a single-flight lock/promise mutex when refreshing expired access tokens. When concurrent requests hit `401` (e.g., `OverviewDashboard` firing 4 parallel fetches, or extension alarm + `ENQUEUE_CAPTURE`), all send the same refresh token; the first succeeds and blacklists it, the remaining requests fail, and both clients wipe stored auth tokens and log the user out. Additionally, the frontend throws `ApiError(401)` with no global callback to return to `AuthScreen`, and extension `authManager.ts` logs out on *any* `!res.ok` (including `500`/`502`/`503`/`429`).
- **Affected files:**
  - `backend/config/settings.py:156-162`
  - `frontend/src/api/client.ts:58-81,104-113`
  - `extension/src/background/authManager.ts:61-84`
- **Impact:** Users are unexpectedly logged out every ~30 minutes under normal parallel traffic or transient server errors.
- **Recommended solution:** Implement a shared in-flight `Promise<string | null>` refresh mutex in both `client.ts` and `authManager.ts`; only clear tokens/logout on `401`/`403` (not `5xx`/`429`); wire a session-expired handler in `App.tsx`; guard `res.json()` against non-JSON error bodies.
- **How to verify:** Set `ACCESS_TOKEN_LIFETIME` to 5s in a test environment, wait 6s, trigger `OverviewDashboard` load (4+ concurrent calls) and simultaneous extension alarm/submit. Confirm exactly **1** `POST /api/auth/refresh/` request fires and all callers retry and succeed without logging out.

#### C-02 — Hardcoded SQLite Database; `DATABASE_URL` Is Ignored
- **Problem:** Although `.env.example:11` and the docstring in `settings.py:5` mention PostgreSQL via env vars, `DATABASES` is hardcoded to `django.db.backends.sqlite3` (`BASE_DIR / "db.sqlite3"`). No PostgreSQL driver (`psycopg`) or URL parser (`dj-database-url`) is installed.
- **Affected files:**
  - `backend/config/settings.py:5,104-110`
  - `.env.example:10-11`
  - `backend/requirements.txt`
- **Impact:** Unusable on Vercel/serverless (ephemeral/read-only filesystem causes total data loss or crashes) and prone to write-lock failures under concurrent production users (especially during Codeforces syncs).
- **Recommended solution:** Add `psycopg[binary]` and `dj-database-url` to `requirements.txt`, parse `DATABASE_URL` with `conn_max_age=60` and SSL mode for production PostgreSQL (Neon/Supabase/Render Postgres), keeping SQLite strictly for local dev when `DATABASE_URL` is unset.
- **How to verify:** Boot Django against a local/staging Postgres URL, run `manage.py migrate` and `pytest`, verify `connection.vendor == "postgresql"` and data persists across container restarts.

#### C-03 — Missing Production Security Headers & Risky `DEBUG=True` Default
- **Problem:** `manage.py check --deploy` reports 5 warnings: `SECURE_HSTS_SECONDS`, `SECURE_SSL_REDIRECT`, `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE` are unset, and `DEBUG` defaults to `True` if `DJANGO_DEBUG` is omitted. Also missing: `CSRF_TRUSTED_ORIGINS`, `DATA_UPLOAD_MAX_MEMORY_SIZE`, `FILE_UPLOAD_MAX_MEMORY_SIZE`, `whitenoise` static file serving, and shared `CACHES` (DRF throttles fall back to per-process `LocMemCache`).
- **Affected files:**
  - `backend/config/settings.py:35,45,127-134,145-154`
- **Impact:** Misconfigured deployment silently exposes tracebacks and dev fallback `SECRET_KEY`; cookies lack `Secure`; throttles fail across multi-worker/serverless instances; admin static assets break without `whitenoise`.
- **Recommended solution:** Default `DEBUG` to `False` (set `DJANGO_DEBUG=True` only in local `.env`); enable HTTPS/HSTS/secure-cookie flags when `not DEBUG`; configure `CSRF_TRUSTED_ORIGINS`, explicit upload limits, `whitenoise`, and a shared cache (Redis/DB cache) when running multiple workers.
- **How to verify:** Run `DJANGO_DEBUG=False DJANGO_SECRET_KEY=... python backend/manage.py check --deploy` and confirm **0 warnings** (excluding any reverse-proxy-handled `W008` if explicitly documented).

#### C-04 — JWT Access & Refresh Tokens Stored in `localStorage` (XSS Exposure)
- **Problem:** Frontend persists both `foresight_access_token` and 7-day `foresight_refresh_token` in `localStorage` with no `try/catch` wrapper (throws in restricted contexts).
- **Affected files:**
  - `frontend/src/api/client.ts:4-5,19-36`
- **Impact:** Any XSS vector (now or via future dependency) can exfiltrate both tokens and hijack user sessions for 7 days.
- **Recommended solution:** Move refresh tokens to `HttpOnly; Secure; SameSite=Lax` cookies (with CSRF protection) and hold short-lived access tokens in memory only; at minimum wrap `localStorage` access in `try/catch` and enforce strict CSP headers.
- **How to verify:** Inspect DevTools → Application → Local Storage after login; verify refresh token is absent from `localStorage` and present only in an `HttpOnly; Secure` cookie, and refresh/logout work end-to-end.

#### C-05 — `backend/requirements.txt` Is Out of Date (Missing 7 ML Packages & Production Server)
- **Problem:** `requirements.txt` still header-comments `# Phase 1–5 Backend Dependencies` and omits 7 packages installed in `.venv` during Phase 12 (`scikit-learn==1.10.0`, `numpy==2.5.5`, `scipy==1.18.1`, `joblib==1.6.0`, `cloudpickle==3.1.3`, `narwhals==2.31.0`, `threadpoolctl==3.8.0`). It also mixes dev-only `pytest`/`pytest-django` with runtime deps and lacks `gunicorn`, `whitenoise`, and `psycopg[binary]`.
- **Affected files:**
  - `backend/requirements.txt:1-13`
  - `backend/ml_classifier/trainer.py:110-111`
  - `backend/ml_classifier/views.py:60-68`
- **Impact:** Fresh cloud installs cannot run ML classification (and `MLTrainView.post` crashes with unhandled `RuntimeError` → HTTP `500`), nor run a production WSGI server or connect to PostgreSQL.
- **Recommended solution:** Split into `requirements.txt` (runtime + `gunicorn`, `whitenoise`, `psycopg[binary]`, `dj-database-url`, pinned ML packages if keeping ML) and `requirements-dev.txt` (`pytest`, `pytest-django`). Catch `RuntimeError` in `MLTrainView.post` and return HTTP `503`.
- **How to verify:** Create a fresh venv, run `pip install -r backend/requirements.txt`, run `python backend/manage.py check`, and test `gunicorn config.wsgi` boot.

---

### High Priority

#### H-01 — Codeforces `apiKey` / `apiSig` Leakage in Error Messages & HTTP 502 Responses
- **Problem:** When `include_sources=True`, signed `apiKey` and `apiSig` are sent as URL query params. On `requests.RequestException`, the exception string can contain the full URL, which is saved into `PlatformAccount.last_error` and returned verbatim in HTTP `502` responses.
- **Affected files:**
  - `backend/platforms/adapters/codeforces.py:141-144,255`
  - `backend/platforms/services.py:55-57`
  - `backend/platforms/views.py:87-88`
- **Impact:** User's Codeforces API key and request signature can leak into DB rows, logs, and API responses.
- **Recommended solution:** Sanitize/strip query strings and never pass raw `str(exc)` from `requests` to `last_error` or HTTP responses; map exceptions to safe error messages.
- **How to verify:** Unit-test `sync_codeforces_account` with a mocked `requests.ConnectionError` containing `apiKey=SECRET&apiSig=SIG`; assert neither `last_error` nor the `502` JSON contains `SECRET` or `SIG`.

#### H-02 — Uncaught Encryption Key Errors Leave `PlatformAccount.sync_status` Stuck at `"syncing"`
- **Problem:** `decrypt_secret()` runs *before* the `try:` block in `sync_codeforces_account`. Missing, rotated, or invalid-base64 `FIELD_ENCRYPTION_KEY` raises unhandled `ImproperlyConfigured`/`ValueError` (HTTP `500`), leaving `sync_status="syncing"` forever. `crypto.py:14` only rejects strings starting with `"replace-with-"`.
- **Affected files:**
  - `backend/platforms/services.py:33-41`
  - `backend/platforms/views.py:81-88`
  - `backend/platforms/crypto.py:12-25`
- **Impact:** Rotated/misconfigured keys crash sync with `500` and lock the account status permanently.
- **Recommended solution:** Move decryption inside the `try/except` block (resetting `sync_status="failed"` + safe error message) and validate Fernet key format eagerly in `crypto.py`.
- **How to verify:** Call sync with an invalid `FIELD_ENCRYPTION_KEY`; confirm clean `400`/`502` response and `sync_status == "failed"`.

#### H-03 — Any Authenticated User Can Trigger Global 5,000-Row Codeforces Problemset Sync
- **Problem:** `CodeforcesProblemsetSyncView` checks only `IsAuthenticated` (not `IsAdminUser`) to upsert up to 5,000 rows into the global `Problem` table. Line `107` calls `int(raw_limit)` without catching `ValueError` (HTTP `500`).
- **Affected files:**
  - `backend/platforms/views.py:100-113`
- **Impact:** Any user can trigger heavy global DB writes/CF rate-limiting (DoS) or force a `500` error with `?limit=abc`.
- **Recommended solution:** Restrict to `IsAdminUser` (or scheduled management command) and validate `limit` via DRF serializer (`min_value=1, max_value=5000`).
- **How to verify:** POST as a non-staff user and expect `403`; POST as staff with `limit=abc` and expect `400`.

#### H-04 — Unbounded `csv_text` / JSON Import Payloads (DoS) & Unhandled 500s
- **Problem:** `CsvImportView` caps uploaded *files* at 1 MB, but imposes **no byte cap** on JSON `csv_text` and **no row-count cap** (unlike `JsonImportView`'s 500-row cap). Malformed CSV triggers uncaught `csv.Error` (`500`), non-string `csv_text` triggers `AttributeError` (`500`). `JsonImportView` has no total byte cap (500 × 100 KB = 50 MB).
- **Affected files:**
  - `backend/submissions/views.py:221-275`
- **Impact:** Memory/CPU exhaustion DoS via huge payloads and unhandled `500` errors on malformed input.
- **Recommended solution:** Enforce 1 MB UTF-8 cap + 500-row cap on both file and `csv_text` paths; enforce total byte cap on JSON imports; validate `isinstance(csv_text, str)` and catch `csv.Error` returning `400`.
- **How to verify:** Test `csv_text` > 1 MB, > 500 rows, non-string `csv_text`, and malformed quotes; assert HTTP `400` on all.

#### H-05 — `SyncCaptureView` Still Runs Analysis & Leaks Data During Live Contest Lockout
- **Problem:** When `is_contest_submission=True` and `auto_analyze=True`, `SyncCaptureView` still executes `analyze_submission(sub)` — persisting mistakes, updating fingerprints, recomputing mastery, and returning `analysis_payload` (complexity estimates, `ast_metrics`, `tools_used`) — suppressing only `findings_payload`. Also `is_contest_submission` / `is_contest_active` are client-supplied and trusted across `ManualSubmissionCreateView`, `SyncCaptureView`, and `PreSubmitCheckView`.
- **Affected files:**
  - `backend/submissions/views.py:356-374`
  - `backend/prevention/views.py:29`
- **Impact:** Breaks strict live-contest fair-play guarantee by running analysis and leaking complexity/AST signals during active contests.
- **Recommended solution:** When `is_contest_submission=True`, skip `analyze_submission()` completely on ingest (mark pending/deferred) and return `analysis: null`. Document honestly that client-supplied contest flags are honor-system unless verified against platform contest timestamps.
- **How to verify:** POST to `/api/submissions/sync-capture/` with `is_contest_submission=True, auto_analyze=True`; assert `analysis` is `null` and 0 `SubmissionAnalysis`/`SubmissionMistake` rows were created.

#### H-06 — `rebuild_user_memory()` Wipes All User Fingerprint Overrides & Agent `static_analysis` Always Reports `findings: 0`
- **Problem:**
  1. `rebuild_user_memory()` executes `MistakeFingerprint.objects.filter(user=user).delete()`, destroying `is_dismissed`, `user_note`, `manual_revision_marked`, and fingerprint-level confirmations on every rebuild or Agent run.
  2. `agent/orchestrator.py` expects `analyze_submission()` to return a dict or object with `.mistakes`, but it actually returns a tuple `(SubmissionAnalysis, list[SubmissionMistake])`. So `ctx.analysis_result` is always `None` and `AgentRun.step_outputs` **always reports `findings: 0`**.
  3. Step 3 invokes `analyze_submission()` with `run_external=True` and already updates memory + knowledge map; Steps 5/6 call destructive `rebuild_user_memory()`; Step 7 recomputes knowledge map again.
- **Affected files:**
  - `backend/analysis/fingerprinting.py:572-589`
  - `backend/agent/orchestrator.py:96-105,144,164,188`
  - `backend/agent/tools.py:67-70`
- **Impact:** Silent permanent loss of user curation work + misleading `findings: 0` telemetry in Agent runs + wasted recomputation.
- **Recommended solution:** Refactor `rebuild_user_memory()` to upsert by `canonical_key` preserving user-editable fields (or snapshot/restore them inside a transaction). Unpack `analysis, mistakes = analyze_submission(...)` in the agent tool and pass flags to avoid duplicate recomputes / blocking CLI calls.
- **How to verify:** Dismiss and annotate a fingerprint, run rebuild + Agent run, confirm dismissal/note survive and `static_analysis` step reports the real non-zero `findings` count.

#### H-07 — `OLLAMA_ENABLED` Environment Variable Is Never Read
- **Problem:** `.env.example:21` defines `OLLAMA_ENABLED=False`, but no file in `backend/` reads it. `mentor/providers.py` unconditionally probes `GET {OLLAMA_BASE_URL}/api/tags` on every status/ask request (up to `1.2s` timeout, `30s` on chat).
- **Affected files:**
  - `backend/mentor/providers.py:18-19,231-236,275-281`
  - `backend/mentor/views.py:28`
  - `.env.example:21-23`
- **Impact:** In cloud deployments where Ollama doesn't run, every mentor call stalls waiting for a refused/timed-out HTTP request, even with `OLLAMA_ENABLED=False`.
- **Recommended solution:** Gate `OllamaMentorProvider` behind `_get_bool("OLLAMA_ENABLED", default=False)` and skip HTTP calls immediately when disabled.
- **How to verify:** Set `OLLAMA_ENABLED=False`, hit `/api/mentor/status/`, assert response returns in `< 50ms` with no outbound HTTP call attempted.

#### H-08 — Local ML Classifier: Ephemeral Artifacts, Unsafe `joblib.load`, & Missing Consent Check on Predict
- **Problem:**
  1. Saves `.joblib` pickle files to `backend/ml_classifier/artifacts/` on local disk — incompatible with serverless/ephemeral/multi-instance deploys.
  2. `joblib.load(artifact)` uses pickle deserialization without path-containment validation (against `ARTIFACT_DIR`) or HMAC/integrity check.
  3. `predict_submission_category()` does **not** check `has_ml_consent(user)` — revoking consent still serves predictions from previously trained artifacts (which are also never deleted on revocation).
- **Affected files:**
  - `backend/ml_classifier/trainer.py:21,189-194,226-232`
- **Impact:** Broken on serverless/scaled hosts, unsafe deserialization risk if DB path is tampered with, and privacy-consent violation after opt-out.
- **Recommended solution:** Enforce `has_ml_consent(user)` inside `predict`, delete user artifacts on consent revocation, verify resolved `artifact_path` is strictly inside `ARTIFACT_DIR` (or store model bytes in object storage / DB with integrity check or switch to safe format like `skops`).
- **How to verify:** Train model with consent on, revoke consent, confirm `/api/ml/predict/` returns `403` and old `.joblib` file is deleted.

#### H-09 — Revision Scheduler Never Re-Triggers Mastered Items
- **Problem:** `if key in existing_by_key: continue` permanently skips any problem, fingerprint, or concept that already has a `RevisionItem` row — even when `status="mastered"` and the user subsequently fails that problem, the mistake recurs, or mastery decays.
- **Affected files:**
  - `backend/revision/scheduler.py:91-93,143-145,180-182`
- **Impact:** Spaced-repetition queue stops catching regressions forever after a single mastery cycle.
- **Recommended solution:** When an existing item is `mastered` and a newer failure/recurrence occurred after `last_reviewed_at`, reopen it (`status="due"`, reset interval step) with `updated_at` guard.
- **How to verify:** Mark an item `mastered`, add a newer WA submission for the same problem, run sync, confirm item re-enters `due` queue.

#### H-10 — Multi-Language & C++ Rule Bugs Causing High-Confidence False Positives / Negatives
- **Problem:**
  - **Python (`multi_lang.py:90-147,168-187,205-207`):** `has_recursion`/`has_memo` never reset per function (cross-function tainting); `PY_RANGE_PLUS_ONE` flags valid `range(1, n+1)`; any nested loop blindly labeled `O(n^2)`.
  - **Java (`multi_lang.py:274,292,345-348`):** `JAVA_STRING_REF_EQUALITY` falsely matches `if (s.equals("a") && x == 1)` and `char` comparisons; `JAVA_INT_MUL_OVERFLOW` flags `long * long`; brace depth ignores strings/braceless loops.
  - **Exception mismatch (`multi_lang.py` vs `analysis/services.py:199`):** `_validate_size` raises `ValueError` instead of `UntrustedCodeValidationError`, bypassing handler.
  - **C++ (`cpp_rules.py:126-137,162-165,227-231,251-255,289-295,328,352-354,389-390,422-444,495,682,700,748`):** `_rule_missing_return` flags valid `if/else` returns (`0.86` confidence); `int32_vars`, `known_sized_vars`, `array_sizes` are file-global (cross-function collisions); `vector<int> v(n, 1e9)` flagged as `CPP_OVERSIZED_ALLOC`; any `if` suppresses `CPP_RECURSION_NO_BASE`; any `[` suppresses `CPP_UNMEMOIZED_RECURSION`; raw fixed C-array `a[i]` missed in benchmark (`7/8`).
- **Affected files:** `backend/analysis/engine/multi_lang.py`, `backend/analysis/engine/cpp_rules.py`, `backend/analysis/services.py:199`
- **Impact:** Misleading diagnostics erode developer trust in Foresight's core value proposition.
- **Recommended solution:** Scope Python/C++ tracking per function AST node; parse Java properly (or tighten regexes skipping literals/comments); raise `UntrustedCodeValidationError`; expand `benchmark.py` with negative/FP test cases before tuning rules.
- **How to verify:** Add unit tests for each FP/FN case above (e.g., `if/else` return, `vector<int> v(n, 1e9)`, `long * long`, two Python functions where only one is recursive, `range(1, n+1)`) and run `pytest` + `benchmark.py`.

#### H-11 — Chrome Extension Sync Integrity Bugs (Queue Race, Deadlock, Logout Leak, Observer Leak, `doc.body` Fallback, SPA Gap)
- **Problem:**
  1. **Logout data leak (`authManager.ts:102-106`):** Logout nulls tokens/username but does NOT clear `syncQueue`, `lastSyncedAt`, `lastSyncedProblem`, `lastError`, `contestLockoutActive`, `isProcessing`, or badge. User B logging in uploads User A's queued submissions!
  2. **Permanent `isProcessing` deadlock (`syncQueue.ts:72,87,158`):** Stored in `chrome.storage.local`; if MV3 suspends/kills the service worker mid-fetch, `isProcessing` stays `true` forever, halting all syncs.
  3. **Lost-update queue race (`syncQueue.ts:20-35,77-157`, `serviceWorker.ts:89-94`):** Uncoordinated read-modify-write overwrites newly enqueued captures when `processSyncQueue` saves stale `remaining`.
  4. **Observer/`setInterval` leak (`contentScript.ts:113-123`):** Calls `waitForVerdict(..., 65_000)` *before* checking `authenticated`/`syncEnabled`/`paused`, leaking observers and 250ms timers with no AbortSignal.
  5. **`doc.body` fallback false verdicts (`leetcodeAdapter.ts:267-300`, `verdictObserver.ts:40-46`):** Observes/parses all of `doc.body` when `[data-e2e-locator="submission-result"]` isn't mounted yet, potentially matching stale words like `"Accepted"` in problem text.
  6. **No SPA navigation handling (`contentScript.ts:75-171`, `manifest.json:21-24,30-35`):** Initializes once at `document_idle` on `/problems/*` only; navigating inside LeetCode's React SPA from `/` or `/problemset/*` never injects scripts, and switching into/out of `/contest/` never resets `contestLockoutActive` or `priorVerdictSignature`.
- **Affected files:**
  - `extension/src/background/authManager.ts:102-106`
  - `extension/src/background/syncQueue.ts:20-35,72-158`
  - `extension/src/background/serviceWorker.ts:89-94`
  - `extension/src/content/contentScript.ts:75-171`
  - `extension/src/adapters/leetcodeAdapter.ts:267-300`
  - `extension/src/content/verdictObserver.ts:40-46`
  - `extension/public/manifest.json:21-24,30-35`
- **Impact:** Cross-account data pollution, silent lost submissions, permanently stalled sync queues, false verdicts, missed SPA captures, and browser slowdown.
- **Recommended solution:** Clear all user-scoped storage on logout; move `isProcessing` to `chrome.storage.session` or add a lease timestamp (e.g., 60s TTL); serialize queue mutations via an in-memory promise lock + re-read before write; check auth/pause *before* starting `waitForVerdict` and add AbortSignal; remove `doc.body` text-match fallback (require result container); broaden manifest match to `https://*.leetcode.com/*` and watch `location.href` / `navigation` API to re-init on SPA transitions.
- **How to verify:** Add extension Vitest tests for logout clearing queue, stale `isProcessing` recovery, concurrent enqueue during flush, signed-out submit (0 observers), and SPA route switching; verify live on LeetCode navigating from `/problemset/` → `/problems/<slug>/`.

#### H-12 — Extension Production Manifest Ships Mock-Judge URLs & Lacks Production Host Permissions
- **Problem:** `manifest.json` includes `http://127.0.0.1:4173/*` and `http://localhost:4173/*` (mock judge) and registers `LocalMockAdapter` in production, while omitting any deployed HTTPS backend origin or `optional_host_permissions`. Also omits `https://www.leetcode.com/*`, icons (`16`/`48`/`128`), and has a version mismatch (`0.2.0` vs `package.json` `0.1.0`).
- **Affected files:**
  - `extension/public/manifest.json:4-14,21-24,30-35`
  - `extension/src/adapters/registry.ts:3,11`
  - `extension/src/popup/popup.html:318,337,356,370`
  - `extension/src/background/authManager.ts:8`
  - `extension/package.json:4`
- **Impact:** Deployed users cannot connect the extension to an HTTPS backend; Chrome Web Store review may reject unused dev/localhost permissions and missing icons.
- **Recommended solution:** Remove/dev-gate `mock-judge` matches and `LocalMockAdapter`; add `optional_host_permissions: ["https://*/*"]` (request dynamically on login) or pin the production API domain; add `www.leetcode.com`, extension icons, and align version numbers; make popup "Open app" link derive from configured origin.
- **How to verify:** Build extension in prod mode, inspect `dist/manifest.json` for zero `:4173` references, verify icons load in `chrome://extensions`, and test connecting to an HTTPS staging API.

#### H-13 — `OverviewDashboard` Attempts Chart Truncated at `[:200]` & Local TZ Mismatch
- **Problem:** Backend `SubmissionListView` hard-caps results at `qs[:200]` with no pagination. `OverviewDashboard` builds its 7d/30d `Attempts` bar chart client-side from that truncated list using local browser dates, which can disagree with the UTC server-aggregated `OverviewAnalytics` right below it. Backend also silently slices findings (`[:200]`) and fingerprints (`[:100]`).
- **Affected files:**
  - `frontend/src/components/OverviewDashboard.tsx:53-58,76-115`
  - `backend/submissions/views.py:69`
  - `backend/analysis/views.py:113,186`
- **Impact:** Users with > 200 submissions see silently wrong chart counts and missing activity bars.
- **Recommended solution:** Power the Overview Attempts chart from `/api/submissions/analytics/?days=...` (server-aggregated) and add DRF pagination to list endpoints (`submissions`, `findings`, `fingerprints`).
- **How to verify:** Seed 250 submissions (30 in the last 7 days) and verify Overview 7d bar total matches `/api/submissions/analytics/?days=7`.

#### H-14 — Hero Slide Math Mixes All-Time Fingerprint Count With Capped Submission Count
- **Problem:** `HeroPatternSection` computes `const denom = Math.max(submissions.length, activeFps[0].occurrence_count)` using only `activeFps[0]` for *every* slide, displaying `"Found in ${fp.occurrence_count} of your last ${denom} submissions"` even though `occurrence_count` is all-time and `submissions.length` is capped at 200. Slide 1+ can exceed `denom`.
- **Affected files:**
  - `frontend/src/components/HeroPatternSection.tsx:51-58`
- **Impact:** Factually inaccurate hero copy (e.g., `"Found in 14 of your last 9 submissions"`).
- **Recommended solution:** Display honest all-time metadata (`"Seen ${fp.occurrence_count} times across your analyzed history"`) or fetch exact scoped counts from backend analytics.
- **How to verify:** Test with 2 fingerprints where `activeFps[0].occurrence_count < activeFps[1].occurrence_count` and confirm copy is mathematically accurate.

#### H-15 — Filter-Corrupted Summary Counts in `RevisionQueueSection` & `RecommendationsSection`
- **Problem:** After reviewing/updating an item while a status filter is active, both components overwrite `prev.summary` by recounting only the filtered `nextResults` array (and Recommendations' `limit: 12` slice), zeroing counts for every other status.
- **Affected files:**
  - `frontend/src/components/RevisionQueueSection.tsx:100-115`
  - `frontend/src/components/RecommendationsSection.tsx:109-122`
- **Impact:** Filter badge/dropdown counts become incorrect immediately after user actions.
- **Recommended solution:** Re-fetch summary counts from the backend or adjust only the transitioned status deltas (`-1` old, `+1` new) instead of recounting the filtered slice.
- **How to verify:** Filter to `due`, mark 1 item reviewed, confirm `mastered`/`due`/`snoozed` totals all remain accurate.

#### H-16 — No URL Routing (State-Only Navigation) & Collapsed `revision`/`mentor` Routes
- **Problem:** `App.tsx` tracks navigation solely via `useState<NavSectionId>("overview")`. Browser Back/Forward, page refresh, and deep links all reset to Overview. `"revision"` and `"mentor"` IDs render `<PracticeView />` without selecting a tab or scrolling.
- **Affected files:**
  - `frontend/src/App.tsx:28,130-144,372-378`
  - `frontend/src/types/navigation.ts:7-8`
- **Impact:** Poor web/PWA UX; users cannot bookmark or share links to Submissions, Knowledge Map, or specific problems.
- **Recommended solution:** Adopt React Router (or sync `window.location.pathname` / `popstate`) and wire route parameters/initial tabs for `revision` and `mentor`.
- **How to verify:** Open `/submissions`, refresh page, click Back button — confirm active view matches URL.

#### H-17 — Missing Frontend UI for ML Classifier + Tablet Header Breakpoint Mismatch
- **Problem:**
  1. `SettingsView.tsx:226-237` exposes `allow_ml_training_consent`, but there is **no `api/ml.ts` and no UI** for `/api/ml/status/`, `/api/ml/train/`, or `/api/ml/predict/`.
  2. `App.tsx:204,218,246` mixes `md:flex-nowrap md:h-[84px]` with `order-3 lg:order-2 w-full lg:w-auto`, squeezing a full-width `<nav>` into an `84px` single row on tablets (`768px–1023px`).
- **Affected files:**
  - `backend/ml_classifier/urls.py:7-11`
  - `frontend/src/components/SettingsView.tsx:226-237`
  - `frontend/src/App.tsx:204,218,246`
- **Impact:** Users can opt into ML training with zero visibility or controls; tablet navigation layout breaks between 768px and 1023px.
- **Recommended solution:** Add a minimal ML Classifier panel (or clearly label consent as "upcoming" until wired) and align header breakpoints consistently on `lg:` (`lg:flex-nowrap lg:h-[84px]`).
- **How to verify:** Test layout at `768px`, `900px`, and `1024px` widths; verify ML status/train/predict panel works once built.

#### H-18 — Zero PWA Assets & No `AbortController` / Error Surfacing Across Frontend
- **Problem:**
  1. `frontend/public/` does not exist — **no web app manifest, no service worker, no `192×192`/`512×512` icons, no `apple-touch-icon`, no favicon, no offline fallback**, despite `index.html` setting `theme-color` and `viewport-fit=cover`.
  2. `App.tsx:100-128` discards `loadHealth()`'s abort cleanup; no other view uses `AbortController`, request sequence guards, or search debouncing (`SubmissionsView` fires an API call per keystroke). Multiple components silently `.catch(() => null)` and show fake empty states on API failure.
- **Affected files:**
  - `frontend/index.html:1-20`
  - `frontend/src/App.tsx:100-128`
  - `frontend/src/components/OverviewAnalytics.tsx:50-68`
  - `frontend/src/components/SubmissionsView.tsx:102-122,216-234`
  - `frontend/src/components/OverviewDashboard.tsx:54-55`, `PracticeView.tsx:32-33`, `AgentRunsPanel.tsx:25-27`, `MentorPanel.tsx:23-30`, `MistakeMemorySection.tsx:109`
- **Impact:** App is **not installable as a PWA** and has zero offline shell; rapid filtering/typing causes stale race responses; outages look like "no data yet".
- **Recommended solution:** Add `vite-plugin-pwa` (or `public/manifest.webmanifest`, icons, minimal network-first SW for static shell); add `AbortController` + 250ms search debounce + real error banners with Retry buttons.
- **How to verify:** Lighthouse PWA audit passes installability criteria; DevTools Offline mode serves app shell; typing rapidly in Submissions fires 1 debounced request; simulating `500` shows an error state (not empty state).

#### H-19 — Monolithic Frontend JS Bundle (895.7 KB Single Chunk)
- **Problem:** Zero `React.lazy` / `Suspense` code splitting in `frontend/src/`. `recharts`, `lucide-react`, and every view bundle into `dist/assets/index-BZhA03-E.js` (`917,197 B` minified).
- **Affected files:**
  - `frontend/src/App.tsx`
  - `frontend/vite.config.ts`
- **Impact:** Slower initial load and parse time on mobile devices and cold caches.
- **Recommended solution:** Lazy-load secondary views (`SubmissionsView`, `PatternsView`, `KnowledgeMapView`, `PracticeView`, `IntegrationsView`, `SettingsView`) and configure `manualChunks` in Vite for `recharts`.
- **How to verify:** Run `npm run build` and confirm initial entry chunk drops below ~300 KB minified with separate view/chart chunks.

#### H-20 — VS Code Companion Is Unbuilt & Never Refreshes Expired Tokens
- **Problem:** `companion/vscode-foresight/package.json:11` points to `./out/extension.js`, but `out/` and `node_modules/` do not exist. `src/extension.ts:6,79-81` saves `REFRESH_SECRET_KEY` in `SecretStorage` but **never reads it or calls `/api/auth/refresh/`**, so sync breaks every 30 minutes. Also lacks Sign Out command, `AbortController` timeouts, `try/catch`, persistent pause state, client 100 KB cap, URL validation, and non-C++ support.
- **Affected files:**
  - `companion/vscode-foresight/package.json:10-11,27-32,39`
  - `companion/vscode-foresight/src/extension.ts:6,24,28,64,78-81,105,112-137,144`
- **Impact:** Companion cannot be installed/run as-is and stops syncing after 30 minutes.
- **Recommended solution:** Compile with `npm install && npm run compile`, implement single-flight token refresh + logout + error handling, and make language dynamic from `document.languageId`.
- **How to verify:** Launch Extension Development Host, wait past access token expiry (or mock `401`), trigger sync, confirm refresh succeeds silently.

---

### Medium Priority

#### M-01 — Unhandled Backend HTTP 500s Across Validation & Race Paths
- **Problem:**
  - `RegisterView` TOCTOU duplicate username/email race (`IntegrityError`).
  - `PlatformAccountDetailView` PATCH to existing `(platform, handle)` (`IntegrityError`) + stale `sync_status`.
  - `SubmissionAnalyticsView` `?days=999999999` (`OverflowError`).
  - `PlatformAccount` `external_id` fallback not truncated to 128 chars.
- **Affected files:** `backend/accounts/serializers.py:85-95`, `accounts/views.py:45-49`, `platforms/views.py:56-61`, `platforms/serializers.py:163-177`, `platforms/adapters/codeforces.py:266`, `submissions/views.py:289-290`, `submissions/analytics.py:33-35`
- **Impact:** Avoidable `500` responses from valid edge-case inputs or concurrent requests.
- **Recommended solution:** Catch `IntegrityError` → `400`/`409`; clamp `days` (`1..3650`); truncate `external_id` to `128`; sync `sync_status` when platform changes.
- **How to verify:** Add targeted API tests for duplicate concurrent signup, PATCH collision, and `?days=999999999`.

#### M-02 — Auth Timing Side-Channel & Throttle Gaps
- **Problem:** `LoginSerializer.validate` returns early on unknown email without running password hashing (email enumeration timing). `AuthRateThrottle` inherits `AnonRateThrottle` (authenticated callers bypass it); `TokenRefreshView` lacks `auth` throttle; `LogoutView` blacklists any valid refresh token without checking ownership.
- **Affected files:** `backend/accounts/serializers.py:121-126`, `accounts/throttles.py:6`, `accounts/urls.py:19`, `accounts/views.py:65-81`
- **Impact:** Weakened brute-force protection and minor account enumeration signal.
- **Recommended solution:** Run dummy `check_password` on unknown email; apply explicit IP+user throttle on login/register/refresh; check `token["user_id"] == request.user.id` in `LogoutView`.
- **How to verify:** Verify `LogoutView` returns `403` for another user's token and 16th rapid refresh/login returns `429`.

#### M-03 — `ingest_structured_rows` Validation & `ManualSubmissionCreateView` Tags Parsing
- **Problem:** Structured row ingestion bypasses `min_value=0` (allows negative `runtime_ms`/`memory_kb`/`passed_test_count`), doesn't truncate `external_submission_id`, and `upsert_problem` lacks dedup when `external_id=""`. Comma-separated `tags` only works for multipart `QueryDict` (not JSON), and manual submissions don't trigger analysis.
- **Affected files:** `backend/submissions/services.py:99-112,185-266,356-360`, `submissions/views.py:121-127`
- **Impact:** Bad/negative metrics can pollute analytics and DB constraints can race.
- **Recommended solution:** Validate non-negative ints, truncate IDs, catch `IntegrityError`, normalize string/list `tags` for JSON too.
- **How to verify:** Import JSON row with `runtime_ms: -10` and confirm `400` or sanitized `null`.

#### M-04 — Heavy Query Patterns & N+1 Queries
- **Problem:**
  - `SubmissionListView` & `analytics.py` load full `source_code` TEXT blobs (up to 100 KB × 200 = 20 MB/call) just to compute `bool(source_code)`.
  - `revision/scheduler.py:146` calls `fp.occurrences.order_by("-created_at").first()` bypassing `prefetch_related` (N+1) and creates items non-atomically.
  - `recommendations/engine.py:161,255` runs 24× `get_or_create` + `sync_problem_concepts` and loads `list(Problem.objects.all())` on every refresh.
  - `platforms/services.py:66-157` holds a single `transaction.atomic()` while sleeping `2.1s` per CF API request.
  - `analysis/fingerprinting.py:572-589` is O(submissions × fingerprints) with row-by-row snapshot deletes.
- **Affected files:** `submissions/views.py:68-69`, `submissions/serializers.py:43-44`, `submissions/analytics.py:37,94`, `revision/scheduler.py:113,140,146,149,184`, `recommendations/engine.py:160-161,255-265`, `platforms/services.py:66-157`, `analysis/fingerprinting.py:572-589`
- **Impact:** Slow API latency, high memory usage, and lock contention as user data grows.
- **Recommended solution:** Use `.defer("source_code")` + SQL `Case/When` annotation for `has_source_code`; sort prefetched occurrences in Python; gate starter catalog seed to migration/management command; keep HTTP sleeps outside DB transactions; batch snapshot updates.
- **How to verify:** Assert query counts with `django_assert_num_queries` in pytest and inspect peak RAM during list/analytics calls.

#### M-05 — Fingerprinting & Evolution Logic Bugs
- **Problem:**
  - `fingerprinting.py:438` parses Python/Java with C++ Tree-sitter tokenizer.
  - `line 373` names variable `avg_conf` but computes `max(...)`.
  - `lines 459-462` match `canonical_key` without filtering `is_dismissed=False` (reattaches findings to dismissed patterns).
  - `line 331`: untagged AC submissions advance clean streaks for *every* fingerprint.
  - `lines 465-478`: cosine merge threshold `0.82` is mathematically unreachable (~`0.60` max when AST tokens empty — dead code).
  - `analysis/services.py:242-247` fails to preserve `confidence=1.0`/`evidence_level=CONFIRMED` on re-analysis and triggers memory/knowledge recomputes even on contest/evolution calls.
  - `evolution.py:12-19,109-110,152` skips Python/Java, collapses duplicate `(category, rule_code)` findings, and truncates `unified_diff` at 200 lines silently.
- **Affected files:** `backend/analysis/fingerprinting.py`, `backend/analysis/services.py`, `backend/submissions/evolution.py`
- **Impact:** Skewed streak counts, lost confirmations, broken Python/Java evolution diffs, and phantom re-attachment to dismissed mistakes.
- **Recommended solution:** Branch tokenizer by language; filter `is_dismissed=False` on fingerprint attach; require concept overlap for clean streaks; tune/remove dead cosine merge; preserve confirmation confidence; support Python/Java in `evolution.py` with `is_truncated` flag.
- **How to verify:** Add tests for untagged AC streak neutrality, dismissed fingerprint non-reattachment, and Python evolution diff.

#### M-06 — Analytics & Difficulty-Band Inconsistencies
- **Problem:** `submissions/services.py:290` maps `easy=1000, medium=1500, hard=2000`, while `knowledge/estimator.py:56-61` maps `easy=900, medium=1500, hard=2100`. `analytics.py` `rating_history` ignores the `days` filter, uses raw unnormalized tags in `tag_breakdown`, and buckets `daily_timeline` in UTC only. `OverviewAnalytics.tsx:404` plots `contest_id` on XAxis (non-uniform spacing). `MistakeMemorySection.tsx:170-200` mutates summary/chart when lifecycle filter changes.
- **Affected files:** `backend/submissions/services.py:290`, `backend/knowledge/estimator.py:56-61`, `backend/submissions/analytics.py:77,137-163`, `frontend/src/components/OverviewAnalytics.tsx:404`, `frontend/src/components/MistakeMemorySection.tsx:170-200`
- **Impact:** Inconsistent ratings/proficiency across tabs and misleading X-axis slopes.
- **Recommended solution:** Extract one shared difficulty-mapping constant; filter `rating_history` by `days`; use `contest_time` on rating XAxis; derive memory summary from unfiltered fingerprints.
- **How to verify:** Confirm Easy/Hard rating constants match across apps and changing lifecycle tab leaves top briefing constant.

#### M-07 — `knowledge` Mistake Double-Counting & Diagnostic Edge Cases
- **Problem:** `mistakes_by_problem[pid]` sums non-dismissed mistakes across *all* attempts (even after fixed) and adds the full total to every linked concept. `classify_diagnostic_status` returns `LIMITED_PRACTICE` for low-proficiency metadata-only WA/CE and for high-proficiency recurring fingerprints. `problem_samples[:15]` slices in arbitrary dict order.
- **Affected files:** `backend/knowledge/estimator.py:102-118,138-159,287-300,310`, `backend/knowledge/views.py:69-70`
- **Impact:** Inflated penalties on multi-topic/multi-attempt problems and misleading diagnostic labels.
- **Recommended solution:** Deduplicate/decay resolved problem mistakes, handle metadata-only & high-proficiency-recurring states cleanly, sort `problem_samples` by recency.
- **How to verify:** Unit-test a problem fixed on attempt 2 and verify penalty reflects resolved state; assert `LIMITED_PRACTICE` is not emitted when recurring fingerprints > 0.

#### M-08 — `recommendations` Ignores `RevisionItem` & `revision` Bypasses Lifecycle Engine
- **Problem:** `recommendations/engine.py:322-332` never queries `revision.models.RevisionItem`, so overdue spaced-repetition items don't boost priority. `RecommendationListView` returns `count = len(filtered[:limit])` instead of total filtered count. `revision/scheduler.py:239-247` mutates `fp.lifecycle_status` directly instead of calling `recompute_fingerprint_lifecycle(fp)`.
- **Affected files:** `backend/recommendations/engine.py:322-332,435`, `backend/recommendations/views.py:65-67`, `backend/revision/scheduler.py:239-247`
- **Impact:** Disconnected intelligence loop between Revision and Recommendations.
- **Recommended solution:** Pass due/overdue `RevisionItem` IDs into ranking, return true `total_count`, and call `recompute_fingerprint_lifecycle(fp)` on failed review.
- **How to verify:** Create an overdue `RevisionItem` and confirm its `revision_priority` boosts rank.

#### M-09 — `ml_classifier` `LinearSVC` Missing Confidence, No Feature Schema Check, & No Revocation Cleanup
- **Problem:** `linear_svc` never populates `confidence` (`predict_proba` absent); prediction ignores saved `bundle["features"]` order; revoking consent leaves old `MLModelRun` rows/files intact.
- **Affected files:** `backend/ml_classifier/trainer.py:142-144,233-240`
- **Impact:** Silent mispredictions if feature vectors ever evolve; leftover training artifacts after opt-out.
- **Recommended solution:** Wrap `LinearSVC` in `CalibratedClassifierCV` (or report `confidence: null` explicitly with docs), assert `bundle["features"] == FEATURE_NAMES`, and delete files on revocation.
- **How to verify:** Test prediction after altering a mock bundle's feature list and confirm safe rejection.

#### M-10 — `mentor` Silent Fallback & `agent` Manual-Only Trigger
- **Problem:** `mentor/views.py:88-91` catches `Exception` and silently falls back to template with no logging or failure reason. `OLLAMA_BASE_URL` isn't restricted to localhost. Free-text/fingerprint mentor asks don't carry a contest flag check. `agent` only runs when manually triggered (never auto-triggered on submission/feedback).
- **Affected files:** `backend/mentor/views.py:88-91`, `mentor/providers.py:18,255-260`, `mentor/context_builder.py:37-40`, `agent/orchestrator.py`
- **Impact:** Hard to debug Ollama failures; stale Agent panel until manually clicked.
- **Recommended solution:** Log fallback exceptions with structured error reason; validate `OLLAMA_BASE_URL` scheme/host; optionally enqueue agent run on submission/feedback (or clearly label manual-run behavior).
- **How to verify:** Point `OLLAMA_BASE_URL` at an invalid port with `OLLAMA_ENABLED=True`; confirm structured warning log and honest fallback message.

#### M-11 — Blocking External CLI Analyzers (`cppcheck` / `clang++`) & Sanitizer Gaps
- **Problem:** `analyze_submission` and `prevention/service.py:63` synchronously run `cppcheck`/`clang++` (`5s` timeout each) inside HTTP request threads when installed. `sanitize_for_cli_analyzer` strips quoted `"..."` includes with `/`, `\`, or `..`, but misses angle-bracket absolute `#include </...>` and line continuations.
- **Affected files:** `backend/analysis/engine/external_analyzers.py:14-31`, `backend/prevention/service.py:41-44,63`
- **Impact:** Request latency spikes up to 10s; incomplete `#include` sanitization if CLI analyzers are installed on a server.
- **Recommended solution:** Default `run_external=False` for synchronous web/pre-submit requests (run only in background worker or opt-in local mode), and tighten `#include` sanitization to reject all absolute paths and line-continued includes.
- **How to verify:** Unit-test `#include </etc/passwd>` is stripped and `prevention` completes without invoking subprocesses.

#### M-12 — Frontend `multipart` Upload Functions Bypass `apiRequest()` + Non-JSON Edge Cases
- **Problem:** `uploadSubmissionWithFile` and `importCsvFile` bypass `apiRequest()` — no 401 refresh retry, raw `res.json()` crashes on HTML `413`/`500`/`502`, plain `Error` thrown instead of `ApiError`. In `apiRequest()`, `VITE_API_BASE_URL` isn't trimmed of trailing slashes, `200` non-JSON silently returns `null as T`, and there is no request timeout.
- **Affected files:** `frontend/src/api/submissions.ts:15,56-70,89-103`, `frontend/src/api/client.ts:3,75,119-131`, `frontend/src/api/health.ts:9`
- **Impact:** Broken uploads after token expiry or proxy error pages.
- **Recommended solution:** Route `FormData` uploads through `apiRequest()` (omitting `Content-Type` so browser sets boundary), normalize `API_BASE`, throw on unexpected non-JSON, add timeout support.
- **How to verify:** Simulate `401` on CSV upload → verify auto-refresh + retry succeeds; simulate HTML `502` → verify readable `ApiError`.

#### M-13 — Integrations UX Bugs & Unscoped Practice Workspace Draft
- **Problem:**
  - `IntegrationsView.tsx:145-153`: Disconnect immediately deletes account with no confirmation modal or disabled busy state.
  - `IntegrationsView.tsx:498-503`: `csvSummary` always renders green even if `error_count > 0` or `created_count === 0`.
  - `IntegrationsView.tsx:462-473`: Loading sample CSV doesn't clear `<input type="file">` value.
  - `IntegrationsView.tsx:37-54`: `getProfileUrl()` skips `encodeURIComponent(handle)`.
  - `PracticeWorkspacePanel.tsx:13,33-53,304`: `localStorage` draft key isn't scoped by user ID (leaks draft code between accounts on shared browser); plain `<textarea>` has no line numbers/Tab handling/syntax highlighting.
- **Affected files:** `frontend/src/components/IntegrationsView.tsx`, `frontend/src/components/PracticeWorkspacePanel.tsx`
- **Impact:** Accidental account deletion, misleading CSV status colors, cross-account draft leakage.
- **Recommended solution:** Add confirm modal + per-row busy state, conditional summary colors, `encodeURIComponent`, and key draft storage by `foresight_practice_draft_v1_${user.id}`.
- **How to verify:** Switch between two users in same browser and confirm drafts are isolated; trigger CSV import with 1 bad row and confirm warning/error styling.

#### M-14 — Extension Code Extraction, Retry/Alarm, Sender Validation, & Popup Gaps
- **Problem:**
  - `leetcodeBridge.ts:34-38` picks largest Monaco model (not active); `leetcodeAdapter.ts:135,198-220` 250ms timeout falls back to virtualized `.view-line` (truncates long files) or bare `textarea`.
  - Fragile LeetCode selectors & broad `Ctrl+Enter` / `"submit"` button listeners (`leetcodeAdapter.ts:93-115,227-257,283-286`).
  - `syncQueue.ts:119-153`: No max-retry/dead-letter queue, silent drop of non-401/429 `4xx`, head-of-line `break` blocking queue, misleading `401` retry message after logout.
  - `serviceWorker.ts:22-37,45-113`: `setTimeout` `"OK"` badge clear can be killed by SW sleep; `alarms.create` only in `onInstalled` (not `onStartup`); `updateBadge()` missing on login/logout/pause/alarm; `onMessage` doesn't validate `sender.id === chrome.runtime.id` or restrict privileged commands.
  - `popup.ts` / `popup.html`: Missing `try/catch`, disabled loading states, password clearing after login, HTTPS enforcement for non-localhost URLs, `role="alert"` / `aria-live`, focus rings, and unused `lastSyncedAt`.
- **Affected files:** `extension/src/content/leetcodeBridge.ts`, `extension/src/adapters/leetcodeAdapter.ts`, `extension/src/background/syncQueue.ts`, `extension/src/background/serviceWorker.ts`, `extension/src/popup/popup.html`, `extension/src/popup/popup.ts`
- **Impact:** Truncated code captures, stuck badges, stalled retry queues, weak popup accessibility/error handling.
- **Recommended solution:** Query active/focused Monaco editor instance, bound retries with dead-letter list, register alarm in `onStartup`, validate `sender`, add `try/catch` + ARIA live regions + HTTPS check in popup.
- **How to verify:** Capture a 200-line LeetCode submission and verify full file syncs intact; simulate 5xx failures and verify dead-letter handling; test popup error states with keyboard navigation.

#### M-15 — Unused Frontend API Exports & Unwired Backend Endpoints
- **Problem:** Exported with zero callers: `importJsonSubmissions()` (`frontend/src/api/submissions.ts:105`), `getSyncStatus()` (`submissions.ts:123`). Backend endpoints with no UI: `ml_classifier` (`ml/*`), `POST /api/platforms/codeforces/problemset/sync/`, `GET /api/agent/runs/<pk>/`, `GET /api/profiles/<pk>/`. `MentorPanel.tsx` fetches all sessions but renders only `sessions[0]`. `AgentRunsPanel.tsx` lacks initial loading state and run history list.
- **Affected files:** `frontend/src/api/submissions.ts:105,123`, `frontend/src/components/MentorPanel.tsx:14,27,55`, `frontend/src/components/AgentRunsPanel.tsx:13`
- **Impact:** Incomplete feature exposure vs documented capabilities.
- **Recommended solution:** Wire UI for high-value endpoints (Mentor history, Agent runs list, ML panel) or remove dead wrappers.
- **How to verify:** Confirm every exported API helper is called or intentionally marked internal.

#### M-16 — Mobile Safe-Area Insets Missing & Touch Targets Under 44px
- **Problem:** `frontend/index.html:5` sets `viewport-fit=cover`, but `frontend/src/index.css` contains **zero** `env(safe-area-inset-*)` rules. Multiple interactive controls fall below the 44×44px minimum touch target: `.fs-avatar` (`36px`), `.fs-circle-btn` (`40px`, overridden to `36px`), `7d`/`30d` buttons (`32px`), filter selects/buttons (`34px–38px`), account menu items (`py-2`). `KnowledgeSkillGraph.tsx:159` has `min-w-[820px]` inside horizontal scroll.
- **Affected files:** `frontend/src/index.css:283-286,310-313`, `frontend/src/App.tsx:282-329`, `frontend/src/components/OverviewDashboard.tsx:263,273,564`, `frontend/src/components/MistakeMemorySection.tsx:430`, `frontend/src/components/KnowledgeSkillGraph.tsx:159`
- **Impact:** Content can overlap iPhone notch/home-indicator in standalone PWA mode; small tap targets frustrate mobile users.
- **Recommended solution:** Add `env(safe-area-inset-*)` padding on header/footer/modals and bump mobile tap targets to `min-h-[44px] min-w-[44px]` under `@media (pointer: coarse)`.
- **How to verify:** Inspect on iOS Safari / Chrome DevTools mobile emulation (`390×844` with notch frame) and measure clickable target boxes.

#### M-17 — Accessibility Gaps Across Views
- **Problem:** Clickable `<tr>` (`SubmissionsView.tsx:780`) and `<article>` (`KnowledgeMapView.tsx:370`) lack keyboard navigation (`role`, `tabIndex`, `onKeyDown`). `OverviewDashboard.tsx:542-601` modal lacks Escape key, focus trap, and scroll lock. File inputs (`IntegrationsView.tsx:462`, `SubmissionsView.tsx:533`) lack `htmlFor`/`aria-label`. Language toggles lack `aria-pressed`. `SubmissionsView` verdict filter omits `PARTIAL`/`UNKNOWN`; `source_code` wraps lines with `break-all`.
- **Affected files:** `frontend/src/components/SubmissionsView.tsx:361-374,533,683-704,780`, `KnowledgeMapView.tsx:370`, `OverviewDashboard.tsx:542-601`, `IntegrationsView.tsx:462`, `OnboardingWizard.tsx:133`, `SettingsView.tsx:117`
- **Impact:** Keyboard and screen-reader users cannot operate key workflows cleanly.
- **Recommended solution:** Convert clickable rows/cards to `<button>` or add proper ARIA/keyboard handlers; add Escape + focus trap to modal; label file inputs; use horizontal scroll (`whitespace-pre overflow-x-auto`) for code.
- **How to verify:** Navigate Submissions, Knowledge Map, and day-detail modal using Tab/Enter/Escape only.

#### M-18 — `npm audit` Vulnerabilities in Dev Dependencies (`vitest` / `tinypool`)
- **Problem:** Both `frontend/` and `extension/` report **3 vulnerabilities (1 moderate, 2 critical)**: `@vitest/mocker <= 4.1.11` (path traversal / code injection), `vitest 0.0.95–4.1.10`, and `tinypool <= 2.1.1` (prototype pollution to RCE). All are **devDependencies** (not shipped in production bundles), but affect local dev/CI execution.
- **Affected files:** `frontend/package.json:29`, `extension/package.json:15` (and lockfiles)
- **Impact:** CI/developer-machine risk when running tests on untrusted code. Zero runtime exposure in built static bundles.
- **Recommended solution:** Plan upgrade to patched `vitest` (`>= 5.1.2` per `npm audit` notice — breaking change, test thoroughly).
- **How to verify:** Run `npm audit` in `frontend/` and `extension/` after upgrade and confirm 0 critical/moderate findings; re-run Vitest suites.

---

### Optional Improvements

- **O-01 — Hardcoded `health_check` metadata:** `backend/core/views.py:36-37` always returns `"phase": 16` and `"ai_mode": "deterministic_core"` regardless of active Ollama/ML status. Compute dynamically from settings/availability.
- **O-02 — Unused `allow_external_llm_consent` flag:** `backend/accounts/models.py:105` stores/exposes this field but nothing reads it. Either hide from Settings UI until external LLM support exists or clarify `"reserved for future opt-in features"`.
- **O-03 — Tiny positive-only analysis benchmark:** `backend/analysis/benchmark.py:31-88` has only 8 positive cases (`7/8`, `recall=0.875`, misses `cpp_off_by_one` on raw C array). Expand to 30+ cases including clean/negative snippets to track precision, recall, and F1.
- **O-04 — `apiSig` URL-encoding:** `backend/platforms/adapters/codeforces.py:93` joins raw query params before hashing. Encode consistently per CF spec if non-ASCII handles ever appear.
- **O-05 — Stale onboarding copy:** `frontend/src/components/OnboardingWizard.tsx:22-23` labels Python/Java `"Planned Phase 14"` even though Phase 14 is implemented.
- **O-06 — Minor frontend polish:** `AnimatedNumber.tsx:9,23` flashes `value → 0 → value` on mount; `App.tsx:30` `motionPaused` only pauses canvas components (not CSS/Recharts); `SettingsView.tsx:22-33` doesn't re-sync if `profile` prop updates externally; `SubmissionsView.tsx:139-143` missing `openDetail` dep; `RevisionQueueSection.tsx:55` uses `Math.round` instead of calendar-day delta; `prevention/service.py:198-199` returns total `alert_count` while slicing `alerts[:8]`.
- **O-07 — Extension build/toast polish:** Set `base: "./"` in `extension/vite.config.ts`; clear prior toast timer in `contentScript.ts:70-72`; show toast when code is empty in `snapshotManager.ts:22-24`; support `Output Limit Exceeded`/`Partial` in `leetcodeAdapter.ts`.
- **O-08 — VS Code companion packaging:** Add `publisher`, `repository`, `license`, `icon`, `vscode:prepublish`, and tests in `companion/vscode-foresight/package.json`.

---

## 6. Hardcoded Localhost URLs Inventory

| File & Line | Hardcoded Value | Risk |
| :--- | :--- | :--- |
| `frontend/vite.config.ts:11` | `http://127.0.0.1:8000` (dev proxy) | Low — dev-only (expected); prod needs `VITE_API_BASE_URL` |
| `backend/config/settings.py:45` | `["localhost", "127.0.0.1"]` | Low — overridden by `DJANGO_ALLOWED_HOSTS` env |
| `backend/config/settings.py:132` | `["http://localhost:5173", "http://127.0.0.1:5173"]` | Low — overridden by `CORS_ALLOWED_ORIGINS` env |
| `backend/mentor/providers.py:18` | `http://127.0.0.1:11434` | Low — local Ollama default (must gate on `OLLAMA_ENABLED`) |
| `extension/src/background/authManager.ts:8` | `DEFAULT_API_BASE = "http://127.0.0.1:8000"` | **Medium** — update/configure for prod HTTPS backend |
| `extension/src/popup/popup.html:318` | `value="http://127.0.0.1:8000"` | **Medium** — default input should point to prod or last saved |
| `extension/src/popup/popup.html:370` | `href="http://localhost:5173"` | **High** — `Open app ↗` link is permanently hardcoded to localhost |
| `extension/public/manifest.json:8-11,31-32` | `127.0.0.1:8000`, `localhost:8000`, `127.0.0.1:4173`, `localhost:4173` | **High** — mock judge (`:4173`) & missing prod HTTPS API permissions |
| `companion/vscode-foresight/package.json:39` | `"http://127.0.0.1:8000"` | Medium — user-configurable setting default |
| `companion/vscode-foresight/src/extension.ts:24` | `"http://127.0.0.1:8000"` | Medium — fallback default |

---

## 7. Vercel Compatibility, Paid APIs & Lowest-Cost Deployment Architecture

### Why Vercel Should Host ONLY the Frontend (NOT the Django Backend)
| Component | Vercel Compatible? | Reason |
| :--- | :---: | :--- |
| `frontend/` (React 19 + Vite static SPA) | **Yes — Ideal** | Pure static assets (`dist/`), global CDN, free hobby tier |
| `backend/` (Django + DRF) | **No (poor fit)** | Hardcoded SQLite (ephemeral/read-only on serverless), local `.joblib` ML artifacts, synchronous CF syncs (`2.1s`/req) hitting serverless timeouts, `tree-sitter-cpp` + `scikit-learn` + `scipy` exceeding/bloating cold starts & bundle size (250 MB limit), `LocMemCache` breaks throttling, no `cppcheck`/`clang++`, no local Ollama |
| `extension/` | N/A | Distributed via Chrome Web Store / unpacked ZIP; must add prod API host permission |

### Paid API Dependencies & Operating Cost Audit
- **Paid LLM / SaaS APIs used:** **NONE (\$0/month).** Verified across `backend/`, `frontend/`, `extension/`, `companion/`, and `mock-judge/` — no OpenAI, Anthropic, Gemini, Groq, Cohere, or HuggingFace SDKs/keys exist.
- **External network calls:**
  1. `https://codeforces.com/api` (free official public API; optional user-provided key).
  2. `http://127.0.0.1:11434` (local Ollama only; free when run locally).

### Recommended Lowest-Cost Architecture (\$0/mo → ~\$5–\$7/mo)

```mermaid
flowchart LR
    User["User Browser / PWA"] --> Vercel["Vercel (Free Tier)\nReact 19 + Vite SPA"]
    Ext["Chrome Extension\n(Foresight Sync MV3)"] --> API["Render Free / Fly.io / Oracle Free VPS\nDjango + Gunicorn + WhiteNoise"]
    Vercel --> API
    API --> DB["Neon or Supabase Postgres\n(Free Tier, SSL)"]
    API --> CF["Codeforces Public API\n(Free)"]
```

| Tier | Frontend | Backend | Database | ML / Artifacts | Monthly Cost |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Free Validation Tier** | **Vercel Hobby** (free) | **Render Free Web Service** (sleeps after 15m idle; 512 MB RAM — disable/skip heavy `scikit-learn` fit or keep `OLLAMA_ENABLED=False`) or **Oracle Cloud Always Free ARM VPS** (no sleep, full control, `cppcheck` possible) | **Neon Free** (0.5 GB Postgres) or **Supabase Free** (500 MB Postgres) | Keep disabled on 512 MB free tier, or store serialized model in Postgres / R2 free tier (10 GB) | **\$0 / month** |
| **Always-On Production Tier** | **Vercel Hobby** (free) | **Railway / Render Starter / Fly.io** (`gunicorn`, 1 GB RAM, no cold sleep) | **Neon Free / Supabase Free** | Cloudflare R2 free tier or Postgres BYTEA (no local disk) | **~\$5–\$7 / month** |

> **Version note:** Verify host Python/wheel support for `Django==6.1.4`, `tree-sitter==0.27.0`, and `scikit-learn==1.10.0` (Python `3.14` is very new; pin Python runtime explicitly in deployment config e.g. `runtime.txt` / Dockerfile and test Linux wheels before launch).

### Pre-Launch Priority Checklist
1. **Must fix before deploying:** C-01 (refresh lock), C-02 (Postgres/`DATABASE_URL`), C-03 (security headers + `DEBUG=False` + `whitenoise` + `CSRF_TRUSTED_ORIGINS`), C-05 (`requirements.txt` + `gunicorn`), H-01 (CF error leak), H-02 (decryption error handling), H-03 (admin-only CF problemset sync), H-04 (CSV/JSON caps), H-05 (contest lockout analysis skip), H-07 (`OLLAMA_ENABLED` gate), H-12 (extension prod host permissions & remove `:4173`).
2. **Fix next for reliability & UX:** H-06 (preserve user overrides + fix agent tuple bug), H-08 (ML consent/path/storage), H-09 (re-trigger mastered revisions), H-11 (extension logout/deadlock/queue/`doc.body`/SPA/observer fixes), H-13/H-14/H-15 (chart/hero/filter counts), H-16 (URL routing), H-17 (tablet header + ML UI), H-18 (PWA manifest/SW/icons + `AbortController`), H-19 (code splitting).
3. **Verify live before public release:** Re-run browser inspection on desktop (`1440×900`) and mobile (`390×844`) with Chrome remote debugging enabled, test fresh Postgres migration, test extension live on `leetcode.com` against the deployed HTTPS backend, and test Lighthouse PWA installability.

---

## 8. Remediation Progress Tracker (Non-Destructive)

Original findings above are preserved verbatim. See [PHASE_1_REPORT.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/PHASE_1_REPORT.md) for full details and test evidence.

| Finding ID | Phase | Status | Notes |
| :--- | :---: | :---: | :--- |
| **C-01** | Phase 1 | **Resolved & Verified** | Single-flight refresh mutex + `authEpoch` + transient-error guard in web & extension |
| **C-04** | Phase 1 | **Resolved & Verified** | In-memory access token + `HttpOnly` refresh cookie + CSRF origin/header defense + logout ownership check |
| **H-01** | Phase 1 | **Resolved & Verified** | CF network errors sanitized; no `apiKey`/`apiSig`/URL leaked |
| **H-02** | Phase 1 | **Resolved & Verified** | Decryption moved inside `try/except`; `sync_status` resets cleanly to `error` |
| **H-03** | Phase 1 | **Resolved & Verified** | `CodeforcesProblemsetSyncView` restricted to `IsAdminUser` + strict `limit` validation |
| **H-04** | Phase 1 | **Resolved & Verified** | CSV 1 MB/500-row cap, JSON 5 MB/500-row cap, row schema & non-negative metrics validation |
| **H-05** | Phase 1 | **Resolved & Verified** | `SyncCaptureView` skips analysis completely during `is_contest_submission=True` |
| **H-06** | Phase 1 | **Resolved & Verified** | `rebuild_user_memory()` preserves overrides & PKs; Agent parses `(analysis, mistakes)` tuple |
| **H-07** | Phase 1 | **Resolved & Verified** | `OLLAMA_ENABLED` gate skips HTTP probes when `False` |
| **C-02** | Phase 2 | **Resolved (Local Verified; Live Neon Pending)** | `DATABASE_URL` + Neon `-pooler` detection + SSL + blocks silent SQLite fallback in prod |
| **C-03** | Phase 2 | **Resolved & Verified** | `DEBUG=False` default, proxy-safe HTTPS, cookies, staged HSTS, WhiteNoise, redacted logging; `check --deploy` down to staged `W005`/`W021` only |
| **C-05** | Phase 2 | **Resolved & Verified** | Rebuilt `requirements.txt` (runtime + prod + ML) & `requirements-dev.txt`; Python `3.14` pinned |
| **H-08** | Phase 1 + 2 | **Resolved & Verified** | Consent check, revocation purge, **PostgreSQL `BinaryField` + HMAC-SHA256** persistence (no local disk!) |
| **H-11** | Phase 1 + 3 | **Resolved & Verified** | Cross-account `ownerKey`, queue lock, 60s lease, no `doc.body`/`console-result` fallback, `AbortSignal` cleanup, SPA lifecycle manager |
| **H-12** | Phase 2 + 3 | **Resolved & Verified** | Split dev/prod manifests, SPA `leetcode.com/*`, `0` mock/localhost refs in prod build, `foresight-sync-v0.2.0-prod.zip` packaged |
| **M-14** | Phase 3 | **Resolved & Verified** | Focused Monaco editor, jittered backoff + `MAX_RETRIES=8` + dead-letter queue + `Retry-After`, `onStartup` alarms, sender validation, popup failed/last-synced UX |
| **M-18** | Phase 1 | **Reviewed — Deferred** | `npm audit --omit=dev` = **0 vulnerabilities**; `vitest` 3→5 breaking upgrade deferred |
| **H-09** | Phase 4 | **Resolved & Verified** | `sync_user_revision_queue()` reopens `MASTERED` items after post-mastery failure/recurrence/decay; failed reviews call `recompute_fingerprint_lifecycle()` |
| **H-10** | Phase 4 | **Resolved & Verified** | Per-function C++ AST scoping, Python AST aliasing/memo/range fixes, Java comment/string stripping & typing; `holdout` F1 `0.8696 → 0.9945`, FPR `23.33% → 1.67%` (sole FP: `cpp_ok_036`) |
| **M-05** | Phase 4 | **Resolved & Verified** | Fixed `fingerprinting.py` missing `import re`, mean `avg_conf`, concept-overlap clean streaks; Python/Java enabled in `evolution.py` + `diff_truncated` |
| **M-06** | Phase 4 | **Resolved & Verified** | Unified difficulty bands (`easy=1000`, `medium=1500`, `hard=2000`) |
| **M-07** | Phase 4 | **Resolved & Verified** | Per-problem `(rule_code, start_line)` dedup + `0.5×` AC decay; `recurring_fp_count > 0` surfaces as weakness |
| **M-08** | Phase 4 | **Resolved & Verified (Partial)** | Wired `DUE` `RevisionItem` into `score_breakdown["revision_priority"]=1.0`, full filtered `count`, prefetched sort removes N+1; full catalog pre-filter deferred |
| **M-09** | Phase 1–4 | **Reviewed & Preserved** | ML classifiers benchmarked vs deterministic AST rules (RF `0.8193` macro-F1 vs rules `0.9945` F1); ML remains optional, consent-gated & HMAC-verified |
| **O-03** | Phase 4 | **Resolved & Verified** | Expanded to reproducible 300-case synthetic benchmark (`BENCHMARK_DATASET.json`, `150 dev / 150 holdout`); legacy 8-case runner kept (`7/8`, `cpp_off_by_one` fixed) |
| **H-14** | Phase 5 | **Resolved & Verified** | Fixed hero copy denominator mismatch (honest all-time `occurrence_count` & `distinct_problem_count`) |
| **H-15** | Phase 5 | **Resolved & Verified** | Fixed filtered summary count overwrite in `RevisionQueueSection` & `RecommendationsSection` using status deltas |
| **H-16** | Phase 5 | **Resolved & Verified** | Added History/URL routing with `popstate` Back/Forward & refresh support in `App.tsx` |
| **H-17** | Phase 5 | **Partial (Tablet Fixed)** | Header breakpoints aligned on `lg:`; optional ML Classifier UI panel remains open |
| **H-18** | Phase 5 | **Partial (PWA Complete)** | Full manifest, approved icons, maskables, Apple icon, SW (no `/api/*` caching), offline fallback, install prompt, offline banner; `AbortController`/debounce remains open |
| **H-19** | Phase 5 | **Resolved & Verified** | Route-level `React.lazy` + `Suspense` splitting (`index` chunk `917.60 kB → 784.60 kB`, 6 lazy view chunks) |
| **H-13, H-20, M-01–M-04, M-10–M-13, M-15–M-17, O-01–O-02, O-04–O-08** | Backlog | **Open** | Scheduled for subsequent controlled passes |
