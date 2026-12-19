# Foresight — Extension Reliability & Capture Test Matrix (Phase 3)

**Test Suites Executed:** `extension/tests/syncExtension.test.ts` (8 tests) + `extension/tests/phase3Reliability.test.ts` (9 tests) + `backend/core/tests/` (verified separately).  
**Environment:** Isolated jsdom + mocked `chrome.storage.local` / `fetch` (synthetic accounts and data). **No submissions were made to live LeetCode or Codeforces.**

| # | Scenario | Verification Type | Expected Behavior | Observed Behavior | Status |
| :-: | :--- | :---: | :--- | :--- | :---: |
| 1 | Accepted submission (`Accepted`) | Automated unit | Captures code + maps verdict → `AC` | Captured code & normalized verdict `AC` | **PASS** |
| 2 | Wrong Answer submission | Automated unit | Captures code + maps verdict → `WA` | Normalized verdict `WA`, preserves `null` vs `0` | **PASS** |
| 3 | Time Limit Exceeded | Automated unit | Maps verdict → `TLE` | Normalized verdict `TLE` | **PASS** |
| 4 | Runtime Error | Automated unit | Maps verdict → `RE` | Normalized verdict `RE` | **PASS** |
| 5 | Compilation Error (`Compile Error` / `Compilation Error`) | Automated unit | Maps both labels → `CE` | Both normalized to `CE` | **PASS** |
| 6 | Run Code without submitting | Automated unit | Ignores `console-run-button`, `"Run"`, `"Run Code"`, & unrelated `Ctrl+Enter` | `onSubmit` called `0` times | **PASS** |
| 7 | Two consecutive submissions | Automated unit | Prior pending observer aborted cleanly; both captures remain independent | New `AbortController` cancels prior wait; separate snapshots emitted | **PASS** |
| 8 | Identical code submitted twice intentionally | Automated unit | Distinct `client_submission_uuid` / `external_submission_id` preserved as 2 records | Both `u-1` (`9001`) and `u-3` (`9002`) kept in queue (`count=2`) | **PASS** |
| 9 | Page refresh after submission (same `external_submission_id`) | Automated unit | Deduplicates identical `(ownerKey, platform, external_submission_id)` | Duplicate `u-2` (`9001`) ignored (`count=1`) | **PASS** |
| 10 | Switching between problems (SPA) | Automated (code + cleanup test) | `ContentLifecycleManager` detaches old listeners, resets transient state, re-attaches on new slug | Listener detach verified (`0` fires after detach); **live LeetCode SPA navigation pending staging test** | **PASS (unit) / Pending live** |
| 11 | Multiple coding tabs | Architecture / Unit | Each tab has independent `ContentLifecycleManager` & queue lock merges writes | `withQueueLock()` prevents lost writes across concurrent enqueues | **PASS (unit) / Pending live** |
| 12 | Offline submission | Automated unit | Enqueues submission locally with backoff; syncs on reconnect | Queued `remaining=1` on network error; synced `1/0` after recovery | **PASS** |
| 13 | Backend temporarily unavailable (`503`) | Automated unit | Keeps session alive; retries with jittered backoff; dead-letters at `MAX_RETRIES=8` | Kept auth on `503`; moved to `deadLetterQueue` at retry #8 | **PASS** |
| 14 | Expired authentication (`401`) | Automated unit | Single-flight refresh mutex rotates token cleanly once | 3 concurrent refreshes issued `1` HTTP call; rotated token saved | **PASS** |
| 15 | Logout with pending submissions | Automated unit | Clears tokens/status; preserves User A's items scoped to User A's `ownerKey` | `pendingCount=0` after logout; User A item kept safely | **PASS** |
| 16 | Login with a different account | Automated unit | User B sees `pendingCount=0`, `failedCount=0`, uploads `0` of User A's items | `0` `sync-capture` calls under User B; switching back restores User A's item | **PASS** |
| 17 | Service worker restart / killed mid-fetch | Automated unit | Recovers from stale `isProcessing=true` lease after 60s; alarm re-registered on wake | Stale lease blocked at `t=30s`, recovered & synced at `t=70s` | **PASS** |
| 18 | Delayed verdict container mount | Automated unit | Polls gently until `[data-e2e-locator="submission-result"]` mounts, then observes | Resolved `Accepted` cleanly after 30ms delayed DOM insert | **PASS** |
| 19 | Stale verdict remaining on screen | Automated unit | Ignores identical `priorVerdictSignature` until verdict/submission ID changes | Returned `null` on stale `Wrong Answer`, captured fresh `TLE` | **PASS** |
| 20 | Editing code before verdict returns | Automated unit | Snapshot captured before judge finishes; edited code does NOT contaminate submission | Final payload retained `int v = 1` despite DOM edit to `int v = 2` | **PASS** |
| 21 | Missing verdict container | Automated unit | Never falls back to `document.body`; returns `null` cleanly | `getVerdictContainer()` returned `null`; `waitForVerdict` returned `null` | **PASS** |
| 22 | Oversized source code (`> 100 KB`) | Automated unit | Throws explicit error instead of silently truncating | Threw `/100 KB/` error cleanly | **PASS** |
| 23 | Paused capture | Automated unit | Skips sync flush while paused; `contentScript` checks pause before starting observer | Returned `{ synced: 0, remaining: 1, failed: 0 }` while paused | **PASS** |
| 24 | Contest lockout | Automated unit + backend | Sets `auto_analyze: false` in extension payload & backend skips analysis | Verified payload `auto_analyze: false` + backend `test_h05` skips DB analysis | **PASS** |
| 25 | Network retry following successful server save | Automated unit + backend | Same `client_submission_uuid` retried idempotently; backend returns `duplicate: true` | Extension reuses `client_submission_uuid`; backend idempotency covered by `test_sync_and_evolution.py` | **PASS** |

## Separate Live Platform Verification Status
**NOT executed** (per strict restriction — no submissions sent to real coding platforms without explicit authorization):
- Real `leetcode.com` live DOM submission flow after latest LeetCode UI updates
- Real multi-tab Chrome browser window testing against deployed HTTPS Render backend
- Real Chrome Web Store / unpacked `foresight-sync-v0.2.0-prod.zip` visual popup check
