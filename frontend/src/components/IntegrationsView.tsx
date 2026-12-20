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
                        className="aurora-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs disabled:opacity-60"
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
                      onClick={() => void handleDelete(acc.id)}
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
