# Foresight — Environment Variables Reference

> **Security Rule:** NEVER commit `.env` files or real credentials. NEVER put secrets, database URLs, or encryption keys in frontend `VITE_*` variables (they are embedded in public browser bundles).

---

## 1. Backend Environment Variables (Render / Docker / Local `.env`)

| Variable | Required? | Dev Default | Production Value | Where to Obtain | Secret? | Purpose |
| :--- | :---: | :--- | :--- | :--- | :---: | :--- |
| `DJANGO_ENV` | Yes (prod) | `development` | `production` | Set manually | No | Enables strict prod checks (refuses SQLite fallback, requires `SECRET_KEY`, manifest staticfiles) |
| `DJANGO_DEBUG` | Yes (dev) | `True` (in `.env`) / `False` (code default) | `False` | Set manually | No | Must be `False` in production |
| `DJANGO_SECRET_KEY` | **Yes (prod)** | Dev fallback only | 64+ char random string | Render `generateValue: true` or `secrets.token_urlsafe(48)` | **Yes** | Signs JWTs, CSRF, sessions, and derives fallback ML HMAC key |
| `DJANGO_ALLOWED_HOSTS` | **Yes (prod)** | `localhost,127.0.0.1` | `your-api.onrender.com` | Render service domain | No | Host header allowlist (comma-separated) |
| `DJANGO_LOG_LEVEL` | Optional | `INFO` | `INFO` or `WARNING` | Set manually | No | Root console logger level |
| `DATABASE_URL` | **Yes (prod)** | Unset (uses SQLite) | `postgresql://...-pooler.../db?sslmode=require` | Neon Dashboard → Pooled Connection | **Yes** | Primary runtime DB; `-pooler` auto-sets `DISABLE_SERVER_SIDE_CURSORS=True` and `CONN_MAX_AGE=0` |
| `DIRECT_DATABASE_URL` | Recommended | Unset | `postgresql://.../db?sslmode=require` | Neon Dashboard → Direct Connection | **Yes** | Used by `backend/build.sh` for safe migrations outside PgBouncer transaction mode |
| `REQUIRE_POSTGRES` | Optional | `False` (`True` when `DJANGO_ENV=production`) | `True` | Set manually | No | Blocks silent SQLite fallback |
| `DB_SSL_REQUIRE` | Optional | Auto (`True` for non-localhost PG) | `True` | Set manually | No | Forces TLS to PostgreSQL |
| `DB_CONN_MAX_AGE` | Optional | `0` (`-pooler`) / `60` (direct) | `0` (pooled) | Set manually | No | Persistent connection lifetime in seconds |
| `CORS_ALLOWED_ORIGINS` | **Yes (prod)** | `http://localhost:5173,http://127.0.0.1:5173` | `https://your-app.vercel.app` | Vercel deployment URL | No | Strict CORS origin allowlist (comma-separated) |
| `CSRF_TRUSTED_ORIGINS` | Recommended | Defaults to `CORS_ALLOWED_ORIGINS` | `https://your-app.vercel.app` | Vercel deployment URL | No | Trusted origins for CSRF / cookie refresh origin check |
| `AUTH_REFRESH_COOKIE_NAME` | Optional | `foresight_refresh` | `foresight_refresh` | Set manually | No | `HttpOnly` refresh cookie name |
| `AUTH_REFRESH_COOKIE_SAMESITE` | Optional | `Lax` | `Lax` (w/ Vercel proxy) / `None` (direct cross-site) | Set manually | No | Controls cross-site cookie delivery |
| `AUTH_REFRESH_COOKIE_SECURE` | Optional | `False` (dev) / `True` (prod) | `True` | Auto from `not DEBUG` | No | Marks refresh cookie HTTPS-only |
| `AUTH_REFRESH_COOKIE_PATH` | Optional | `/api/auth/` | `/api/auth/` | Set manually | No | Scopes cookie strictly to auth routes |
| `SECURE_SSL_REDIRECT` | Optional | `False` (dev) / `True` (prod) | `True` | Auto from `not DEBUG` | No | Redirects HTTP → HTTPS (`/api/health/` exempt) |
| `SESSION_COOKIE_SECURE` | Optional | `False` (dev) / `True` (prod) | `True` | Auto from `not DEBUG` | No | Marks Django session cookie HTTPS-only |
| `CSRF_COOKIE_SECURE` | Optional | `False` (dev) / `True` (prod) | `True` | Auto from `not DEBUG` | No | Marks CSRF cookie HTTPS-only |
| `SECURE_HSTS_SECONDS` | Optional | `0` (dev) / `3600` (prod) | Start `3600`, raise after verification | Set manually | No | Staged HSTS header |
| `SECURE_HSTS_INCLUDE_SUBDOMAINS` | Optional | `False` | `False` initially | Set manually | No | Enable only when all subdomains use HTTPS |
| `SECURE_HSTS_PRELOAD` | Optional | `False` | `False` initially | Set manually | No | Enable only when ready for permanent preload list |
| `DATA_UPLOAD_MAX_MEMORY_SIZE` | Optional | `6291456` (6 MB) | `6291456` | Set manually | No | Max in-memory request body |
| `FILE_UPLOAD_MAX_MEMORY_SIZE` | Optional | `2097152` (2 MB) | `2097152` | Set manually | No | Max in-memory uploaded file |
| `USE_DB_CACHE` | Optional | `False` | `False` (1 worker) / `True` (multi-worker) | Set manually | No | Uses Django DB cache for shared throttling |
| `FIELD_ENCRYPTION_KEY` | **Yes (prod)** if using CF keys | Dev fallback only | Fernet key | `Fernet.generate_key().decode()` | **Yes** | Encrypts Codeforces API credentials & signs ML DB blobs (HMAC-SHA256) |
| `CF_MAX_SYNC_COUNT` | Optional | `100` | `100` | Set manually | No | Bounds Codeforces `user.status` count per sync |
| `CF_SYNC_LOCK_STALE_SECONDS` | Optional | `120` | `120` | Set manually | No | Auto-recovery TTL for crashed sync locks |
| `CF_SYNC_TIMEOUT_SECONDS` | Optional | `10` | `10` | Set manually | No | Per-request Codeforces HTTP timeout |
| `CF_SYNC_BUDGET_SECONDS` | Optional | `45` | `45` | Set manually | No | Total wall-clock budget per sync call |
| `OLLAMA_ENABLED` | Optional | `False` | `False` | Set manually | No | Gates local Ollama HTTP probes (`False` disables probes completely) |
| `OLLAMA_BASE_URL` | Optional | `http://127.0.0.1:11434` | Unused when disabled | Local Ollama server | No | Local-only LLM endpoint |
| `OLLAMA_MODEL` | Optional | `qwen2.5-coder:1.5b` | Unused when disabled | Local Ollama model tag | No | Local model name |
| `WEB_CONCURRENCY` | Optional | `1` | `1` (Render Free 512 MB) | Render env / `gunicorn.conf.py` | No | Gunicorn worker process count |
| `GUNICORN_THREADS` | Optional | `4` | `4` | Render env / `gunicorn.conf.py` | No | Threads per Gunicorn worker |
| `GUNICORN_TIMEOUT` | Optional | `60` | `60` | Render env / `gunicorn.conf.py` | No | Worker request timeout (seconds) |

---

## 2. Frontend Environment Variables (Vercel / `frontend/.env.example`)

| Variable | Required? | Dev Value | Production Value | Secret? | Purpose |
| :--- | :---: | :--- | :--- | :---: | :--- |
| `VITE_API_BASE_URL` | Optional | `` (empty — uses Vite dev proxy) | `` (empty — uses `vercel.json` `/api/*` rewrite proxy) | No | Absolute API URL only if bypassing the rewrite proxy (not recommended) |

---

## 3. Chrome Extension Build-Time Variables (`extension/.env.example`)

| Variable | Required? | Dev Value | Production Value | Secret? | Purpose |
| :--- | :---: | :--- | :--- | :---: | :--- |
| `VITE_API_BASE_URL` | Optional | `http://127.0.0.1:8000` | `https://your-api.onrender.com` | No | Default HTTPS backend URL pre-filled in popup |
| `VITE_APP_URL` | Optional | `http://localhost:5173` | `https://your-app.vercel.app` | No | Target URL for the popup's `Open app ↗` link |
