# Foresight — Hosting Cost Analysis & Free-Tier Limits

**Target Goal:** **\$0 / month** recurring cost during initial validation, with a clean upgrade path when traffic grows.  
**Data Sources:** Official documentation for **Vercel**, **Render**, and **Neon** (verified 2026-12-19) plus local resource measurements from Phase 2.

---

## 1. Monthly Cost Summary

| Tier | Vercel (Frontend) | Render (Backend) | Neon (PostgreSQL + ML Blobs) | AI / External APIs | Total / Month |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Free Validation Tier** | Hobby (**\$0**) | Free Web Service (**\$0**) | Free Plan (**\$0**) | Zero paid APIs (**\$0**) | **\$0 / mo** |
| **Always-On Production** | Hobby (**\$0**) | Starter Web Service (**~\$7/mo**) | Free Plan (**\$0**, or Launch if >1 GB) | Zero paid APIs (**\$0**) | **~\$7 / mo** |
| **Higher Scale** | Pro (**\$20/mo/seat**) | Standard (`2 GB RAM`) | Launch (usage-based) | Optional managed Redis / queue | **\$45+ / mo** |

---

## 2. Official Free-Tier Limits (Verified)

### Vercel Hobby (Frontend SPA + `/api/*` Rewrite Proxy)
- **Fast Data Transfer (bandwidth):** `100 GB / month`
- **Fast Origin Transfer:** `10 GB / month`
- **CDN Requests:** `1,000,000 / month`
- **Max routes per deployment:** `2,048` (each rewrite/redirect/header rule counts)
- **Proxied request timeout:** `120 seconds`
- **Key caveat:** Strictly for **personal, non-commercial use**. Exceeding quota pauses the project until the 30-day cycle resets (no overage billing on Hobby).

### Render Free Web Service (Django + Gunicorn + WhiteNoise)
- **RAM:** **`512 MB`** | **CPU:** `< 1 vCPU` (shared)
- **Instance hours:** `750 hours / month` per workspace
- **Spin-down behavior:** Spins down after **15 minutes of inactivity**; next request triggers a **~30–60 second cold start**
- **Filesystem:** Ephemeral (local disk wiped on restart/redeploy; persistent disks unavailable on Free tier) — **solved in Phase 2** via Neon DB storage for ML models and zero local SQLite.
- *(Note: We intentionally avoid Render's Free Postgres because it expires after 30 days!)*

### Neon PostgreSQL Free Plan (Database + Persistent ML Models)
- **Storage:** **`1 GB` per project** (`20 GB` account cap across projects)
- **Compute:** **`100 CU-hours / project / month`** (autoscaling `0.25–2 CU`, ~1–8 GB RAM)
- **Scale-to-zero:** After **5 minutes** of inactivity (~300–500 ms wake)
- **Connection Pooling:** Built-in **PgBouncer** (`-pooler` hostname, transaction mode, up to `10,000` client connections)
- **Public egress:** `5 GB / project / month`
- **Branching:** Up to `10` branches per project (great for pre-migration backups)
- **Key caveat:** Does **not** auto-delete data on storage cap; writes fail until space is freed or upgraded.

---

## 3. Measured Foresight Resource Usage vs Free-Tier Headroom

| Metric | Measured Value | Free-Tier Cap | Headroom |
| :--- | :---: | :---: | :---: |
| Idle Django WSGI RSS | `75.29 MB` | `512 MB` (Render) | **~437 MB free** |
| WSGI + `sklearn` / `numpy` / `scipy` / `tree-sitter` RSS | `112.87 MB` | `512 MB` (Render) | **~399 MB free** |
| Peak RSS after 60-tree `RandomForestClassifier` fit | `163.74 MB` | `512 MB` (Render) | **~348 MB free** |
| Django startup (idle / w/ ML imports) | `1.53 s` / `2.34 s` | `60 s` Gunicorn timeout | **Comfortable** |
| `logistic_regression` / `decision_tree` / `linear_svc` blob | `1.51–1.72 KB` | `1 GB` (Neon) | **Negligible** |
| `random_forest` (60 trees, depth 6) blob | `32.11 KB` | `1 GB` (Neon) | **~32 MB per 1,000 users** |
| Frontend static bundle (`dist/`) | `~959 KB` (`~270 KB` gzip) | `100 GB/mo` (Vercel) | **>350,000 cold loads/mo** |

---

## 4. Known Free-Tier Limitations & Future Infrastructure Triggers

| Capability | Works at \$0/mo? | Limitation / Upgrade Trigger |
| :--- | :---: | :--- |
| Web app, auth, submissions, Knowledge Map, Revision, Recommendations, Agent, Template Mentor, Prevention | **Yes** | First request after 15m idle experiences 30–60s Render cold start |
| Local `scikit-learn` ML classifier (DB blob storage) | **Yes** | Keep `WEB_CONCURRENCY=1`; avoid concurrent RF training |
| Codeforces public/authorized sync | **Yes** | Bounded to `100` submissions & `45s` budget per call (synchronous) |
| **Always-on instant responses (no cold sleep)** | No | Upgrade Render Free → **Starter (~\$7/mo)** (or Oracle Cloud Always Free ARM VPS if comfortable self-managing Linux) |
| **Optional `cppcheck` / `clang++` CLI analyzers** | Docker only | Not present on Render native Python; use `backend/Dockerfile` when needed |
| **Optional Local Ollama AI Mentor** | Local only | Cannot run LLMs on `512 MB` RAM; keep `OLLAMA_ENABLED=False` in cloud (template fallback runs at `\$0`) |
| **Background async jobs / scheduled CF auto-sync** | No | Requires a worker process (Celery/RQ + Redis) once user count grows |
| **Multi-worker shared DRF rate limiting** | Optional | Flip `USE_DB_CACHE=True` (free via Neon table) or add Upstash Redis free tier if scaling past 1 worker |
