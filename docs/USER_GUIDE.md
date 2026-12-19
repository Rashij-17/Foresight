# Foresight — User Guide

> **Track your submissions. Understand your mistakes. Discover recurring patterns.**

This guide is for anyone using **[Foresight](https://foresight-nu-tawny.vercel.app)** to improve at DSA, competitive programming, or coding interviews — no developer setup required.

---

## Step 1 — Create Your Account

1. Visit **[https://foresight-nu-tawny.vercel.app](https://foresight-nu-tawny.vercel.app)**.
2. Switch to **Sign up**, enter a username, email, and password (at least 8 characters), and create your account.
3. Complete the short onboarding choices (preferred languages, experience level, and learning goal) so recommendations fit your level from day one.

> **Free tier note:** Foresight's backend runs on Render's free tier, which sleeps after ~15 minutes of inactivity. Your very first login after a quiet period can take 30–60 seconds to wake up. Subsequent requests are fast.

---

## Step 2 — Connect Your Coding Profiles

Open **Integrations** from the top navigation bar:

- **Codeforces (Official API sync):**
  - Enter your Codeforces handle to sync public submission **metadata** (problem, verdict, language, runtime, memory, timestamp, and rating history).
  - *Optional source code:* Codeforces does not expose source code via its public anonymous API. To include past source code, either use the **Foresight Sync** Chrome extension (recommended — zero API keys required) or optionally provide a read-only Codeforces API key & secret with explicit consent (stored encrypted server-side with Fernet).
- **LeetCode:**
  - Connect automatically using the **Foresight Sync** Chrome extension (Step 3), or import CSV/JSON/source files manually inside **Integrations**.
- **AtCoder / CodeChef / GeeksforGeeks / HackerRank / Other:**
  - Track attempts manually, paste code, upload source files, or import CSV/JSON logs.

---

## Step 3 — Install Foresight Sync (Chrome Extension)

**Foresight Sync (v0.3.0)** is distributed directly as a lightweight ZIP (~45 KB) and works on **Google Chrome, Microsoft Edge, Brave, and Arc** (Manifest V3). *(There is currently no Chrome Web Store listing — use the verified download links below.)*

1. **Download the ZIP:**
   - [Vercel direct download](https://foresight-nu-tawny.vercel.app/downloads/foresight-sync-v0.2.0-prod.zip)
   - [GitHub direct download](https://github.com/Rashij-17/Foresight/raw/main/foresight-sync-v0.2.0-prod.zip)
2. **Extract to a permanent folder** (for example, `Documents\Foresight-Extension`).
   - Do **not** delete or move the folder afterward — your browser loads the extension straight from it.
   - Verify that `manifest.json`, `background.js`, `content.js`, `icons/`, and `src/` sit directly inside that folder.
3. **Load unpacked:**
   - Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
   - Toggle **Developer mode** **ON** (top-right on Chrome).
   - Click **Load unpacked** and select the extracted folder containing `manifest.json`.
   - Pin **Foresight Sync** (coral keycap icon) from the puzzle-piece menu in your toolbar.
4. **Sign in inside the popup:**
   - Click the coral keycap icon.
   - Keep **Backend URL** set to `https://foresight-8st1.onrender.com`.
   - Sign in with your Foresight username/email and password.
   - Grant the host permissions if prompted.

> **Privacy promise:** Foresight Sync only runs on supported LeetCode and Codeforces submission pages when you are signed in and capture is enabled. It ignores *Run Code* clicks, never tracks unrelated browsing history, and never reads passwords or platform cookies.

---

## Step 4 — Keep Solving Problems Normally

- **On LeetCode:** Open any problem and click **Submit**. You'll see a brief `Capturing…` confirmation toast while the extension waits for the verdict, then sends your exact submitted source code snapshot (not later edits) to Foresight.
- **On Codeforces:**
  - *New submissions:* Submit on any Problem or Submit page — your code is snapshotted before redirect and synced once judging finishes on the status page.
  - *Past submissions:* Open any of your submission pages (`.../contest/<id>/submission/<subId>` or `.../problemset/submission/<id>/<subId>`) and click **`Sync code to Foresight ↗`** above the code block to attach source code to metadata-only rows with zero duplicates.
- **Offline safety:** If your internet drops or the API is waking up, submissions wait safely in a persistent, account-scoped queue with automatic retry. Click **Retry ↗** in the popup anytime to flush immediately.

---

## Step 5 — Understand Submission Analysis

Open **Submissions** and click any attempt to inspect:

- **Verdict & Telemetry:** `AC`, `WA`, `TLE`, `MLE`, `RE`, or `CE`, plus runtime and memory where available (missing values are shown honestly as unavailable rather than `0`).
- **Static Findings:** Line-numbered code snippets, rule code, structural concept, explanation, and suggested correction.
- **Six-Layer Epistemic Honesty:** Foresight clearly separates confirmed verdicts, static analyzer findings, inferred root causes, optimization suggestions, and honest **`Insufficient Evidence`** cases. It does **not** guess when static code doesn't prove a bug.
- **Submission Evolution:** When you have multiple attempts on the same problem, Foresight compares failed and accepted code to highlight what actually changed.

---

## Step 6 — Explore Mistake Patterns & Your Knowledge Map

- **Mistake Intelligence (`/patterns`):** Groups structurally equivalent mistakes into persistent fingerprints (e.g., *Inclusive upper-bound loop / off-by-one array indexing*). Equivalent boundary bugs across C++, Python, and Java also aggregate under shared structural concepts (`ARRAY_TRAVERSAL_UPPER_BOUND`), while binary search termination bugs stay separate.
  - You can **confirm**, **dismiss**, or add personal **notes** on any pattern — rebuilding analytics preserves your overrides.
- **Knowledge Map (`/knowledge`):** Estimates proficiency across **18 core DSA concepts** using Bayesian smoothing, recency decay, and prerequisite relationships. Each concept is labeled honestly (`INSUFFICIENT_DATA`, `CONCEPTUAL_WEAKNESS`, `IMPLEMENTATION_WEAKNESS`, or `PROFICIENT`).

---

## Step 7 — Practice & Revise With Purpose

- **Practice (`/practice`):** Ranked problem recommendations tailored to your recurring mistakes, weak concepts, target difficulty, and prerequisites — each with an explicit explanation of *why* it was picked.
- **Revision Queue (`/revision`):** Spaced repetition scheduler (inspired by SM-2: `1 → 3 → 7 → 14 → 30` days) triggered by failed problems, recurring mistake fingerprints, and decaying weak concepts. Repeating a mistake after mastery automatically reopens the item.
- **Mentor (`/mentor`):** Progressive, evidence-grounded Socratic hints (Levels 1–3). Runs immediately via deterministic templates with zero paid APIs; optionally supports a local **Ollama** model (`Qwen2.5-Coder`) when self-hosting.
- **Contest Lockout:** Active contest submissions can be excluded from hints/analysis during live rounds to respect fair play.

---

## Step 8 — Install Foresight as a Desktop or Mobile App (PWA)

- **Chrome / Edge / Brave (Desktop):** Click the **install icon** in the right side of the address bar (or the in-app **Install Foresight** banner) to launch Foresight in its own standalone app window.
- **Android (Chrome):** Open `https://foresight-nu-tawny.vercel.app` → menu (`⋮`) → **Install app** / **Add to Home screen**.
- **iOS (Safari):** Open in Safari → **Share** button → **Add to Home Screen**.

Offline behavior: The app shell loads offline with a dedicated fallback screen, while `/api/*` responses are never cached by the service worker for security and privacy.

---

## Troubleshooting

| Symptom | What to Do |
| :--- | :--- |
| First login takes 30–60s | Render Free tier is waking from sleep. Wait a moment and retry. |
| LeetCode submission wasn't captured | Refresh the problem tab once after installing the extension; ensure the popup says **Active** (not **Paused** or **Signed out**). |
| Codeforces shows verdict without code | Open that submission's page on Codeforces and click **`Sync code to Foresight ↗`**. |
| Extension shows pending items | Click **Retry ↗** in the popup once online / after the server wakes up. |
| Need to update the extension | Download the latest ZIP, extract over the same folder, go to `chrome://extensions`, and click **↻ Reload** on Foresight Sync. |
| Want to delete your account or data | Use **Settings** inside Foresight or remove connected platform accounts and stored credentials anytime. |
