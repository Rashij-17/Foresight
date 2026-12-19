# Foresight — Security & Secret Exposure Audit

- **Repository:** `https://github.com/Rashij-17/Foresight`
- **Audited commit:** `8724ac7` (`main`, synced with `origin/main`)
- **Audit mode:** Strictly redacted, non-destructive (no real secrets printed, no local `.env` or `db.sqlite3` modified, no Git history rewritten, no credentials rotated)

---

## 1. Executive Summary

No real API keys, Django `SECRET_KEY` values, `FIELD_ENCRYPTION_KEY` values, JWT signing secrets, Neon/PostgreSQL credentials, GitHub/Vercel/Render tokens, OAuth secrets, AI provider keys, SMTP credentials, private keys, or session tokens were found in the tracked working tree, generated frontend/extension builds, production extension ZIP, or accessible Git commit history.

All automated scanner hits were manually verified as **false positives** (npm SHA-512 lockfile integrity hashes, synthetic unit-test fixtures verifying log redaction, JavaScript variable references, and documentation placeholders). One **LOW** privacy finding was identified: a personal email address appears in synthetic mock payloads inside `frontend/src/App.test.tsx`.

> [!NOTE]
> `gitleaks`, `trufflehog`, `detect-secrets`, and `gh` CLI were **not installed** in this environment. Scanning used a custom redacted Python regex + Shannon-entropy scanner combined with manual verification of every hit, `git ls-files`, `git rev-list`, `git check-ignore`, and direct ZIP/manifest inspection. Remote-only GitHub features (PRs, releases, GitHub Actions logs/artifacts, secret scanning toggle, push protection toggle) are explicitly marked **`NOT VERIFIED`**.

---

## 2. Audit Scope & Metrics

| Metric | Value |
| :--- | ---: |
| Tracked files scanned | 359 |
| Local `frontend/dist/` files scanned | 22 |
| Source maps (`.map`) in `dist/` | 0 |
| Markdown documentation files scanned | 41 |
| Total commits scanned (all refs) | 36 |
| Unique file paths across full Git history | 359 |
| Local branches inspected | 8 (`main`, `fix/intelligence-final`, `fix/production-phase-1`..`5`, `fix/production-phase-4-validation`) |
| Accessible remote branches inspected | 1 (`origin/main`) |
| Git tags | 0 |
| Tracked sensitive files (`.env*`, `*.sqlite3`, backups, keys, logs) | 0 |
| Historical sensitive files (including deleted files) | 0 |
| Untracked local items | `foresight-sync-v0.2.0-prod/` (extracted local extension copy) |
| Local ignored secrets confirmed excluded | `.env`, `.env.local`, `backend/.env`, `frontend/.env`, `extension/.env`, `backend/db.sqlite3` |

### Tools & Methods Used
- **Custom redacted scanner** (regex + Shannon entropy across working tree, `frontend/dist/`, and full `git log` history across all 36 commits; never prints full secret values).
- **Direct Python ZIP & manifest inspector** for `foresight-sync-v0.2.0-prod.zip` and `frontend/public/downloads/foresight-sync-v0.2.0-prod.zip` (identical SHA-256, `45,228` bytes).
- **Git CLI checks:** `git status`, `git branch -a`, `git tag`, `git remote -v`, `git rev-list --all --count`, `git ls-files`, `git check-ignore -v`.
- **Not installed locally (recommend running in CI or local dev):** `gitleaks`, `trufflehog`, `detect-secrets`, `gh`.

---

## 3. Findings Summary

| ID | Severity | Area | Status | Summary |
| :--- | :---: | :--- | :---: | :--- |
| SEC-01 | **PASS** | Secrets & API Keys | Clean | 0 confirmed real API keys, tokens, `DJANGO_SECRET_KEY`, `FIELD_ENCRYPTION_KEY`, JWT secrets, or private keys in working tree or history. |
| SEC-02 | **PASS** | Database Credentials | Clean | 0 real Neon / PostgreSQL connection strings or passwords in tracked files or history. |
| SEC-03 | **PASS** | Sensitive Files & Backups | Clean | 0 tracked or previously committed `.env`, `.env.local`, `.env.production`, `.env.development`, `db.sqlite3`, dumps, `.pem`, `.key`, `credentials.json`, logs, or source maps. |
| SEC-04 | **PASS** | Frontend Build & `VITE_*` | Clean | Only public `VITE_API_BASE_URL` and `VITE_APP_URL` referenced; 0 private credentials; 0 `.map` files in `dist/`. |
| SEC-05 | **PASS** | Chrome Extension & ZIP | Clean | Both root and `frontend/public/downloads/` copies of `foresight-sync-v0.2.0-prod.zip` match identically (`45,228` B), contain no secrets or keys, and use only expected public URLs. |
| SEC-06 | **PASS** | `.env.example` Templates | Clean | Root, `backend/`, `frontend/`, and `extension/` templates contain only safe placeholders or non-secret defaults (`DJANGO_ENV`, `OLLAMA_MODEL`, etc.). |
| SEC-07 | **PASS** | Deployment Configs | Clean | `render.yaml` uses `generateValue: true` / `sync: false` for secrets; `frontend/vercel.json` contains only public rewrite URLs and security/no-store headers. |
| SEC-08 | **LOW** | Test Mock PII | Open | Personal email `rashijohari17@gmail.com` appears in 13 mock lines of `frontend/src/App.test.tsx`. Not a secret/credential; privacy hygiene only. |
| SEC-09 | **LOW** | Extension Permissions | Open | `manifest.json` includes `"optional_host_permissions": ["https://*/*"]` (already documented in Phase 3; optional runtime origin narrowing). |
| SEC-10 | **LOW** | `.gitignore` Coverage | Fixed | Previous `.gitignore` missed `.env.*` (e.g., `.env.production`, `.env.development`, `.env.staging`), `*.pem`/`*.key`/`*.p12`/`*.pfx`, `credentials.json`, `service-account*.json`, `*.log`, `*.bak`/`*.dump`/`*.sql`, `*.sqlite`, `*-shm`/`*-wal`, `*.joblib`/`*.pkl`, and `foresight-sync-*-prod/`. Updated locally. |
| SEC-11 | **LOW** | Local Secret-Scan Prevention | Fixed | Added `.gitleaks.toml` and `.pre-commit-config.yaml` locally so Gitleaks can be enabled before commits/pushes. |
| SEC-12 | **MEDIUM** | Remote GitHub Verification | NOT VERIFIED | PRs, releases, GitHub Actions logs/artifacts, secret scanning, and push protection settings could not be queried (`gh` CLI not installed). |

---

## 4. Detailed Verification of All Scanner Hits (False Positives)

Every automated hit across both working tree and full 36-commit Git history was inspected manually:

| Source | Commit | Scanner Rule | Manual Verdict | Explanation |
| :--- | :---: | :--- | :---: | :--- |
| `frontend/package-lock.json` (L621, 893, 1146, 3443) | `667fff1` / WT | `FERNET_KEY_LITERAL` | **False Positive** | All 4 lines verified as `"integrity": "sha512-..."` npm package hashes. |
| `extension/package-lock.json` (L303, 575, 748) | `c728b0a` / WT | `FERNET_KEY_LITERAL` | **False Positive** | All 3 lines verified as `"integrity": "sha512-..."` npm package hashes. |
| `backend/core/tests/test_phase2_deployment.py` (L68, 91–92) | `65bd242` / WT | `BEARER_LITERAL` / `POSTGRES_URL_WITH_PASS` | **False Positive** | Synthetic unit-test fixtures verifying `SensitiveDataFilter` redacts `apiKey`, `apiSig`, `Authorization: Bearer eyJ...`, and a fake `Sup3rSecretPass` URL. |
| `frontend/src/components/IntegrationsView.tsx` (L113) | `7ec4bdc` / WT | `ASSIGNED_SECRET_KEY` | **False Positive** | JS conditional expression passing user-entered `apiSecret` state (`api_secret: platform === "codeforces" && includeSourcesConsent ? apiSecret : undefined`). |
| `DEPLOYMENT_GUIDE.md` (L136) | `65bd242` / WT | `ASSIGNED_SECRET_KEY` | **False Positive** | Placeholder example: `$env:DATABASE_URL="postgresql://...DIRECT_URL...?sslmode=require"`. |
| `ENVIRONMENT_VARIABLES.md` (L16–17) | WT | `pg_uri` (doc check) | **False Positive** | Placeholder docs: `postgresql://...-pooler.../db?sslmode=require` and `postgresql://.../db?sslmode=require`. |
| `.env.example` | `667fff1` (historical) | `POSTGRES_URL_WITH_PASS` | **False Positive** | Commented local dev placeholder (`# DATABASE_URL=postgres://foresight:foresight@localhost:5432/foresight`). |

### Personal Information (Non-Secret) Note
- **`frontend/src/App.test.tsx`** (13 lines: `73, 108, 167, 287, 360, 481, 627, 771, 962, 1091, 1183, 1292, 1347`) uses `rashijohari17@gmail.com` in unit-test mock data. Replace with `demo@example.com` if you prefer not to publish a personal email address when the repo is public.

### Frontend & Extension Bundle Audit
- **`VITE_*` variables scanned across client code:** only `VITE_API_BASE_URL` and `VITE_APP_URL` (both non-secret public URLs).
- **Local `frontend/dist/`:** 22 files, `0` `.map` source maps.
- **Production Extension ZIP (`foresight-sync-v0.2.0-prod.zip`):**
  - Identical SHA-256 at repo root and `frontend/public/downloads/` (`45,228` bytes).
  - Contains only `manifest.json`, `background.js`, `content.js`, `leetcodeBridge.js`, `assets/popup.js`, `src/popup/popup.html`, and 4 icon PNGs.
  - Zero private keys, API tokens, Fernet literals, or database URIs.
  - Only expected public HTTPS hosts (`foresight-8st1.onrender.com`, `foresight-nu-tawny.vercel.app`, `your-api.onrender.com`, `leetcode.com`, `codeforces.com`) plus `127.0.0.1`/`localhost` strings used solely for dev-URL validation/placeholders.
  - Note: `manifest.json` declares `"optional_host_permissions": ["https://*/*"]` (SEC-09, `LOW`).

### Binary / Image Assets
- Only approved brand assets (`BRAND_ICON_PREVIEW.png`, `og-image.png`, favicons, PWA/extension icons, `foresight-master-icon.jpg`) and the two identical extension ZIPs are tracked.
- Zero screenshots with credentials, zero GIFs/videos, zero `.log`, `.bak`, `.dump`, `.sql`, `.pem`, `.key`, `.sqlite`, or `.db` files tracked.

---

## 5. Preventive Improvements Applied Locally

These files were updated/created locally (uncommitted for your review):

1. **`.gitignore` hardened**
   - Changed `.env.local` / `.env.*.local` to `.env.*` with `!.env.example` and `!**/.env.example` so `.env.production`, `.env.development`, and `.env.staging` are always ignored while templates stay tracked.
   - Added `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `credentials.json`, `*-credentials.json`, `service-account*.json`, `*.secrets.json`.
   - Added `*.sqlite`, `*.sqlite3-shm`, `*.sqlite3-wal`, `*.db`, `*.bak`, `*.dump`, `*.sql`, `*.sql.gz`, `*.joblib`, `*.pkl`.
   - Added `*.log`, `logs/`, and `foresight-sync-*-prod/`.
2. **`.gitleaks.toml` added**
   - Extends Gitleaks default ruleset and allowlists only verified false positives (`package-lock.json`, `*.env.example`, `test_phase2_deployment.py` synthetic fixture, and doc placeholder URIs).
3. **`.pre-commit-config.yaml` added**
   - Configures local Gitleaks hook (`--config=.gitleaks.toml --redact`). Activate after installing `pre-commit` with `pre-commit install`.

---

## 6. Unverified Areas (`NOT VERIFIED`)

Because `gh`, `gitleaks`, `trufflehog`, and `detect-secrets` are not installed locally:
- **GitHub Pull Requests & comments** — `NOT VERIFIED`
- **GitHub Releases & release assets** — `NOT VERIFIED`
- **GitHub Actions workflow logs & artifacts** — `NOT VERIFIED`
- **GitHub Secret Scanning & Push Protection settings** — `NOT VERIFIED` (check manually in GitHub: **Settings → Security → Code security and analysis**)
- **Independent scan with official `gitleaks` binary** — `NOT VERIFIED` (run `gitleaks detect --config=.gitleaks.toml --redact` once installed, or add a Gitleaks GitHub Action)

---

## 7. Recommended Next Steps (Optional, Non-Urgent)

1. Review the local `.gitignore`, `.gitleaks.toml`, and `.pre-commit-config.yaml` changes, then commit and push when ready.
2. Enable **GitHub Secret Scanning** and **Push Protection** in repository **Settings → Security**.
3. Run `gitleaks detect --config=.gitleaks.toml --redact` locally or in GitHub Actions for an independent second-opinion scan.
4. *(Privacy hygiene)* Optionally replace `rashijohari17@gmail.com` in `frontend/src/App.test.tsx` with `demo@example.com`.
5. *(Extension hardening)* Optionally narrow `"optional_host_permissions": ["https://*/*"]` in `extension/manifest.prod.json` if custom self-hosted backends are not required.
6. Keep your existing local `.env`, `backend/db.sqlite3`, Render environment variables, and Neon database URLs strictly outside Git. **No Git history rewrite is needed.**

---

## 8. Direct Answers to Your 7 Questions

1. **Are any real API keys exposed on GitHub?**  
   **No.** Zero real API keys, tokens, `DJANGO_SECRET_KEY`, `FIELD_ENCRYPTION_KEY`, JWT secrets, AI keys, OAuth secrets, or private keys were found in any tracked file, build output, or commit in accessible history. *(Remote PRs, releases, and Actions logs are `NOT VERIFIED`.)*
2. **Are any database credentials exposed?**  
   **No.** All Neon/PostgreSQL URLs in tracked files and history are placeholders or synthetic test fixtures (`Sup3rSecretPass` / `ep-demo-pooler`). No `db.sqlite3`, dump, or backup file has ever been tracked.
3. **Were any secrets exposed in previous commits?**  
   **No.** Across all 36 commits and 359 unique historical paths (including deleted/modified files), zero real secrets and zero sensitive files were ever committed.
4. **Are frontend and extension builds free of secrets?**  
   **Yes.** `frontend/dist/` has `0` source maps and only public `VITE_API_BASE_URL` / `VITE_APP_URL` config. `foresight-sync-v0.2.0-prod.zip` (root and `frontend/public/downloads/`) contains no secrets, tokens, or private keys.
5. **Is my `.gitignore` sufficient?**  
   **It had minor gaps, now fixed locally.** It previously ignored `.env`, `.env.local`, `.env.*.local`, and `*.sqlite3`, which already protected your current secrets. It has now been hardened to also exclude `.env.*` (keeping `.env.example`), keys/certs, credential JSONs, logs, DB backups/WAL/SHM/SQLite, ML pickle/joblib files, and extracted extension folders.
6. **Which credentials, if any, must I rotate immediately?**  
   **None** based on this verified local + Git history audit. *(No rotation is required unless a manual check of GitHub PRs/Actions logs or Render/Neon/Vercel access logs reveals an external exposure.)*
7. **Is the repository safe to make public from a secret exposure perspective?**  
   **Yes, within the verified scope — with two quick checks first:** before or when making it public, (a) optionally swap out the personal email `rashijohari17@gmail.com` in `frontend/src/App.test.tsx` (privacy only, not a secret), and (b) verify GitHub's remote-only tabs (PRs, Releases, Actions logs) and enable **Secret Scanning + Push Protection** in GitHub Settings, since those remote surfaces could not be verified locally.
