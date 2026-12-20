# Foresight Sync — Chrome Extension Installation Guide

Install **Foresight Sync (v0.3.0)** in under 2 minutes to automatically capture your **LeetCode** and **Codeforces** source code & submissions and analyze recurring programming mistakes on **[Foresight](https://foresight-nu-tawny.vercel.app)**.

> **Works on:** Google Chrome, Microsoft Edge, Brave, Arc, and other Chromium-based browsers (Manifest V3).  
> **Privacy:** Only captures submissions on LeetCode and Codeforces when you are signed in and capture is active. Never collects unrelated browsing history, passwords, or third-party session cookies.

---

## Step 1 — Download the Extension

Download the latest packaged build (**v0.2.0**, ~41 KB) using either direct link:

- **Direct download (Vercel):** [foresight-sync-v0.2.0-prod.zip](https://foresight-nu-tawny.vercel.app/downloads/foresight-sync-v0.2.0-prod.zip)
- **Direct download (GitHub):** [foresight-sync-v0.2.0-prod.zip](https://github.com/Rashij-17/Foresight/raw/main/foresight-sync-v0.2.0-prod.zip)

*(Or if you received `foresight-sync-v0.2.0-prod.zip` directly, use that file.)*

---

## Step 2 — Unzip to a Permanent Folder

1. Right-click **`foresight-sync-v0.2.0-prod.zip`** → **Extract All…** (Windows) or double-click to unzip (macOS).
2. Move the extracted folder somewhere permanent (for example, `Documents\Foresight-Extension`).
   - **Important:** Do **not** delete or move this folder after installing — Chrome loads the extension directly from it.
3. Confirm the folder contains **`manifest.json`**, **`background.js`**, **`content.js`**, **`icons/`**, and **`src/`** right at the top level.

---

## Step 3 — Load the Extension in Your Browser

### Google Chrome
1. Open a new tab and go to: **`chrome://extensions`**
2. Toggle **Developer mode** **ON** (top-right corner).
3. Click **Load unpacked** (top-left).
4. Select the extracted folder (the one containing `manifest.json`).
5. Pin **Foresight Sync** (coral keycap icon) from the puzzle-piece Extensions menu in your toolbar.

*(On **Microsoft Edge**, open `edge://extensions` and turn on Developer mode in the left sidebar. On **Brave**, open `brave://extensions`.)*

---

## Step 4 — Sign In & Start Syncing

1. First create your free account on **[https://foresight-nu-tawny.vercel.app](https://foresight-nu-tawny.vercel.app)** (if you don't already have one).
2. Click the **Foresight coral keycap icon** in your browser toolbar.
3. Keep the **Backend URL** set to:
   ```
   https://foresight-8st1.onrender.com
   ```
4. Sign in with your Foresight username/email and password.
5. **LeetCode:** Open any problem on **[leetcode.com/problems](https://leetcode.com/problemset/)** and click **Submit** (*Run Code* is ignored automatically).
6. **Codeforces (full source code!):**
   - **New submissions:** Submit directly on any Codeforces **Submit** or **Problem** page — the extension saves your source code before reload and syncs it automatically once judging finishes on the status page.
   - **Past submissions:** Open any of your own submission pages (`codeforces.com/contest/<id>/submission/<subId>` or `.../problemset/submission/<id>/<subId>`) and click **`Sync code to Foresight ↗`** right above the code block. It attaches source code straight onto existing metadata-only rows with **no duplicates**!
7. Within seconds, your submission and AST mistake analysis appear under **Submissions** on [Foresight](https://foresight-nu-tawny.vercel.app/submissions).

---

## Useful Controls in the Extension Popup

- **Pause / Resume:** Temporarily stop automatic capture anytime.
- **Pending / Failed count:** Shows queued submissions if you lose internet or the free-tier server is waking up.
- **Retry ↗:** Manually flush queued or failed submissions.
- **Open app ↗:** Jumps straight to your Foresight dashboard.
- **Sign out:** Safely clears your session while keeping any unsynced items isolated per account.

---

## Troubleshooting

- **"Server is waking up" / slow first login (~30–60s):** Foresight's free-tier API sleeps after 15 minutes of inactivity. Wait up to a minute and click **Retry ↗** — queued submissions are never lost.
- **Submissions not captured on LeetCode:** Refresh the LeetCode problem tab once after installing the extension, and make sure the popup badge does not say **Paused** (`II`) or **Signed out**.
- **Want to update later:** Download the newest ZIP, unzip it **over the same folder**, go to `chrome://extensions`, and click the **↻ Reload** button on Foresight Sync.
- **Want to uninstall:** Go to `chrome://extensions` → click **Remove** on Foresight Sync.
