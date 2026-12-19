# Foresight — Local Development Setup

This guide walks you through running the full Foresight stack locally: **Django REST API**, **React + Vite PWA**, and **Chrome MV3 Extension** (`Foresight Sync`).

> **Zero paid APIs required.** Local development uses SQLite by default and requires no external API keys, no Docker, and no Ollama installation.

---

## Prerequisites

- **Python** `3.14` (pinned in `.python-version`; Python 3.12+ recommended if running outside the pinned Render runtime)
- **Node.js** `20+` and **npm** `10+`
- **Git**
- **Google Chrome / Edge / Brave** (optional, for testing the MV3 extension)
- **Optional:** [Ollama](https://ollama.com/) (`qwen2.5-coder:1.5b`) for local LLM mentor replies (falls back automatically to deterministic templates when absent)

---

## 1. Clone the Repository

```bash
git clone https://github.com/Rashij-17/Foresight.git
cd Foresight
```

---

## 2. Backend Setup (Django + DRF)

### Create & Activate Virtual Environment

**Windows (PowerShell):**
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

**macOS / Linux:**
```bash
python3 -m venv .venv
source .venv/bin/activate
```

### Install Dependencies

```bash
pip install -r backend/requirements.txt
```

For development/testing tools (`pytest`, `pytest-django`):
```bash
pip install -r backend/requirements-dev.txt
```

### Configure Environment Variables

Copy `.env.example` to `.env` in the repository root:

**Windows (PowerShell):**
```powershell
Copy-Item .env.example .env
```

**macOS / Linux:**
```bash
cp .env.example .env
```

Local defaults work out of the box with SQLite (`DJANGO_ENV=development`, `DJANGO_DEBUG=True`, `DATABASE_URL` left unset). Replace `DJANGO_SECRET_KEY` and `FIELD_ENCRYPTION_KEY` if testing Codeforces credential encryption or ML artifact HMAC locally.

Generate a Fernet key anytime with:
```bash
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

### Run Migrations & (Optional) Create Superuser

```bash
python backend/manage.py migrate
python backend/manage.py createsuperuser   # optional, for /admin/
```

### Start Backend Server

```bash
python backend/manage.py runserver 127.0.0.1:8000
```

Verify health: open `http://127.0.0.1:8000/api/health/` — expected:
```json
{"status":"ok","service":"foresight-api","database":"ok",...}
```

---

## 3. Frontend Setup (React 19 + TypeScript + Vite)

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Vite runs at **`http://localhost:5173`** and automatically proxies `/api/*` requests to `http://127.0.0.1:8000` (configured in `frontend/vite.config.ts`).

### Production Frontend Build

```bash
cd frontend
npm run build
```

Output is written to `frontend/dist/`.

---

## 4. Chrome Extension (`Foresight Sync` MV3)

In a third terminal:

```bash
cd extension
npm install
```

### Development Build (includes localhost & `mock-judge` support)
```bash
npm run build:dev
```

### Production Build (HTTPS only, pinned Render host, no `mock-judge`)
```bash
npm run build:prod
```

Load `extension/dist/` via **`chrome://extensions`** → **Developer mode** → **Load unpacked**.

*(To test submission capture safely without touching live judges, open `mock-judge/index.html` while running the dev build.)*

---

## 5. Running the Automated Test Suites

**Backend (`pytest` / Django):**
```bash
cd backend
pytest
python manage.py makemigrations --check --dry-run
```

**Frontend (`vitest`):**
```bash
cd frontend
npm test
```

**Extension (`vitest`):**
```bash
cd extension
npm test
```

---

## 6. Optional Local AI Mentor (Ollama)

Foresight's mentor works completely offline using grounded deterministic templates. To enable optional local LLM explanations:

1. Install Ollama and pull a small CPU-friendly coding model:
   ```bash
   ollama pull qwen2.5-coder:1.5b
   ```
2. Set in your local `.env`:
   ```env
   OLLAMA_ENABLED=True
   OLLAMA_BASE_URL=http://127.0.0.1:11434
   OLLAMA_MODEL=qwen2.5-coder:1.5b
   ```
3. Restart the Django server.

---

## 7. Production Deployment Documentation

For deploying Foresight to **Vercel** (frontend + `/api/*` rewrite proxy) + **Render** (Django + Gunicorn + WhiteNoise) + **Neon PostgreSQL**, see:

- [DEPLOYMENT_GUIDE.md](../DEPLOYMENT_GUIDE.md)
- [ENVIRONMENT_VARIABLES.md](../ENVIRONMENT_VARIABLES.md)
- [HOSTING_COST_ANALYSIS.md](../HOSTING_COST_ANALYSIS.md)
