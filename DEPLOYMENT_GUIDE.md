# Foresight — Step-by-Step Deployment Guide (Free-Tier Validation)

Target stack (**\$0/month** during initial validation):
**Vercel** (`frontend/`) → external `/api/*` rewrite proxy → **Render Free** (`backend/`) → **Neon PostgreSQL** (DB + ML model blobs) + **Foresight Sync** Chrome MV3 Extension.

> **Why proxy `/api/*` through Vercel?** Browser requests hit `https://your-app.vercel.app/api/*`, keeping the `HttpOnly` refresh cookie **first-party (`SameSite=Lax`)**. This avoids Safari ITP, Firefox ETP, and Chrome third-party cookie restrictions between `*.vercel.app` and `*.onrender.com`.

---

## Step 1 — Create a Free Neon PostgreSQL Database

1. Sign up at [neon.tech](https://neon.tech) and create a new project (e.g., `foresight-prod`, pick the region closest to your Render region).
2. Copy **two** connection strings from the Neon Dashboard → **Connection Details**:
   - **Pooled connection** (hostname includes `-pooler`) → save as `DATABASE_URL`
   - **Direct connection** (no `-pooler` suffix) → save as `DIRECT_DATABASE_URL`
3. Verify both URLs end with `?sslmode=require`.

> **Tip:** Neon's free tier includes **100 CU-hours/month**, **1 GB storage**, and scales to zero after 5 minutes of inactivity (~300–500ms wake).

---

## Step 2 — Configure & Deploy the Backend on Render

1. Push branch `fix/production-phase-2` (or merge to `main`) on GitHub.
2. In [render.com](https://render.com) → **New → Web Service** (or **Blueprint** using `render.yaml`).
3. Configure service settings (if manual setup):
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3` (auto-reads `backend/.python-version` = `3.14`)
   - **Plan:** `Free` (`512 MB RAM`, `< 1 vCPU`)
   - **Build Command:** `./build.sh`
   - **Start Command:** `gunicorn config.wsgi:application -c gunicorn.conf.py`
   - **Health Check Path:** `/api/health/`
4. Generate required secrets locally (never commit them!):
   ```powershell
   # DJANGO_SECRET_KEY (64+ chars)
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   # FIELD_ENCRYPTION_KEY (valid Fernet key)
   python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
   ```
5. Set all environment variables from [ENVIRONMENT_VARIABLES.md](file:///c:/Users/HP/OneDrive/Desktop/Foresight/ENVIRONMENT_VARIABLES.md) in Render → **Environment**. (Initially put a placeholder `https://your-app.vercel.app` for `CORS_ALLOWED_ORIGINS` / `CSRF_TRUSTED_ORIGINS` and update it right after Step 3!)
6. Trigger deploy and verify `https://<your-render-service>.onrender.com/api/health/` returns:
   ```json
   {"status":"ok","service":"foresight-api","database":"ok", ...}
   ```

> **Optional Docker Note:** Render's native Python runtime does **not** include `cppcheck` or `clang++`. Foresight runs its Tree-sitter C++ AST, Python AST, and Java rule engines with zero degradation. If you ever want CLI `cppcheck`/`clang++`, switch the Render service runtime to **Docker** using `backend/Dockerfile`.

---

## Step 3 — Deploy the Frontend on Vercel

1. Edit [frontend/vercel.json](file:///c:/Users/HP/OneDrive/Desktop/Foresight/frontend/vercel.json) and replace:
   ```json
   "destination": "https://REPLACE-WITH-YOUR-RENDER-BACKEND.onrender.com/api/:path*"
   ```
   with your **actual** Render HTTPS URL. Commit & push.
2. In [vercel.com](https://vercel.com) → **Add New Project** → select your repo:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Environment Variables:** leave `VITE_API_BASE_URL` **empty** (so requests use relative `/api/*` through the Vercel rewrite proxy).
3. Deploy! Copy your assigned Vercel URL (`https://your-app.vercel.app`).
4. Go back to **Render → Environment** and set:
   - `CORS_ALLOWED_ORIGINS=https://your-app.vercel.app`
   - `CSRF_TRUSTED_ORIGINS=https://your-app.vercel.app`
   Save (Render auto-restarts).

---

## Step 4 — Applying Migrations & Creating an Admin User

`backend/build.sh` automatically runs `python manage.py migrate --noinput` using `DIRECT_DATABASE_URL` when set (avoiding PgBouncer transaction-mode issues).

To verify manually or create a staff admin account (via Render **Shell** or locally pointing `DATABASE_URL` at Neon's **direct** URL):
```bash
python manage.py showmigrations
python manage.py migrate --check
python manage.py createsuperuser
```

---

## Step 5 — Configuring the Production Chrome Extension

1. Copy `extension/.env.example` → `extension/.env.production` and fill in:
   ```env
   VITE_API_BASE_URL=https://<your-render-service>.onrender.com
   VITE_APP_URL=https://<your-app>.vercel.app
   ```
2. Build the production bundle:
   ```powershell
   cd extension
   npm run build:prod
   ```
   Verify `extension/dist/manifest.json` contains **zero** `localhost` or `:4173` references.
3. Load `extension/dist/` in Chrome (`chrome://extensions` → **Developer mode** → **Load unpacked**).
4. Open the popup, confirm your HTTPS Render URL, sign in — Chrome will prompt once to grant `optional_host_permissions` for your Render domain.

---

## Step 6 — Staging Verification Checklist (Requires Live URLs)

Test every flow against your real Vercel + Render + Neon URLs:
1. `GET https://<app>.vercel.app/api/health/` returns `200 OK` with `Cache-Control: no-store`.
2. Register a synthetic staging account → confirm `foresight_refresh` cookie is `HttpOnly`, `Secure`, `SameSite=Lax`, path `/api/auth/`, and **absent** from `localStorage`.
3. Refresh the browser page (`F5`) → confirm session restores silently via cookie.
4. Open 2 browser tabs and verify concurrent requests do not log out.
5. Wait past access-token expiry (or clear memory by refreshing) → confirm single-flight renewal works.
6. Upload a CSV file (`import-csv`) and a source file (`manual`) through the Vercel proxy.
7. Trigger Logout → confirm cookie is cleared and old refresh token returns `401`.
8. Test Chrome Extension login over HTTPS + a test LeetCode practice submission (non-contest).
9. Test ML model training & persistence across a Render service restart (confirm prediction still works without local disk).

---

## Step 7 — Migrating Existing Local SQLite Data to Neon (Optional, Manual)

> **DO NOT run this until staging validation succeeds.** Always keep your existing local `db.sqlite3` and backup untouched.

1. **Back up local SQLite** (never overwrite prior backups):
   ```powershell
   copy backend\db.sqlite3 "$env:USERPROFILE\Foresight-backups\db.sqlite3.pre-neon-$(Get-Date -Format yyyyMMdd-HHmmss).bak"
   ```
2. **Export JSON fixture from local SQLite** (excluding ephemeral session/contenttypes/permissions):
   ```powershell
   $env:DJANGO_DEBUG="True"
   .\.venv\Scripts\python.exe backend\manage.py dumpdata `
     --natural-foreign --natural-primary `
     --exclude auth.permission --exclude contenttypes --exclude sessions.session `
     --exclude token_blacklist `
     --indent 2 --output "$env:USERPROFILE\Foresight-backups\foresight-export.json"
   ```
3. **Prepare empty Neon schema** (using Neon **direct** URL):
   ```powershell
   $env:DATABASE_URL="postgresql://...DIRECT_URL...?sslmode=require"
   $env:DJANGO_ENV="production"
   $env:DJANGO_DEBUG="False"
   $env:DJANGO_SECRET_KEY="<your-prod-secret>"
   .\.venv\Scripts\python.exe backend\manage.py migrate
   ```
4. **Load into Neon & verify row counts:**
   ```powershell
   .\.venv\Scripts\python.exe backend\manage.py loaddata "$env:USERPROFILE\Foresight-backups\foresight-export.json"
   ```
   Compare row counts (`accounts_user`, `submissions_submission`, `analysis_mistake_fingerprint`, `recommendations_item`, `revision_item`) between SQLite and Neon.
5. **Re-encrypt platform credentials if `FIELD_ENCRYPTION_KEY` changed:** If local `db.sqlite3` encrypted Codeforces API keys using the dev fallback key, users should re-enter their optional API key once in **Integrations**.
6. **Delete the temporary JSON export** once verified (it contains user records!).

---

## Step 8 — Safe Rollback Procedure

- **Vercel:** Project → **Deployments** → click previous healthy deployment → **Instant Rollback**.
- **Render:** Service → **Events / Deploys** → click previous healthy build → **Rollback to this deploy**.
- **Database (Neon):** Create a **Neon Branch** before every major migration! To roll back schema/data, reset the main branch to the pre-migration branch/timestamp (Neon supports point-in-time branching on Free tier).
- **Local fallback:** Your local `backend/db.sqlite3` and `C:\Users\HP\Foresight-backups\*.bak` are never deleted or touched by cloud deployments.
