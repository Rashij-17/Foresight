# Foresight — Platform Integration Feasibility & Risk Analysis

> **Core Rule:** Do not invent APIs, scrape behind anti-bot protections, collect third-party passwords, or request private browser session cookies. Every platform integration is built as an independent adapter implementing `BasePlatformAdapter`.

---

## 1. Verified Facts vs. Design Proposals & Assumptions

### 1.1 Codeforces (`https://codeforces.com/api/`) — **Primary MVP Platform**

| Capability | Status | Verified Details |
| :--- | :--- | :--- |
| **`user.info`** | **Verified (Official API)** | Publicly accessible (`?handles=handle1;handle2`). Returns handle, current/max rating, rank, registration time, contribution, etc. |
| **`user.rating`** | **Verified (Official API)** | Publicly accessible (`?handle=...`). Returns full contest rating change history (`contestId`, `contestName`, `rank`, `oldRating`, `newRating`, timestamp). |
| **`problemset.problems`** | **Verified (Official API)** | Publicly accessible. Returns `problems` (`contestId`, `index`, `name`, `type`, `rating`, `tags`) and `problemStatistics` (`solvedCount`). Does **not** return full problem statement HTML/text. |
| **`user.status`** (Metadata) | **Verified (Official API)** | Publicly accessible (`?handle=...&from=1&count=N`). Returns submission metadata: `id`, `contestId`, `creationTimeSeconds`, `problem`, `programmingLanguage`, `verdict`, `testset`, `passedTestCount`, `timeConsumedMillis`, `memoryConsumedBytes`. |
| **`user.status` with `includeSources=true`** | **Verified (Authorized Official API)** | Official Codeforces API supports `includeSources=true` when the request is signed using `apiKey`, `time`, `rand` + SHA-512 `apiSig` generated from the user's Codeforces API Key and Secret. **Constraint:** Codeforces restricts source retrieval to the **API key owner's own submissions**, returning `sourceCode` / `sourceBase64` in the JSON payload. |
| **Rate Limits** | **Verified (Official Docs / Practice)** | Codeforces enforces strict rate limiting (returning `"status": "FAILED"`, `"comment": "Call limit exceeded"` on bursts; widely enforced ~1 req/2 sec ceiling). Foresight will pace outbound calls at **>= 2.1 seconds per request** with exponential backoff. |

> **Engineering Decision for Codeforces:**
> - **Handle-only mode (Zero Credentials):** Syncs `user.info`, `user.rating`, `user.status` (metadata), and `problemset.problems`. Users can attach/paste/upload C++ files for any submission.
> - **Authorized API Key mode (Optional, Opt-In):** Users who generate a read-only Codeforces API Key & Secret from `codeforces.com/settings/api` and consent to encrypted storage can sync their own `sourceBase64`/`sourceCode` directly via `includeSources=true`.

### 1.2 Other Target Platforms (Phases 3 Manual Import & Phase 14–15 Adapters)

| Platform | Official Public Submission API? | Source Code Access? | Verified Reality / Constraints | Foresight Strategy |
| :--- | :--- | :--- | :--- | :--- |
| **AtCoder** | Partial (No formal REST portal; static JSON endpoints exist for standings/history) | No official user source API | Community standard `kenkoooo/AtCoderProblems` open-source dataset/API exposes problem difficulty models and public submission metadata. | **Phase 3:** Manual/file import. **Phase 14:** Optional AtCoderProblems metadata adapter (respecting rate limits & attribution) + manual/extension code attach. |
| **LeetCode** | **No** official public API | Internal GraphQL requires `LEETCODE_SESSION` + `csrftoken` cookies; protected by Cloudflare | Unofficial GraphQL queries change without notice; server-side cookie collection violates Foresight's privacy/security rules. | **Phase 3:** First-class Manual/File/CSV/URL-slug import. **Phase 15:** User-side browser extension capturing code locally on user action. |
| **CodeChef** | **No** active official API | Legacy v1 developer API deprecated/offline | Third-party tools rely on brittle HTML scraping. | **Phase 3:** Manual/File/CSV import. **Phase 15:** Browser extension capture. |
| **GeeksforGeeks** | **No** official public API | None; protected by Cloudflare / frequent DOM shifts | No supported API for profile stats or code. | **Phase 3:** Manual/File/CSV import. **Phase 15:** Browser extension capture. |
| **HackerRank** | **Enterprise-only** (HackerRank for Work API v3 for recruiters) | No personal practice API | Work API requires paid corporate account and only exposes candidate assessments. | **Phase 3:** Manual/File/CSV import. **Phase 15:** Browser extension capture. |

---

## 2. Independent Platform Adapter Architecture

```mermaid
flowchart LR
    Core["Foresight Submission Collector & Normalizer"] --> Interface["BasePlatformAdapter (Abstract Interface)"]
    Interface --> CF["CodeforcesAdapter<br/>(Phase 3: Official REST + Optional apiSig)"]
    Interface --> Manual["Manual / File / CSV / URL Adapter<br/>(Phase 3: All Platforms)"]
    Interface --> AC["AtCoderAdapter<br/>(Phase 14: Public/Community Metadata)"]
    Interface --> Ext["BrowserExtensionAdapter<br/>(Phase 15: User-Side Authorized Capture)"]
```

Each adapter implements a standardized contract:
- `fetch_profile(handle) -> NormalizedProfile`
- `fetch_submissions(handle, cursor, include_sources=False) -> list[NormalizedSubmission]`
- `fetch_problems(cursor) -> list[NormalizedProblem]`
- `capabilities() -> AdapterCapabilities` (explicit flags: `supports_auto_sync`, `supports_source_code`, `requires_api_key`, `rate_limit_seconds`).

---

## 3. Authorized Fallback Import Channels (Module B)

Whenever automatic source retrieval is unavailable or declined by the user, Foresight provides five compliant ingestion paths:
1. **Interactive Submission Form:** Paste C++ source code, select platform, verdict, runtime/memory (optional—stays `NULL` if omitted), tags, and problem difficulty/URL.
2. **Source File Upload:** Upload `.cpp`, `.cc`, `.h` files (`<= 100 KB`) directly and attach to an existing synced Codeforces submission or new record.
3. **CSV / JSON Bulk Import:** Structured import template with validation, preview, and duplicate skipping.
4. **Problem URL Metadata Extraction (Non-Bypass):** Parses structured identifiers from pasted URLs (e.g., `codeforces.com/contest/1900/problem/A` -> `1900A`, `leetcode.com/problems/two-sum/` -> slug `two-sum`) without scraping gated HTML.
5. **User-Authorized Data Export Import:** Accepts JSON exports generated by the user from their own tools/extensions.

---

## 4. Technical Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
| :--- | :---: | :---: | :--- |
| **Codeforces API `Call limit exceeded` or outage** | Medium | Medium | Enforce global `>= 2.1s` pacing, cache `problemset.problems` locally (refresh daily), incremental sync via `from`/last ID, exponential backoff, manual import never blocked. |
| **Users decline sharing CF API Key/Secret** | High | Low–Medium | Keep API key strictly optional; metadata sync works without keys, and users can paste/upload `.cpp` files onto synced submissions in one click. |
| **Copyright / ToS risk from storing full problem statements** | Medium | High | Store only metadata (title, canonical URL, tags, difficulty, user-authored notes/constraints summary)—never bulk-scrape copyrighted problem text. |
| **Python 3.14 wheel compatibility lag** (verified local Python is `3.14.0`) | Medium | Medium | Test `tree-sitter`, `scikit-learn`, `numpy`, `pandas` wheel availability at Phase 1 start; use Python `3.12`/`3.13` virtual environment if any core C-extension lacks 3.14 wheels. |
| **Static analyzers (`cppcheck`, `clang`) missing in deployment container or user PC** | Medium | Medium | Graceful capability detection (`shutil.which`): Tree-sitter + custom DSA rules always run in pure Python/wheels; Cppcheck & Clang Static Analyzer enrich diagnostics when installed and fall back cleanly when absent. |
