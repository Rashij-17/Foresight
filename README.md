<div align="center">

<a href="https://foresight-nu-tawny.vercel.app">
  <img src="docs/assets/banner.svg" alt="Foresight — Your mistakes have patterns. Now you can see them." width="100%" />
</a>

<br />

<img src="docs/assets/typing.svg" alt="Track your submissions. Understand your mistakes. Discover recurring patterns. Practice smarter. Code better." width="640" />

<br /><br />

[**Live Website**](https://foresight-nu-tawny.vercel.app) &nbsp;·&nbsp;
[**Download Extension**](https://foresight-nu-tawny.vercel.app/downloads/foresight-sync-v0.2.0-prod.zip) &nbsp;·&nbsp;
[**User Guide**](docs/USER_GUIDE.md) &nbsp;·&nbsp;
[**Report a Bug**](https://github.com/Rashij-17/Foresight/issues/new?labels=bug) &nbsp;·&nbsp;
[**Request a Feature**](https://github.com/Rashij-17/Foresight/issues/new?labels=enhancement)

<br />

<p>
  <img src="https://img.shields.io/badge/Stack-React_19_%C2%B7_Django_6_%C2%B7_PostgreSQL-151514?style=flat-square&labelColor=101010&color=FF7753" alt="Tech Stack" />
  <img src="https://img.shields.io/badge/Extension-Chrome_MV3_v0.3.0-151514?style=flat-square&labelColor=101010&color=FFC3A0" alt="Extension v0.3.0" />
  <img src="https://img.shields.io/badge/AI_APIs-Zero_Paid_Dependencies-151514?style=flat-square&labelColor=101010&color=AFC999" alt="Zero Paid APIs" />
  <img src="https://img.shields.io/badge/PWA-Installable-151514?style=flat-square&labelColor=101010&color=F6EEE2" alt="Installable PWA" />
</p>

</div>

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

## You remember how many problems you've solved.
### *But do you remember why you got them wrong?*

Most coding platforms reward streaks, solved counts, and ratings. They celebrate the green `Accepted` badge — and bury every `Wrong Answer`, `Time Limit Exceeded`, and off-by-one loop inside a flat chronological log.

So you solve 300 problems, still miss `i < n` under interview pressure, still multiply two 32-bit `int`s inside a `long long` problem, and still write `O(n²)` scans where constraints demand `O(n)`.

**Foresight** is a personal coding intelligence platform built to fix that blind spot. It captures your submissions across **LeetCode** and **Codeforces**, inspects your code with real static AST analysis (**C++**, **Python**, and **Java**), builds a **persistent personal mistake memory**, maps your DSA strengths across **18 concepts**, and schedules targeted practice and spaced revision — **with zero paid AI APIs.**

<br />

<p align="center">
  <img src="docs/assets/screenshots/dashboard.png" alt="Foresight Overview Dashboard featuring the Foresight Lens magnifying an off-by-one loop error, recent submissions, and weekly activity chart" width="100%" />
  <br />
  <sub><em>The Foresight Overview — surfacing your highest-priority recurring pattern with the interactive Foresight Lens, recent submissions, and coding activity.</em></sub>
</p>

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

## Product Walkthrough

<p align="center">
  <img src="docs/assets/demos/foresight-walkthrough.gif" alt="Foresight end-to-end walkthrough across Dashboard, Submissions, AST Analysis, Code Evolution, Mistake Intelligence, Knowledge Map, Practice, Revision Queue, and Mentor" width="94%" />
  <br />
  <sub><em>Real app walkthrough using a synthetic demo account (<code>alex_chen</code>) processed by Foresight's live static analysis, fingerprinting, knowledge mapping, and recommendation engines.</em></sub>
</p>

<br />

## Inside Foresight

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/submission-detail.png" alt="Submission Analysis highlighting binary search infinite loop lines in C++" width="100%" />
      <p><strong>Line-level AST diagnosis.</strong> Inspect confirmed platform verdicts alongside static findings, epistemic layers, and exact highlighted lines — like this binary search <code>l = mid</code> non-termination trap.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/submission-evolution.png" alt="Submission Evolution comparing TLE attempt #1 and AC attempt #2 with diff and resolved findings" width="100%" />
      <p><strong>Submission evolution diff.</strong> Compare failed and accepted attempts on the same problem to see resolved findings, complexity shifts (<code>O(n²) → O(n)</code> amortized), and minimal code changes.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/patterns.png" alt="Mistake Intelligence showing recurring habits, active count, pre-submit checklist, and frequency bars" width="100%" />
      <p><strong>Personal mistake memory.</strong> Equivalent bugs are fingerprinted into recurring habits with pre-submit checklists, clean-solve streaks, and cross-language structural grouping.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/knowledge-map.png" alt="Knowledge Map interactive 18-concept DSA skill graph with prerequisite tiers" width="100%" />
      <p><strong>18-concept Knowledge Map.</strong> Interactive prerequisite DAG powered by Bayesian smoothing and recency decay, separating <em>implementation</em> bugs from <em>conceptual</em> gaps.</p>
    </td>
  </tr>
</table>

<details>
<summary><strong>View more screenshots</strong> — Auth, Submissions, Practice, Revision Queue, Mentor, Integrations, Extension Popup &amp; Mobile</summary>
<br />

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/practice.png" alt="Practice with purpose showing zero-LLM ranked problem recommendations with explanations" width="100%" />
      <p><strong>Targeted Practice.</strong> Every recommendation explains <em>why</em> it was chosen — linking recurring patterns, prerequisite gaps, and target difficulty.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/revision.png" alt="SM-2 Spaced Revision Queue with Clean, Hint, Repeat, and snooze controls" width="100%" />
      <p><strong>SM-2 Revision Queue.</strong> Schedules failed problems, recurring habits, and decaying concepts on <code>1 → 3 → 7 → 14 → 30</code> day intervals — and reopens mastered items if you repeat the bug.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/mentor.png" alt="Socratic Mentor with template fallback and progressive hint levels 1-3" width="100%" />
      <p><strong>Evidence-grounded Mentor.</strong> Progressive anti-spoiler hints (Levels 1–3) grounded in your real history. Zero paid APIs via template fallback; optional local Ollama.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/submissions.png" alt="Cross-platform submission history table across LeetCode and Codeforces" width="100%" />
      <p><strong>Unified Submission History.</strong> Filter across LeetCode, Codeforces, languages, and verdicts. Missing telemetry is displayed honestly as unavailable rather than <code>0</code>.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/integrations.png" alt="Platform integrations page for Codeforces official API and LeetCode" width="100%" />
      <p><strong>Platform Integrations.</strong> Official Codeforces API sync, optional encrypted <code>includeSources</code> credentials, manual/file/CSV/JSON imports, and extension sync.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/dashboard-analytics.png" alt="Analytics and progression overview ledger" width="100%" />
      <p><strong>Performance Ledger.</strong> Track source-code coverage, solve rate, first-try AC rate, and runtime/memory telemetry across time ranges and platforms.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/auth.png" alt="Foresight authentication screen with warm copper silk artwork" width="100%" />
      <p><strong>Auth Screen.</strong> Editorial dark interface with first-party <code>HttpOnly</code> refresh cookies and single-flight JWT renewal.</p>
    </td>
    <td width="50%" valign="top">
      <table>
        <tr>
          <td width="52%" valign="top">
            <img src="docs/assets/screenshots/extension-popup.png" alt="Foresight Sync MV3 Chrome extension popup showing Active status and pending queue" width="100%" />
            <p><sub><strong>Foresight Sync MV3</strong> popup with pause, retry, queue status, and account isolation.</sub></p>
          </td>
          <td width="48%" valign="top">
            <img src="docs/assets/screenshots/mobile-dashboard.png" alt="Mobile responsive Foresight dashboard" width="100%" />
            <p><sub><strong>Responsive Mobile PWA</strong> layout (390×844 viewport).</sub></p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>

</details>

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

## Why Foresight?

| Capability | Traditional Practice | Practice with Foresight |
| :--- | :--- | :--- |
| **Submission tracking** | Split across separate judges & profiles | Unified cross-platform history with source snapshots |
| **Understanding failed solutions** | Skim the verdict, guess, move on | Line-level AST findings, complexity checks & evolution diffs |
| **Recurring mistake identification** | Invisible across hundreds of attempts | Persistent mistake fingerprints & cross-language concepts |
| **Revision planning** | Manual spreadsheets or bookmarks | Automatic SM-2 spaced repetition triggered by real failures |
| **Weak concept identification** | Raw solved counts per tag | Bayesian 18-concept Knowledge Map with prerequisite DAG |
| **Personalized practice** | Random problem sets / daily streaks | Explained rankings based on your own mistakes & gaps |
| **Learning from previous attempts** | Forgotten after the green checkmark | Compared side-by-side (`TLE → AC`, `WA → AC`) |
| **Manual effort** | Copy-pasting notes after every problem | Automatic capture on LeetCode & Codeforces via extension |

**Built for:**
- **Beginners learning DSA** who want clear feedback on *why* loops, indices, or base cases break.
- **Students preparing for placements & interviews** turning repeated `WA`/`TLE` habits into pre-submit checklists.
- **Competitive programmers** tracking integer overflow, binary search termination, and complexity patterns across contests.
- **Self-taught developers** who keep hitting the same edge cases weeks apart without realizing it.

### Examples Foresight Actually Detects vs. Illustrative Goals

| Common Mistake | Status in Analysis Engine | How It Is Checked |
| :--- | :---: | :--- |
| Incorrect loop boundary (`i <= nums.size()`, `range(len(x)+1)`, `i <= nums.length`) | **Supported** | C++ Tree-sitter AST, Python `ast`, Java type-aware scan |
| 32-bit integer overflow (`a * b`, `1 << k`, `accumulate(..., 0)`) | **Supported** | Per-function `int32` tracking in C++ & Java |
| Binary search non-termination (`l = mid` w/ floor mid, `r = mid` w/ ceil mid) | **Supported** | C++ Tree-sitter AST (`CPP_BSEARCH_INFINITE_LOOP`) |
| `O(n²)` nested loops & unmemoized recursion on `TLE` | **Supported** *(context-aware)* | Excludes BFS/Dijkstra/monotonic stacks/two-pointers/constant bounds |
| Uninitialized variables, missing `return`, `x = k` in `if`, `/ 0` | **Supported** | C++ Tree-sitter AST & control-flow return analysis |
| Python mutable default args & `[[0]*m]*n` list aliasing | **Supported** | Python stdlib `ast` |
| Java `String ==` reference equality & loop `String +=` | **Supported** | Comment/literal-stripped Java method-scoped scan |
| Problem-specific missing edge cases (spec-dependent logic) | **Honest Abstention** | Reported as `UNKNOWN_INSUFFICIENT_EVIDENCE` (never fabricated) |

> See the complete rule-by-rule table in [DETECTION_COVERAGE.md](docs/architecture/DETECTION_COVERAGE.md).

<br />

<p align="center">
  <img src="docs/assets/terminal.svg" alt="Illustrative analysis pipeline animation with coral scanning beam over nested C++ loop" width="100%" />
</p>

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

## Key Features

> Every feature below exists in this repository today. Modes are labeled clearly so you know what is **automatic**, **manual**, **optional**, or **heuristic**.

- **Automated Submission Capture (`Foresight Sync` MV3)** — *Automatic (opt-in).* Captures real **Submit** events on **LeetCode** (ignoring *Run Code*) and **Codeforces** (auto-capture on submit + 1-click `Sync code to Foresight ↗` on past submission pages). Snapshots code at submit time, prevents duplicates, isolates queues per account, and retries offline via `chrome.alarms`.
- **Codeforces Official API Integration** — *Automatic metadata / Optional source.* Syncs public submission metadata & rating history via Codeforces REST API. Optional `includeSources=true` uses your own read-only API key/secret encrypted at rest with Fernet.
- **Manual, File, CSV & JSON Imports** — *Manual.* Paste code, upload `.cpp`/`.py`/`.java` files, or import validated CSV/JSON histories from any platform.
- **Zero-Execution Static Code Intelligence** — *Automatic.* Runs **in-process** with zero untrusted code execution: `tree-sitter-cpp` (with single-pass `AstIndex`), Python stdlib `ast`, Java type-aware rules, plus optional isolated CLI `cppcheck`/`clang` when installed locally. **These are deterministic static rules — not generative AI.**
- **Six-Layer Epistemic Honesty** — *Automatic.* Separates confirmed verdicts, static analyzer findings, inferred root causes, optimization hints, user-confirmed feedback, and `Insufficient Evidence` abstentions.
- **Recurring Pattern Detection & Cross-Language Grouping** — *Automatic.* Fingerprints bugs into persistent `MistakeFingerprint` records with lifecycle tracking (`newly_detected` → `recurring` → `improving` → `resolved`) while mapping equivalent C++/Python/Java bugs under shared structural concepts (`ARRAY_TRAVERSAL_UPPER_BOUND`).
- **Submission Evolution Comparator** — *Automatic on multi-attempt problems.* Diffs failed vs. accepted code and reports resolved, persisting, and newly introduced findings alongside complexity estimates.
- **18-Concept Knowledge Map** — *Automatic.* Bayesian-smoothed proficiency estimates with recency decay, difficulty weighting, and prerequisite DAG relationships.
- **Zero-LLM Recommendation Engine & Practice Workspace** — *Automatic.* Composite weighted scoring (`MistakeMatch`, `WeaknessUrgency`, `DifficultyFit`, `ContentSim`, `RevisionPriority`, `RecencyPenalty`) with explicit natural-language explanations and an auto-saved scratchpad workspace.
- **SM-2 Spaced Repetition Queue** — *Automatic.* Schedules failed problems, recurring habits, and decaying concepts (`1 → 3 → 7 → 14 → 30` days), reopening mastered items if a bug recurs.
- **Deterministic Intelligence Agent** — *Automatic / Manual rerun.* 10-step Python orchestrator tying together observation, analysis, memory rebuild, knowledge updates, recommendations, and revision sync (`agent/` app).
- **Evidence-Grounded Socratic Mentor** — *Optional local LLM / Built-in template fallback.* Levels 1–3 anti-spoiler hints. Works at `$0` via deterministic templates; optionally connects to a local **Ollama** instance (`qwen2.5-coder:1.5b`).
- **Consent-Gated Local ML Classifier** — *Optional / Backend-ready.* Scikit-learn classifiers (`LogisticRegression`, `LinearSVC`, `DecisionTree`, `RandomForest`) with HMAC-verified PostgreSQL binary artifact persistence. Strictly gated on explicit user consent. *(API implemented; dedicated dashboard UI panel is on the roadmap.)*
- **Contest Lockout & Fair Play** — *Automatic on contest submissions.* Suppresses automated analysis, recommendations, and mentor hints during live contests while still recording submissions.
- **Installable PWA & Offline Shell** — *Supported.* Web app manifest, maskable coral keycap icons, offline fallback screen, and strict service-worker exclusion of `/api/*` responses.

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

## How to Use Foresight

<p align="center">
  <img src="docs/assets/extension-flow.svg" alt="Extension workflow: LeetCode or Codeforces to Foresight Sync MV3 to AST Analysis to Mistake Memory to Practice and Revision" width="100%" />
</p>

1. **Create an account** — Sign up at **[foresight-nu-tawny.vercel.app](https://foresight-nu-tawny.vercel.app)** and pick your target languages, experience level, and goals.
2. **Connect coding profiles** — Open **Integrations** to connect your Codeforces handle (and optionally import CSV/JSON/source files for other judges).
3. **Install Foresight Sync (Chrome / Edge / Brave / Arc)** — Download [`foresight-sync-v0.2.0-prod.zip`](https://foresight-nu-tawny.vercel.app/downloads/foresight-sync-v0.2.0-prod.zip), unzip to a permanent folder, open `chrome://extensions`, toggle **Developer mode ON**, click **Load unpacked**, select the folder containing `manifest.json`, pin the coral keycap icon, and sign in with Backend URL `https://foresight-8st1.onrender.com`.
4. **Solve normally** — Click **Submit** on LeetCode or Codeforces. For past Codeforces submissions, open the submission page and click **`Sync code to Foresight ↗`**.
5. **Inspect analysis** — Open **Submissions** and click any attempt for verdict telemetry, highlighted findings, epistemic layers, and **Compare Evolution**.
6. **Review patterns & concepts** — Visit **Mistake Intelligence** to confirm/dismiss habits or add notes, and **Knowledge Map** to inspect weak concepts vs. prerequisites.
7. **Practice & revise** — Work through **Practice**, clear due cards in the **SM-2 Revision Queue**, and request progressive hints from **Mentor**.
8. **Install as an app (PWA)** — Click the install icon in your desktop address bar, **Install app** on Android Chrome, or **Share → Add to Home Screen** on iOS Safari.

> Need detailed walkthroughs or troubleshooting? Read the full **[User Guide](docs/USER_GUIDE.md)** and **[Extension Install Guide](docs/guides/EXTENSION_INSTALL_GUIDE.md)**.

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

## How It Works Internally

### System Architecture

```mermaid
flowchart LR
    U[Developer] --> LC[LeetCode / Codeforces]
    U --> FE["React 19 + Vite PWA<br/>(Vercel)"]
    LC -->|Submit events / 1-click| EXT["Foresight Sync MV3<br/>(Offline Queue + Alarms)"]
    EXT -->|HTTPS + JWT| API["Django 6 + DRF API<br/>(Render / Gunicorn)"]
    FE -->|"/api/* rewrite proxy<br/>HttpOnly Refresh Cookie"| API
    API -->|Official REST API| CF[Codeforces API]
    API --> ENG["Static Analysis Engine<br/>(tree-sitter-cpp · Python ast · Java)"]
    ENG --> MEM["Fingerprinting &<br/>Cross-Language Memory"]
    MEM --> KM["18-Concept<br/>Knowledge Map"]
    KM --> REC["Zero-LLM Recommender &<br/>SM-2 Revision Scheduler"]
    API <--> DB[("PostgreSQL (Neon)<br/>/ SQLite local dev")]
    ENG -.->|Optional, consent-gated| ML["Scikit-learn Classifier<br/>(DB-persisted HMAC blobs)"]
    API -.->|Optional local only| OL["Ollama Mentor<br/>(Template fallback default)"]

    classDef dark fill:#1B1A19,stroke:#30302E,color:#F6F2EA,stroke-width:1px;
    classDef accent fill:#1B1A19,stroke:#FF7753,color:#F6EEE2,stroke-width:1.5px;
    classDef db fill:#151514,stroke:#FFC3A0,color:#FFC3A0,stroke-width:1.2px;
    class U,LC,CF,ML,OL dark;
    class FE,EXT,API,ENG,MEM,KM,REC accent;
    class DB db;
```

### Submission-to-Insight Lifecycle

```mermaid
flowchart LR
    A["1. Capture / Import<br/>(Code Snapshot)"] --> B["2. Normalize & Dedupe<br/>(SHA-256 + IDs)"]
    B --> C["3. Contest Lockout<br/>Check"]
    C --> D["4. Static AST Analysis<br/>(Zero Code Exec)"]
    D --> E["5. Fingerprint &<br/>Concept Grouping"]
    E --> F["6. Knowledge Map &<br/>SM-2 Revision Sync"]
    F --> G["7. Dashboard, Diff &<br/>Recommendations"]

    classDef step fill:#1B1A19,stroke:#30302E,color:#F6F2EA,stroke-width:1px;
    classDef focus fill:#1B1A19,stroke:#FF7753,color:#FFC3A0,stroke-width:1.5px;
    class A,B,C,F,G step;
    class D,E focus;
```

### Verified Analysis Engine Evaluation

From [INTELLIGENCE_FINAL_REPORT.md](docs/reports/INTELLIGENCE_FINAL_REPORT.md) *(synthetic evaluation — real-world live user submission accuracy has not yet been benchmarked)*:

| Dataset | Clean `AC` False Positive Rate | Detectable Structural Recall | Abstention (Ambiguous `WA`) | Avg / P95 Latency |
| :--- | :---: | :---: | :---: | :---: |
| **Fresh 60-Case Untouched Set** *(20 C++, 20 Py, 20 Java)* | **`0.0%`** (`0/30`) | **`100.0%`** (`21/21`) | **`100.0%`** (`9/9`) | `0.52 ms` / `2.24 ms` |
| **Phase 4 Holdout Regression** *(`n=150`)* | **`0.0%`** (`0/60`) | **`100.0%`** (`90/90`) | — | `0.34 ms` / `1.05 ms` |
| **Phase 4.5 Challenge Regression** *(`n=150`)* | **`0.0%`** (`0/54`) | **`98.5%`** (`65/66`) | **`96.7%`** (`29/30`) | — |

- Single-pass `AstIndex` cut C++ analysis latency by **>2×** (`47.8 ms` avg on `7.3 KB`, `281.7 ms` avg on `41 KB`) with **zero global source caching**.
- Automated regression suite at last full remediation run: **121 / 121 passing tests** (`86` backend + `18` frontend + `17` extension); latest extension `v0.3.0` Codeforces update expanded extension tests to **`23 / 23`**.
- **Honest limitations:** Confidence scores (`0.55–0.95`) are heuristic rule weights, not calibrated probabilities. Java analysis uses bounded method-scoped structural scans rather than `tree-sitter-java`. Problem-spec-dependent logic bugs cannot be proven without test execution.

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

## Technology Stack

| Layer | Technologies Used |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, Recharts 3, Lucide React, Web App Manifest + Service Worker |
| **Backend** | Python 3.14, Django 6.1, Django REST Framework 3.18, `django-cors-headers`, Gunicorn, WhiteNoise |
| **Database** | PostgreSQL (Neon w/ PgBouncer `-pooler` & TLS in prod) · SQLite (local development) |
| **Code Intelligence** | `tree-sitter` 0.27, `tree-sitter-cpp` 0.23, Python stdlib `ast`, Java type-aware rules, NumPy, SciPy, Scikit-learn, Joblib, optional local Ollama |
| **Browser Extension** | Chrome Manifest V3 (`Foresight Sync` v0.3.0), TypeScript, Vite, `chrome.storage`, `chrome.alarms` |
| **Auth & Security** | SimpleJWT (`HttpOnly` `SameSite=Lax` refresh cookies via proxy + single-flight refresh), Fernet (`cryptography`), HMAC artifact signing |
| **Testing** | Pytest, `pytest-django`, Django Test Suite, Vitest, React Testing Library, jsdom |
| **Deployment** | Vercel (Frontend SPA + `/api/*` rewrite proxy), Render (Django Web Service), Neon (PostgreSQL) — `$0/mo` validation tier |

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

## Local Development Setup

```bash
# 1. Clone
git clone https://github.com/Rashij-17/Foresight.git
cd Foresight

# 2. Backend (Python virtual env + SQLite default)
python -m venv .venv
.\.venv\Scripts\Activate.ps1        # macOS/Linux: source .venv/bin/activate
pip install -r backend/requirements.txt -r backend/requirements-dev.txt
Copy-Item .env.example .env         # macOS/Linux: cp .env.example .env
python backend/manage.py migrate
python backend/manage.py runserver 127.0.0.1:8000

# 3. Frontend (new terminal — proxies /api/* to :8000)
cd frontend && npm install && npm run dev

# 4. Chrome Extension (optional — new terminal)
cd extension && npm install && npm run build:dev
```

Run tests anytime:
```bash
cd backend && pytest
cd frontend && npm test
cd extension && npm test
```

> Full step-by-step instructions (including Windows/macOS/Linux commands, optional Ollama, and production builds): **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)** · **[DEPLOYMENT_GUIDE.md](docs/guides/DEPLOYMENT_GUIDE.md)** · **[ENVIRONMENT_VARIABLES.md](docs/guides/ENVIRONMENT_VARIABLES.md)** · **[HOSTING_COST_ANALYSIS.md](docs/guides/HOSTING_COST_ANALYSIS.md)**.

<br />

## Project Structure

```text
Foresight/
├── backend/                  # Django 6 modular monolith API
│   ├── accounts/             # Custom User, UserProfile, JWT + cookie auth
│   ├── analysis/             # tree-sitter-cpp, Python ast, Java rules & fingerprinting
│   ├── knowledge/            # 18-concept Knowledge Map & Bayesian estimator
│   ├── recommendations/      # Zero-LLM composite ranking engine & catalog
│   ├── revision/             # SM-2 spaced repetition scheduler
│   ├── submissions/          # Normalized submissions, analytics & evolution diff
│   ├── platforms/            # Codeforces API adapter & Fernet crypto
│   ├── agent/                # 10-step deterministic Intelligence Agent
│   ├── mentor/               # Template fallback + optional local Ollama mentor
│   ├── ml_classifier/        # Consent-gated sklearn classifiers + DB blobs
│   └── prevention/           # Pre-submit checklists & contest lockout helpers
├── frontend/                 # React 19 + TypeScript + Vite PWA
│   ├── public/               # Icons, manifest.webmanifest, sw.js, offline.html, ZIP download
│   └── src/components/       # Overview, ForesightLens, Submissions, Patterns, Knowledge, Practice
├── extension/                # Foresight Sync MV3 Chrome extension (LeetCode & Codeforces)
├── mock-judge/               # Local safe test harness for extension development
├── companion/                # Companion workspace experiments (VS Code extension)
├── docs/                     # Architecture specs, USER_GUIDE, DEVELOPMENT & README assets
│   └── assets/               # Animated SVGs, real screenshots & walkthrough GIF
├── render.yaml               # Render Free blueprint for backend
└── frontend/vercel.json      # Vercel SPA + /api/* rewrite proxy & headers
```

<br />

## Supported Platforms & Languages

- **Automated Browser Capture (`Foresight Sync` v0.3.0):** LeetCode & Codeforces (full source code).
- **Official REST API Sync:** Codeforces (metadata + rating history; optional encrypted `includeSources` credentials).
- **Manual / CSV / JSON / File Import:** Codeforces, LeetCode, CodeChef, GeeksforGeeks, HackerRank, AtCoder, Other.
- **Static Mistake Analysis:** **C++** (`tree-sitter-cpp`), **Python** (`ast`), **Java** (method-scoped structural rules). JavaScript & other languages can be tracked and stored without static AST rules yet.

---

## Privacy, Security & Data Handling

- **Zero credential harvesting:** Foresight never asks for LeetCode/Codeforces passwords or browser session cookies.
- **Optional encrypted API keys:** If you opt in to Codeforces `includeSources=true`, keys are encrypted at rest with Fernet (`FIELD_ENCRYPTION_KEY`) and redacted from logs/errors.
- **Strict isolation:** All user submissions, fingerprints, knowledge states, ML models, and extension offline queues are scoped strictly per authenticated user.
- **First-party auth & redaction:** Web sessions use `HttpOnly` refresh cookies with single-flight renewal. Service worker skips `/api/*` so private responses are never cached.
- **Audit status:** See [SECURITY_AUDIT.md](docs/reports/SECURITY_AUDIT.md) — `0` real secrets found across 359 tracked files, 22 build outputs, extension ZIPs, and 36 commits.

---

## Known Limitations

- Free-tier Render backend sleeps after ~15 minutes of inactivity (~30–60s cold start on first request).
- No Chrome Web Store listing yet — Foresight Sync installs via verified ZIP (`Load unpacked`).
- Real-world accuracy on live consented user submissions has **not** yet been formally benchmarked (current metrics are on synthetic evaluation sets).
- Java analysis does not yet use `tree-sitter-java`; JS static rules are not yet implemented.
- Extension `manifest.prod.json` keeps `"optional_host_permissions": ["https://*/*"]` for optional custom backend URLs.

---

## FAQ

<details>
<summary><strong>Is Foresight free to use?</strong></summary>
<p>Yes. Foresight runs on a $0/month validation stack (Vercel Hobby + Render Free + Neon Free) with zero paid AI APIs.</p>
</details>

<details>
<summary><strong>Does it automatically capture submissions?</strong></summary>
<p>Yes — with the opt-in <strong>Foresight Sync</strong> Chrome extension on LeetCode and Codeforces. You can pause capture anytime from the popup.</p>
</details>

<details>
<summary><strong>Does it access my coding platform password?</strong></summary>
<p>Never. It only reads the submission result and code on pages you explicitly submit (or click to sync).</p>
</details>

<details>
<summary><strong>Which programming languages are supported?</strong></summary>
<p>Full tracking supports C++, Python, Java, JavaScript, and Other. Deep static mistake analysis currently supports <strong>C++</strong>, <strong>Python</strong>, and <strong>Java</strong>.</p>
</details>

<details>
<summary><strong>Can I use Foresight without the Chrome extension?</strong></summary>
<p>Yes. Use the official Codeforces handle sync, paste code in Submissions, upload source files, or import CSV/JSON logs inside Integrations.</p>
</details>

<details>
<summary><strong>Does it require paid AI APIs?</strong></summary>
<p>No. Static analysis, mistake fingerprinting, knowledge mapping, recommendations, spaced revision, and template mentor hints all run deterministically with zero external AI calls.</p>
</details>

<details>
<summary><strong>How are mistakes identified?</strong></summary>
<p>In-process static AST parsing (<code>tree-sitter-cpp</code>, Python <code>ast</code>) and method-scoped Java rules inspect submitted code without executing it. Ambiguous cases honestly report <em>Insufficient Evidence</em>.</p>
</details>

<details>
<summary><strong>Can I delete my data?</strong></summary>
<p>Yes. You can delete connected platform accounts, revoke optional consent flags, and manage stored records from <strong>Integrations</strong> and <strong>Settings</strong>.</p>
</details>

<details>
<summary><strong>How is my source code stored?</strong></summary>
<p>Source code is stored strictly owner-scoped in PostgreSQL (Neon in prod, SQLite locally) with a 100 KB untrusted text cap and SHA-256 deduplication, never executed server-side.</p>
</details>

<details>
<summary><strong>Why is a submission missing?</strong></summary>
<p>Usually the tab wasn't refreshed after installing the extension, capture was paused/signed out, or the free-tier API was waking from sleep (check <strong>Pending queue</strong> and click <strong>Retry ↗</strong> in the popup). For past Codeforces submissions, click <strong>Sync code to Foresight ↗</strong> on the submission page.</p>
</details>

---

## Roadmap

- [x] Cross-platform submission tracking & Codeforces official API sync
- [x] Multi-language static analysis engine (C++ `tree-sitter`, Python `ast`, Java)
- [x] Mistake fingerprinting, cross-language concepts & submission evolution diffs
- [x] 18-concept Bayesian Knowledge Map & prerequisite DAG
- [x] Zero-LLM recommendation engine & SM-2 spaced repetition queue
- [x] Foresight Sync MV3 Chrome extension (LeetCode + Codeforces, v0.3.0)
- [x] Installable PWA, approved coral keycap brand identity & live deployment
- [ ] Chrome Web Store publication for Foresight Sync
- [ ] `tree-sitter-java` & JavaScript/TypeScript static analyzers
- [ ] Dedicated UI panel for consent-gated ML classifier status & predictions
- [ ] Opt-in anonymized benchmark dataset from real-world submissions
- [ ] Always-on backend tier (eliminating Render Free cold starts)
- [ ] Direct `/api/submissions/analytics/` pagination on Overview charts

---

## Contributing

Contributions, bug reports, and rule improvements are welcome!

1. Fork the repository and create a feature branch (`git checkout -b feat/your-improvement`).
2. Follow existing architecture boundaries (keep core analysis zero-execution and zero-paid-API).
3. Add regression tests (`pytest` / `vitest`) for every rule or UI change.
4. Ensure no `.env`, database dumps, or personal submission data are staged (see `.gitleaks.toml`).
5. Open a pull request describing the change and how you tested it.

## License

No `LICENSE` file is currently included in this repository. All rights remain reserved by the author unless a license is added.

---

<details>
<summary><strong>Full Engineering &amp; Audit Documentation Index</strong></summary>
<br />

| Document | Focus |
| :--- | :--- |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | Step-by-step non-developer user guide |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Complete local setup & test instructions |
| [docs/guides/EXTENSION_INSTALL_GUIDE.md](docs/guides/EXTENSION_INSTALL_GUIDE.md) | Foresight Sync MV3 install & troubleshooting |
| [docs/architecture/ANALYSIS_ENGINE.md](docs/architecture/ANALYSIS_ENGINE.md) | Static analysis engine architecture |
| [docs/architecture/DETECTION_COVERAGE.md](docs/architecture/DETECTION_COVERAGE.md) | Rule-by-rule mistake coverage matrix |
| [docs/architecture/ENGINE_RECOMMENDATION_GUIDE.md](docs/architecture/ENGINE_RECOMMENDATION_GUIDE.md) | Scoring formulas, knowledge map & SM-2 scheduler |
| [docs/reports/INTELLIGENCE_FINAL_REPORT.md](docs/reports/INTELLIGENCE_FINAL_REPORT.md) | Final benchmark, FPR & performance report |
| [docs/reports/SECURITY_AUDIT.md](docs/reports/SECURITY_AUDIT.md) | Redacted secret-exposure & repo security audit |
| [docs/guides/DEPLOYMENT_GUIDE.md](docs/guides/DEPLOYMENT_GUIDE.md) | Neon + Render + Vercel deployment walkthrough |
| [docs/guides/ENVIRONMENT_VARIABLES.md](docs/guides/ENVIRONMENT_VARIABLES.md) | Complete configuration variable reference |
| [docs/guides/HOSTING_COST_ANALYSIS.md](docs/guides/HOSTING_COST_ANALYSIS.md) | Free-tier limits & measured RAM/latency headroom |
| [docs/README.md](docs/README.md) | Complete index of all guides, phase reports & benchmarks |
| [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md) | Modular monolith design spec |
| [docs/DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) | Schema, ER design & invariants |
| [docs/MISTAKE_TAXONOMY.md](docs/MISTAKE_TAXONOMY.md) | Six-layer epistemic standard & taxonomy |
| [docs/PROGRESS.md](docs/PROGRESS.md) | Historical build & phase log |

</details>

## Acknowledgements

- **[Tree-sitter](https://tree-sitter.github.io/)** & `tree-sitter-cpp` for fast, resilient C++ AST parsing.
- **Codeforces** for its public REST API.
- **React**, **Django**, **DRF**, **Vite**, **Tailwind CSS**, **Recharts**, **Scikit-learn**, **Vercel**, **Render**, and **Neon**.

<br />

<div align="center">

<a href="https://github.com/Rashij-17">
  <img src="docs/assets/footer.svg" alt="Every failed submission is a lesson. Foresight makes sure you remember it. Built with care by Rashi." width="100%" />
</a>

<br /><br />

<a href="https://github.com/Rashij-17/Foresight">
  <img src="https://img.shields.io/badge/Star_Foresight_on_GitHub-%E2%98%85-151514?style=for-the-badge&logo=github&logoColor=FFC3A0&labelColor=101010&color=FF7753" alt="Star Foresight on GitHub" />
</a>

<br />
<sub><a href="https://github.com/Rashij-17">@Rashij-17</a> · <a href="https://foresight-nu-tawny.vercel.app">foresight-nu-tawny.vercel.app</a></sub>

</div>
