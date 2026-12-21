import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  History,
  KeyRound,
  Link2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import {
  connectPlatformAccount,
  deletePlatformAccount,
  fetchLeetCodeHistoryStatus,
  importLeetCodeHistoryFile,
  importLeetCodeHistoryText,
  listPlatformAccounts,
  syncLeetCodePublicRecent,
  syncPlatformAccount,
  type LeetCodeHistoryImportSummary,
  type LeetCodeHistoryStatusResponse,
} from "../api/platforms";
import { importCsvFile, importCsvText } from "../api/submissions";
import { ExtensionDownloadSection } from "./ExtensionDownloadSection";
import type {
  BatchImportSummary,
  PlatformAccount,
  PlatformId,
  SyncSummary,
} from "../types/submissions";

const PLATFORM_LABELS: Record<PlatformId, string> = {
  codeforces: "Codeforces (Official REST API)",
  leetcode: "LeetCode (Authorized Manual / CSV Import)",
  geeksforgeeks: "GeeksforGeeks (Authorized Manual / CSV Import)",
  atcoder: "AtCoder (Manual / CSV Import)",
  codechef: "CodeChef (Manual / CSV Import)",
  hackerrank: "HackerRank (Manual / CSV Import)",
  other: "Other Platform",
};

function getProfileUrl(platform: PlatformId, handle: string): string | null {
  switch (platform) {
    case "codeforces":
      return `https://codeforces.com/profile/${handle}`;
    case "leetcode":
      return `https://leetcode.com/u/${handle}/`;
    case "geeksforgeeks":
      return `https://www.geeksforgeeks.org/user/${handle}/`;
    case "atcoder":
      return `https://atcoder.jp/users/${handle}`;
    case "codechef":
      return `https://www.codechef.com/users/${handle}`;
    case "hackerrank":
      return `https://www.hackerrank.com/profile/${handle}`;
    default:
      return null;
  }
}

const SAMPLE_MULTIPLATFORM_CSV = `platform,problem_id,problem_title,difficulty,tags,language,verdict,runtime_ms,memory_kb,passed_test_count,submitted_at
leetcode,two-sum,Two Sum,1000,"arrays,hashing",cpp,AC,4,10240,57,2026-12-17T10:00:00Z
geeksforgeeks,kadanes-algorithm-1587115620,Kadane's Algorithm,1200,"arrays,dp",cpp,WA,,,101,2026-12-17T10:15:00Z`;

const SAMPLE_LEETCODE_HISTORY_JSON = JSON.stringify(
  {
    problems: [
      {
        numeric_id: "1",
        slug: "two-sum",
        title: "Two Sum",
        difficulty: "Easy",
        topicTags: ["Array", "Hash Table"],
        status: "solved",
        language: "cpp",
      },
      {
        numeric_id: "146",
        slug: "lru-cache",
        title: "LRU Cache",
        difficulty: "Medium",
        topicTags: ["Hash Table", "Linked List"],
        status: "solved",
      },
      {
        numeric_id: "295",
        slug: "find-median-from-data-stream",
        title: "Find Median from Data Stream",
        difficulty: "Hard",
        topicTags: ["Two Pointers", "Heap (Priority Queue)"],
        status: "solved",
      },
    ],
  },
  null,
  2
);

interface IntegrationsViewProps {
  onAddSubmissionForPlatform?: (platform: PlatformId) => void;
}

export function IntegrationsView({ onAddSubmissionForPlatform }: IntegrationsViewProps) {
  const [accounts, setAccounts] = useState<PlatformAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [platform, setPlatform] = useState<PlatformId>("codeforces");
  const [handle, setHandle] = useState("");
  const [includeSourcesConsent, setIncludeSourcesConsent] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [connecting, setConnecting] = useState(false);

  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [syncResult, setSyncResult] = useState<SyncSummary | null>(null);

  const [csvText, setCsvText] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);
  const [csvSummary, setCsvSummary] = useState<BatchImportSummary | null>(null);

  // LeetCode historical import & sync state
  const [lcStatus, setLcStatus] = useState<LeetCodeHistoryStatusResponse | null>(null);
  const [lcFile, setLcFile] = useState<File | null>(null);
  const [lcText, setLcText] = useState("");
  const [lcFormat, setLcFormat] = useState<"json" | "csv">("json");
  const [lcImporting, setLcImporting] = useState(false);
  const [lcProgressPct, setLcProgressPct] = useState(0);
  const [lcSyncingRecent, setLcSyncingRecent] = useState(false);
  const [lcSummary, setLcSummary] = useState<LeetCodeHistoryImportSummary | null>(null);
  const [lcLastFailedInput, setLcLastFailedInput] = useState<{
    file: File | null;
    text: string;
    format: "json" | "csv";
  } | null>(null);

  const loadLcStatus = useCallback(async () => {
    try {
      const status = await fetchLeetCodeHistoryStatus();
      setLcStatus(status);
    } catch {
      // Non-fatal; accounts list still loads
    }
  }, []);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data] = await Promise.all([listPlatformAccounts(), loadLcStatus()]);
      setAccounts(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load platform integrations.");
    } finally {
      setLoading(false);
    }
  }, [loadLcStatus]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  async function handleConnect(event: FormEvent) {
    event.preventDefault();
    setConnecting(true);
    setError(null);
    setSyncResult(null);

    try {
      const created = await connectPlatformAccount({
        platform,
        handle,
        include_sources_consent: platform === "codeforces" ? includeSourcesConsent : false,
        api_key: platform === "codeforces" && includeSourcesConsent ? apiKey : undefined,
        api_secret: platform === "codeforces" && includeSourcesConsent ? apiSecret : undefined,
      });
      setAccounts((prev) => [...prev, created]);
      setHandle("");
      setApiKey("");
      setApiSecret("");
      setIncludeSourcesConsent(false);
      if (created.platform === "leetcode") {
        void loadLcStatus();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect platform handle.");
    } finally {
      setConnecting(false);
    }
  }

  async function handleSync(account: PlatformAccount) {
    setSyncingId(account.id);
    setError(null);
    setSyncResult(null);
    try {
      const res = await syncPlatformAccount(account.id, {
        count: 50,
        include_sources: account.include_sources_consent && account.has_api_credentials,
      });
      setAccounts((prev) => prev.map((a) => (a.id === account.id ? res.account : a)));
      setSyncResult(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Codeforces sync failed.");
    } finally {
      setSyncingId(null);
    }
  }

  async function handleDelete(acc: PlatformAccount) {
    setError(null);
    try {
      await deletePlatformAccount(acc.id);
      setAccounts((prev) => prev.filter((a) => a.id !== acc.id));
      if (acc.platform === "leetcode") {
        void loadLcStatus();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disconnect account.");
    }
  }

  async function runLeetCodeHistoryImport(input: {
    file: File | null;
    text: string;
    format: "json" | "csv";
  }) {
    if (!input.file && !input.text.trim()) return;
    setLcImporting(true);
    setLcProgressPct(20);
    setError(null);
    setLcSummary(null);
    const timer = window.setInterval(() => {
      setLcProgressPct((prev) => (prev < 82 ? prev + 14 : prev));
    }, 240);
    try {
      const lcAcc = accounts.find((a) => a.platform === "leetcode");
      const res = input.file
        ? await importLeetCodeHistoryFile(input.file, { handle: lcAcc?.handle })
        : await importLeetCodeHistoryText(input.text, input.format, {
            handle: lcAcc?.handle,
          });
      setLcProgressPct(100);
      setLcSummary(res.summary);
      setLcLastFailedInput(null);
      if (res.account) {
        setAccounts((prev) => {
          const exists = prev.some((a) => a.id === res.account!.id);
          return exists
            ? prev.map((a) => (a.id === res.account!.id ? res.account! : a))
            : [...prev, res.account!];
        });
      }
      if (res.summary.imported_problems_count > 0) {
        setLcFile(null);
        setLcText("");
      }
      await loadLcStatus();
    } catch (err) {
      setLcProgressPct(0);
      setLcLastFailedInput(input);
      setError(
        err instanceof Error
          ? err.message
          : "LeetCode historical import failed. Check file format and retry."
      );
    } finally {
      window.clearInterval(timer);
      setLcImporting(false);
    }
  }

  async function handleLeetCodeImportSubmit(event: FormEvent) {
    event.preventDefault();
    await runLeetCodeHistoryImport({
      file: lcFile,
      text: lcText,
      format: lcFormat,
    });
  }

  async function handleLeetCodeSyncRecent(account: PlatformAccount) {
    setLcSyncingRecent(true);
    setError(null);
    setLcSummary(null);
    try {
      const res = await syncLeetCodePublicRecent(account.id);
      setLcSummary(res.summary);
      setAccounts((prev) => prev.map((a) => (a.id === account.id ? res.account : a)));
      await loadLcStatus();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Public LeetCode recent sync failed. Use the Chrome extension or upload JSON/CSV."
      );
    } finally {
      setLcSyncingRecent(false);
    }
  }

  async function handleCsvImport(event: FormEvent) {
    event.preventDefault();
    if (!csvFile && !csvText.trim()) return;
    setImportingCsv(true);
    setError(null);
    setCsvSummary(null);
    try {
      const res = csvFile ? await importCsvFile(csvFile) : await importCsvText(csvText);
      setCsvSummary(res);
      if (res.created_count > 0) {
        setCsvText("");
        setCsvFile(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "CSV import failed.");
    } finally {
      setImportingCsv(false);
    }
  }

  return (
    <div className="space-y-6 aurora-enter">
      {error && (
        <div
          role="alert"
          className="aurora-enter rounded-xl border p-3.5 flex items-start gap-2.5 text-xs"
          style={{
            borderColor: "var(--color-error-border)",
            backgroundColor: "var(--color-error-soft)",
            color: "var(--color-error)",
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {syncResult && (
        <div
          className="aurora-enter rounded-xl border p-3.5 flex items-start gap-2.5 text-xs"
          style={{
            borderColor: "rgba(175, 201, 153, 0.32)",
            backgroundColor: "rgba(175, 201, 153, 0.08)",
            color: "var(--color-success)",
          }}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Synced <strong>{syncResult.handle}</strong>: fetched {syncResult.fetched_count}, added{" "}
            {syncResult.created_count} new submissions, skipped {syncResult.skipped_duplicates}{" "}
            duplicates ({syncResult.rating_entries} contest rating entries
            {syncResult.used_include_sources
              ? `, ${syncResult.sources_attached} source attachments`
              : ""}
            ).
          </span>
        </div>
      )}

      {/* Browser Extension Download & Setup */}
      <ExtensionDownloadSection />

      {/* Connect Platform Handle */}
      <section className="aurora-card p-6 space-y-4">
        <div>
          <h2 className="font-display text-sm font-semibold">Connect Coding Platform</h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
            Foresight never asks for third-party passwords or browser session cookies.
          </p>
        </div>

        <form onSubmit={(e) => void handleConnect(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="plat-select" className="block text-xs font-medium">
                Platform
              </label>
              <select
                id="plat-select"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as PlatformId)}
                className="aurora-input w-full px-3.5 py-2.5 text-sm"
              >
                {Object.entries(PLATFORM_LABELS).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="plat-handle" className="block text-xs font-medium">
                Handle / Username
              </label>
              <input
                id="plat-handle"
                type="text"
                required
                placeholder="e.g. username or full profile URL (CF / LeetCode / GfG)"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                className="aurora-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          {platform !== "codeforces" && (
            <p
              className="aurora-elevated text-xs p-3.5 leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              <strong style={{ color: "var(--text-primary)" }}>{PLATFORM_LABELS[platform]}:</strong>{" "}
              This platform does not provide an official public submission/source API. Linking your
              handle tracks your profile cleanly, and you can import submissions via URL/file paste
              or CSV without sharing passwords or browser cookies.
            </p>
          )}

          {platform === "codeforces" && (
            <div className="aurora-elevated p-4 space-y-3">
              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSourcesConsent}
                  onChange={(e) => setIncludeSourcesConsent(e.target.checked)}
                  className="mt-0.5 accent-[#FF7753]"
                />
                <span className="leading-relaxed">
                  Optional: Enable authorized <code>includeSources=true</code> with my own
                  Codeforces API Key &amp; Secret (encrypted at rest). Leave unchecked to sync
                  metadata only and paste/upload C++ code manually.
                </span>
              </label>

              {includeSourcesConsent && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label htmlFor="cf-api-key" className="block text-xs font-medium">
                      Codeforces API Key
                    </label>
                    <input
                      id="cf-api-key"
                      type="text"
                      required
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      className="aurora-input w-full px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="cf-api-secret" className="block text-xs font-medium">
                      Codeforces API Secret
                    </label>
                    <input
                      id="cf-api-secret"
                      type="password"
                      required
                      value={apiSecret}
                      onChange={(e) => setApiSecret(e.target.value)}
                      className="aurora-input w-full px-3 py-2 text-xs font-mono"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={connecting}
            className="aurora-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-60"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{connecting ? "Connecting..." : "Connect Handle"}</span>
          </button>
        </form>
      </section>

      {/* Connected Accounts List */}
      <section className="aurora-card p-6 space-y-4">
        <h2 className="font-display text-sm font-semibold">Connected Accounts</h2>

        {loading ? (
          <div className="space-y-2.5">
            <div className="aurora-skeleton h-16 w-full" />
            <div className="aurora-skeleton h-16 w-full" />
          </div>
        ) : accounts.length === 0 ? (
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            No platform accounts connected yet. Add a Codeforces handle above or import submissions
            via CSV/manual entry.
          </p>
        ) : (
          <div className="space-y-3">
            {accounts.map((acc) => {
              const profileUrl = getProfileUrl(acc.platform, acc.handle);
              return (
                <div
                  key={acc.id}
                  className="aurora-elevated p-4 flex flex-wrap items-center justify-between gap-3 transition-colors duration-150 hover:border-[#FFC3A0]/40"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="text-xs font-semibold uppercase"
                        style={{ color: "var(--accent-primary)" }}
                      >
                        {acc.platform}
                      </span>
                      <span className="font-display text-sm font-semibold">{acc.handle}</span>
                      {profileUrl && (
                        <a
                          href={profileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] hover:underline"
                          style={{ color: "var(--color-info)" }}
                        >
                          <span>Profile</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {acc.has_api_credentials && (
                        <span
                          className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full"
                          style={{
                            backgroundColor: "var(--accent-soft)",
                            color: "var(--accent-primary)",
                          }}
                        >
                          <KeyRound className="w-3 h-3" />
                          Authorized Sources
                        </span>
                      )}
                    </div>
                    <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      Status:{" "}
                      <span className="uppercase font-mono text-[11px]">
                        {acc.sync_status === "idle"
                          ? "Ready — click Sync Codeforces"
                          : acc.sync_status === "manual_only"
                            ? "Linked (Extension / JSON / CSV Import)"
                            : acc.sync_status === "partial"
                              ? "Partial History"
                              : acc.sync_status}
                      </span>
                      {acc.profile_metadata?.rating != null &&
                        ` • Rating: ${acc.profile_metadata.rating} (${acc.profile_metadata.rank ?? ""})`}
                      {acc.profile_metadata?.leetcode_total_solved != null &&
                        ` • LeetCode total: ${acc.profile_metadata.leetcode_total_solved} solved`}
                      {acc.last_error && ` • Error: ${acc.last_error}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {acc.platform === "codeforces" ? (
                      <button
                        type="button"
                        disabled={syncingId === acc.id}
                        onClick={() => void handleSync(acc)}
                        className="aurora-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingId === acc.id ? "animate-spin" : ""}`}
                        />
                        <span>{syncingId === acc.id ? "Syncing..." : "Sync Codeforces"}</span>
                      </button>
                    ) : acc.platform === "leetcode" ? (
                      <button
                        type="button"
                        disabled={lcSyncingRecent}
                        onClick={() => void handleLeetCodeSyncRecent(acc)}
                        className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${lcSyncingRecent ? "animate-spin" : ""}`}
                        />
                        <span>{lcSyncingRecent ? "Syncing..." : "Sync Now (Recent 20)"}</span>
                      </button>
                    ) : (
                      onAddSubmissionForPlatform && (
                        <button
                          type="button"
                          onClick={() => onAddSubmissionForPlatform(acc.platform)}
                          className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                        >
                          <FilePlus2
                            className="w-3.5 h-3.5"
                            style={{ color: "var(--accent-primary)" }}
                          />
                          <span>Add Submission</span>
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDelete(acc)}
                      aria-label={`Disconnect ${acc.handle}`}
                      className="aurora-btn-secondary p-2 text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* LeetCode Historical Progress Import & Sync */}
      <section className="aurora-card p-6 space-y-5" aria-label="LeetCode Historical Progress Import">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <History className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
              <h2 className="font-display text-sm font-semibold">
                LeetCode Historical Progress
              </h2>
              <span
                className="px-2 py-0.5 rounded-full border text-[10px] font-mono uppercase"
                style={{
                  borderColor: lcStatus?.connected
                    ? lcStatus.history_completeness === "complete"
                      ? "var(--color-success-border)"
                      : "var(--color-warning-border)"
                    : "var(--border-subtle)",
                  color: lcStatus?.connected
                    ? lcStatus.history_completeness === "complete"
                      ? "var(--color-success)"
                      : "var(--color-warning)"
                    : "var(--text-muted)",
                }}
              >
                {lcStatus?.connected
                  ? lcStatus.history_completeness === "complete"
                    ? "Connected · Synced"
                    : lcStatus.history_completeness === "partial"
                      ? "Connected · Partial History"
                      : "Connected"
                  : "Disconnected"}
              </span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Import your previously solved LeetCode problems into the Knowledge Map in one step.
              Use the <strong>Foresight Sync extension</strong> (one click from a signed-in LeetCode
              tab) or upload a bulk JSON / CSV export below.
            </p>
          </div>

          <div
            className="inline-flex items-center gap-1.5 text-[11px]"
            style={{ color: "var(--text-muted)" }}
          >
            <ShieldCheck className="w-3.5 h-3.5" style={{ color: "var(--color-success)" }} />
            <span>No passwords or session cookies sent</span>
          </div>
        </div>

        {/* Live Import Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="aurora-elevated p-3">
            <div style={{ color: "var(--text-secondary)" }}>Problems Imported</div>
            <div className="font-display text-lg font-bold mt-0.5">
              {lcStatus?.imported_solved_count ?? 0}
            </div>
          </div>
          <div className="aurora-elevated p-3">
            <div style={{ color: "var(--text-secondary)" }}>Topics Covered</div>
            <div className="font-display text-lg font-bold mt-0.5">
              {lcStatus?.imported_topics_count ?? 0}
            </div>
          </div>
          <div className="aurora-elevated p-3">
            <div style={{ color: "var(--text-secondary)" }}>Reconciled w/ Ext</div>
            <div className="font-display text-lg font-bold mt-0.5">
              {lcStatus?.reconciled_count ?? 0}
            </div>
          </div>
          <div className="aurora-elevated p-3">
            <div style={{ color: "var(--text-secondary)" }}>Last Synced</div>
            <div className="font-mono text-[11px] mt-1">
              {lcStatus?.last_synced_at
                ? new Date(lcStatus.last_synced_at).toLocaleString()
                : "Never"}
            </div>
          </div>
        </div>

        {lcStatus?.source_note && (
          <p
            className="aurora-elevated px-3.5 py-2.5 text-[11px] leading-relaxed"
            style={{ color: "var(--color-warning)" }}
          >
            {lcStatus.source_note}
          </p>
        )}

        {lcSummary && (
          <div
            className="aurora-enter rounded-xl border p-3.5 flex items-start gap-2.5 text-xs"
            style={{
              borderColor:
                lcSummary.history_completeness === "complete"
                  ? "var(--color-success-border)"
                  : "var(--color-warning-border)",
              backgroundColor:
                lcSummary.history_completeness === "complete"
                  ? "var(--color-success-soft)"
                  : "var(--color-warning-soft)",
              color:
                lcSummary.history_completeness === "complete"
                  ? "var(--color-success)"
                  : "var(--color-warning)",
            }}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div>{lcSummary.message}</div>
              <div className="text-[11px] opacity-90">
                Created: {lcSummary.created_problems_count} • Updated:{" "}
                {lcSummary.updated_problems_count} • Duplicates skipped:{" "}
                {lcSummary.skipped_duplicates}
                {lcSummary.untagged_problems_count > 0
                  ? ` • Missing tags: ${lcSummary.untagged_problems_count}`
                  : ""}
                {lcSummary.missing_dates_count > 0
                  ? ` • Missing dates: ${lcSummary.missing_dates_count}`
                  : ""}
                {lcSummary.error_count > 0 ? ` • Errors: ${lcSummary.error_count}` : ""}
              </div>
            </div>
          </div>
        )}

        {/* Import Progress Bar */}
        {lcImporting && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]" style={{ color: "var(--text-secondary)" }}>
              <span>Validating &amp; importing LeetCode history...</span>
              <span className="font-mono">{lcProgressPct}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#242322] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${lcProgressPct}%`, backgroundColor: "var(--accent-orange)" }}
              />
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleLeetCodeImportSubmit(e)} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="file"
                accept=".json,.csv,application/json,text/csv"
                aria-label="Upload LeetCode JSON or CSV history file"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setLcFile(f);
                  if (f?.name.toLowerCase().endsWith(".csv")) setLcFormat("csv");
                  else if (f) setLcFormat("json");
                }}
                className="text-xs"
              />
              {!lcFile && (
                <select
                  value={lcFormat}
                  onChange={(e) => setLcFormat(e.target.value as "json" | "csv")}
                  aria-label="Paste format"
                  className="aurora-input px-2.5 py-1.5 text-xs"
                >
                  <option value="json">JSON</option>
                  <option value="csv">CSV</option>
                </select>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setLcFile(null);
                setLcFormat("json");
                setLcText(SAMPLE_LEETCODE_HISTORY_JSON);
              }}
              className="aurora-btn-secondary px-3 py-1.5 text-xs font-medium"
            >
              Load Sample LeetCode JSON
            </button>
          </div>

          {!lcFile && (
            <textarea
              rows={5}
              value={lcText}
              onChange={(e) => setLcText(e.target.value)}
              placeholder='Paste LeetCode problemsetQuestionList JSON, /api/problems/all/ stat_status_pairs JSON, or CSV rows...'
              className="aurora-input w-full p-3.5 text-xs font-mono"
            />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={lcImporting || (!lcFile && !lcText.trim())}
              className="aurora-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{lcImporting ? "Importing..." : "Import Previous Progress"}</span>
            </button>

            {lcLastFailedInput && !lcImporting && (
              <button
                type="button"
                onClick={() => void runLeetCodeHistoryImport(lcLastFailedInput)}
                className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                style={{ color: "var(--color-warning)" }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry Failed Import</span>
              </button>
            )}
          </div>
        </form>
      </section>

      {/* CSV Bulk Import */}
      <section className="aurora-card p-6 space-y-4">
        <div>
          <h2 className="font-display text-sm font-semibold">CSV Bulk Import</h2>
          <p className="text-xs mt-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Columns:{" "}
            <code>
              platform,problem_id,problem_title,difficulty,tags,language,verdict,runtime_ms,memory_kb,passed_test_count,submitted_at
            </code>
          </p>
        </div>

        <form onSubmit={(e) => void handleCsvImport(e)} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)}
              className="text-xs"
            />
            <button
              type="button"
              onClick={() => {
                setCsvFile(null);
                setCsvText(SAMPLE_MULTIPLATFORM_CSV);
              }}
              className="aurora-btn-secondary px-3 py-1.5 text-xs font-medium"
            >
              Load Sample LeetCode / GfG CSV
            </button>
          </div>
          {!csvFile && (
            <textarea
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="platform,problem_id,problem_title,difficulty,tags,language,verdict,runtime_ms,memory_kb,passed_test_count,submitted_at"
              className="aurora-input w-full p-3.5 text-xs font-mono"
            />
          )}
          <button
            type="submit"
            disabled={importingCsv || (!csvFile && !csvText.trim())}
            className="aurora-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-60"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{importingCsv ? "Importing..." : "Import CSV Rows"}</span>
          </button>
        </form>

        {csvSummary && (
          <p className="text-xs" style={{ color: "var(--color-success)" }}>
            Imported {csvSummary.created_count} submissions, skipped {csvSummary.skipped_duplicates}{" "}
            duplicates, errors: {csvSummary.error_count}.
          </p>
        )}
      </section>
    </div>
  );
}
