# Foresight — Security, Privacy & Fair-Play Architecture

---

## 1. Untrusted Code Security Policy (Critical)

All imported or pasted source code is treated as **hostile, untrusted input**:

1. **Zero Server-Side Code Execution:** Foresight **never** compiles-and-runs, links, `eval()`s, or `exec()`s user-submitted code on the application server.
2. **In-Process AST Parsing:** Tree-sitter parses raw UTF-8 bytes into a syntax tree in memory with a hard payload limit (`<= 100 KB`), line count cap (`<= 5,000` lines), and timeout guard.
3. **Isolated Static Analyzer Subprocess Rules (Cppcheck / Clang SA):**
   - Invoked strictly with analysis-only flags (`--enable=warning,performance,portability` for `cppcheck`; `clang++ --analyze -fsyntax-only` for Clang SA—**never** linking or executing output).
   - Runs inside an ephemeral, isolated temporary directory containing only the single `.cpp` file (`nosuid`/`noexec` mindset; sanitized filename).
   - Rejects or strips dangerous preprocessor directives attempting local filesystem traversal (e.g., `#include "/etc/..."` or `#include "C:\..."`) before passing to CLI analyzers.
   - Enforces hard wall-clock timeout (`<= 5 seconds`), output byte cap, and non-shell `subprocess.run([...], shell=False)`.
4. **Future Execution Sandboxing (Not in MVP):** If test execution is ever added post-Phase 16, it must run inside ephemeral rootless containers/microVMs with `--network=none`, strict CPU/memory/PID cgroups, and read-only mounts.

---

## 2. Authentication, Authorization & Multi-Tenant Isolation

- **Custom User Model:** `accounts.User` configured in `settings.py` before initial migrations.
- **Password Security:** Django default `PBKDF2PasswordHasher` (or `Argon2PasswordHasher`).
- **API Auth:** JWT (`djangorestframework-simplejwt`) with short-lived access tokens (`15–30 min`), refresh token rotation, and blacklisting on logout.
- **Owner-Scoped Queries:** Every DRF viewset filters strictly by `request.user` and applies object-level `IsOwner` checks to prevent IDOR across submissions, code, fingerprints, and mastery profiles.
- **Rate Limiting:** DRF `AnonRateThrottle` and `UserRateThrottle` on login, registration, platform sync, and analysis endpoints.

---

## 3. Secrets, Platform Credentials & Consent

- **Environment Variables:** All secrets (`DJANGO_SECRET_KEY`, `FIELD_ENCRYPTION_KEY`, DB credentials) live in `.env` (git-ignored) with `.env.example` committed.
- **Zero Platform Password/Cookie Harvesting:** Foresight never asks for or stores Codeforces, LeetCode, CodeChef, GfG, or HackerRank passwords or browser session cookies.
- **Optional Codeforces API Key/Secret:**
  - Completely optional; public metadata sync uses handles only.
  - If a user opts in for `includeSources=true`, keys are encrypted at rest with `cryptography.fernet` (`FIELD_ENCRYPTION_KEY`), masked in UI, never logged, and deletable at any time.
- **AI & ML Consent Flags:**
  - `allow_ml_training_consent` defaults to `False`.
  - `allow_external_llm_consent` defaults to `False` (local Ollama requires zero external transmission).

---

## 4. XSS & Injection Prevention

- Parameterized Django ORM queries everywhere (zero string-interpolated SQL).
- React escapes rendered code and problem metadata automatically; `dangerouslySetInnerHTML` is banned.
- Any Markdown output (e.g., AI mentor explanations) is sanitized (`rehype-sanitize`) and treated as untrusted text.

---

## 5. Competitive Programming Fair-Play Compliance

- **Live Contest Lockout:** Predictive pre-submit alerts and AI mentor hints automatically disable during active rated contests (checked via Codeforces `contest.list` timing window + explicit contest-mode guard) so Foresight remains an **ethical learning tool**, never a cheating aid.
