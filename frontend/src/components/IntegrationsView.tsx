import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  KeyRound,
  Link2,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import {
  connectPlatformAccount,
  deletePlatformAccount,
  listPlatformAccounts,
  syncPlatformAccount,
} from "../api/platforms";
import { importCsvFile, importCsvText } from "../api/submissions";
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

interface IntegrationsViewProps {
  onAddSubmissionForPlatform?: (platform: PlatformId) => void;
}

export function IntegrationsView({ onAddSubmissionForPlatform }: IntegrationsViewProps) {
  const [accounts, setAccounts] = useState<PlatformAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Connect account form state
  const [platform, setPlatform] = useState<PlatformId>("codeforces");
  const [handle, setHandle] = useState("");
  const [includeSourcesConsent, setIncludeSourcesConsent] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [connecting, setConnecting] = useState(false);

  // Sync state
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [syncResult, setSyncResult] = useState<SyncSummary | null>(null);

  // CSV bulk import state
  const [csvText, setCsvText] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);
  const [csvSummary, setCsvSummary] = useState<BatchImportSummary | null>(null);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listPlatformAccounts();
      setAccounts(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load platform integrations.");
    } finally {
      setLoading(false);
    }
  }, []);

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

  async function handleDelete(id: number) {
    setError(null);
    try {
      await deletePlatformAccount(id);
      setAccounts((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disconnect account.");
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
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 flex items-start gap-2 text-xs text-rose-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {syncResult && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex items-start gap-2 text-xs text-emerald-300">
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

      {/* Connect Platform Handle */}
      <section
        className="rounded-xl border p-5 space-y-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div>
          <h2 className="text-sm font-semibold">Connect Coding Platform</h2>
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
                className="w-full rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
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
                className="w-full rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
            </div>
          </div>

          {platform !== "codeforces" && (
            <p
              className="text-xs rounded-lg border p-3"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              <strong>{PLATFORM_LABELS[platform]}:</strong> This platform does not provide an
              official public submission/source API. Linking your handle tracks your profile cleanly,
              and you can import submissions via URL/file paste or CSV without sharing passwords or
              browser cookies.
            </p>
          )}

          {platform === "codeforces" && (
            <div
              className="rounded-lg border p-3.5 space-y-3"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSourcesConsent}
                  onChange={(e) => setIncludeSourcesConsent(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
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
                      className="w-full rounded-lg border px-3 py-1.5 text-xs"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-subtle)",
                      }}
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
                      className="w-full rounded-lg border px-3 py-1.5 text-xs"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-subtle)",
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={connecting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent-primary)" }}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{connecting ? "Connecting..." : "Connect Handle"}</span>
          </button>
        </form>
      </section>

      {/* Connected Accounts List */}
      <section
        className="rounded-xl border p-5 space-y-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <h2 className="text-sm font-semibold">Connected Accounts</h2>

        {loading ? (
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Loading connected accounts...
          </p>
        ) : accounts.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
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
                  className="rounded-lg border p-3.5 flex flex-wrap items-center justify-between gap-3"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase text-indigo-400">
                        {acc.platform}
                      </span>
                      <span className="text-sm font-medium">{acc.handle}</span>
                      {profileUrl && (
                        <a
                          href={profileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:underline"
                        >
                          <span>Profile</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {acc.has_api_credentials && (
                        <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
                          <KeyRound className="w-3 h-3" />
                          Authorized Sources
                        </span>
                      )}
                    </div>
                    <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      Status:{" "}
                      <span className="uppercase">
                        {acc.sync_status === "idle"
                          ? "Ready — click Sync Codeforces"
                          : acc.sync_status === "manual_only"
                            ? "Linked (Manual / CSV Import — no official public API)"
                            : acc.sync_status}
                      </span>
                      {acc.profile_metadata?.rating != null &&
                        ` • Rating: ${acc.profile_metadata.rating} (${acc.profile_metadata.rank ?? ""})`}
                      {acc.last_error && ` • Error: ${acc.last_error}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {acc.platform === "codeforces" ? (
                      <button
                        type="button"
                        disabled={syncingId === acc.id}
                        onClick={() => void handleSync(acc)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white disabled:opacity-60"
                        style={{ backgroundColor: "var(--accent-primary)" }}
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingId === acc.id ? "animate-spin" : ""}`}
                        />
                        <span>{syncingId === acc.id ? "Syncing..." : "Sync Codeforces"}</span>
                      </button>
                    ) : (
                      onAddSubmissionForPlatform && (
                        <button
                          type="button"
                          onClick={() => onAddSubmissionForPlatform(acc.platform)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-subtle)",
                          }}
                        >
                          <FilePlus2 className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Add Submission</span>
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDelete(acc.id)}
                      aria-label={`Disconnect ${acc.handle}`}
                      className="p-1.5 rounded-lg border text-xs"
                      style={{
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-secondary)",
                      }}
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

      {/* CSV Bulk Import */}
      <section
        className="rounded-xl border p-5 space-y-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div>
          <h2 className="text-sm font-semibold">CSV Bulk Import</h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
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
              className="px-2.5 py-1 rounded border text-xs"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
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
              className="w-full rounded-lg border p-3 text-xs font-mono"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            />
          )}
          <button
            type="submit"
            disabled={importingCsv || (!csvFile && !csvText.trim())}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent-primary)" }}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{importingCsv ? "Importing..." : "Import CSV Rows"}</span>
          </button>
        </form>

        {csvSummary && (
          <p className="text-xs text-emerald-300">
            Imported {csvSummary.created_count} submissions, skipped {csvSummary.skipped_duplicates}{" "}
            duplicates, errors: {csvSummary.error_count}.
          </p>
        )}
      </section>
    </div>
  );
}
