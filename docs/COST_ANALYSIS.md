# Foresight — Cost Analysis, Hardware & Deployment Estimates

---

## 1. Non-Negotiable Zero-Cost Guarantee

Foresight is engineered so that **every core capability (Phases 1–10) and optional local AI/ML (Phases 11–13) runs at \$0.00/month** with zero paid API keys or mandatory cloud billing.

| Component | MVP Cost | Technology |
| :--- | :---: | :--- |
| Backend & Agent | **\$0** | Python, Django, DRF (MIT/BSD open source) |
| Frontend & Charts | **\$0** | React, TypeScript, Vite, Tailwind, Recharts (MIT) |
| Database (Dev) | **\$0** | SQLite (built into Python) |
| Static Code Analysis | **\$0** | Tree-sitter, Cppcheck (GPLv3), Clang SA (Apache 2.0 w/ LLVM exception) |
| ML & Recommendations | **\$0** | NumPy, Pandas, Scikit-learn (BSD) |
| Spaced Repetition | **\$0** | Custom SM-2 formula -> `fsrs` (`py-fsrs`, MIT) |
| Platform Data | **\$0** | Official Codeforces public API + user-supplied imports |
| Optional AI Mentor | **\$0** | Local **Ollama** + open-weight `Qwen2.5-Coder` (Apache 2.0) |

---

## 2. Verified Local Development Hardware Assessment

Measured directly on the target development machine:
- **CPU:** 13th Gen Intel Core i5-1334U (10 cores / 12 threads)
- **System RAM:** 15.65 GB (~16 GB)
- **GPU:** Intel Iris Xe Graphics (integrated; no discrete NVIDIA/CUDA VRAM)
- **Installed Runtimes:** Git `2.46.1`, Python `3.14.0`, Node `v22.17.0`, npm `11.16.0`, `g++` (MinGW)

### Local Workload Feasibility
1. **Phases 1–10 (Django + Vite + SQLite + Tree-sitter + Cppcheck + Scikit-learn):**
   - Expected combined RAM footprint: **~0.8–1.5 GB** -> **Effortless** on 16 GB RAM.
2. **Phase 11 (Local Ollama AI Mentor alongside Dev Stack):**
   - **`qwen2.5-coder:1.5b` (Q4_K_M, ~1.0 GB):** Comfortably fits in RAM alongside IDE + browser + servers; fast CPU inference (~15–30 tok/s).
   - **`qwen2.5-coder:3b` (Q4_K_M, ~1.9 GB):** Recommended local sweet spot (~4–6 GB total footprint with context); ~8–18 tok/s.
   - **`qwen2.5-coder:7b` (Q4_K_M, ~4.7 GB):** Fits in 16 GB RAM *only* with capped `num_ctx` (`2048–4096`) and fewer background apps; slower (~4–10 tok/s) on CPU memory bandwidth.
3. **Phase 12 (Scikit-learn Tabular Classifier Training):**
   - Training LogReg/Random Forest/GBDT on thousands of tabular AST/metadata feature vectors takes **seconds** on CPU and `< 500 MB` RAM.

---

## 3. Free-Tier Deployment Estimates (Portfolio Demo, Phase 16)

For demonstrating Foresight online without enabling billing:

| Layer | Free Option | Documented Free-Tier Constraints | Architectural Adaptation |
| :--- | :--- | :--- | :--- |
| **Frontend SPA** | **Vercel (Hobby)** or Cloudflare Pages | 100 GB bandwidth/mo; static SPA hosting only | Build Vite static bundle; point `VITE_API_BASE_URL` to backend |
| **Backend API** | **Render (Free)** or **Koyeb (Free)** | Render: 512 MB RAM, 750 hrs/mo, **sleeps after 15 min idle (30–60s cold start)**. Koyeb: container free tier also sleeps after idle. | Keep Django image lean; note **512 MB RAM** cannot fit `clang` + heavy ML + Ollama simultaneously, so demo cloud deploys run Tree-sitter + Python rules + precomputed recommender, while Ollama/Clang SA run locally or via graceful fallback. |
| **PostgreSQL DB** | **Neon (Free)** or **Supabase (Free)** | Neon: 0.5 GB storage, 100 CU-hours/mo. Supabase: 500 MB storage, **pauses after 7 days of inactivity**. | 500 MB holds tens of thousands of submissions & fingerprints comfortably; document cold-start/pause behavior clearly. |

> **Important Deployment Caveat:** Local Ollama (`Qwen2.5-Coder`) cannot run inside 512 MB free-tier cloud containers. Cloud demo instances gracefully use `TemplateFallbackProvider` in the AI Mentor view while displaying deterministic diagnostics cleanly.
