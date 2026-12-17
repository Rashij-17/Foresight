import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Code2, ExternalLink, FilePlus2, Search } from "lucide-react";
import { parseProblemUrl } from "../api/platforms";
import {
  attachSourceCode,
  createManualSubmission,
  getSubmissionDetail,
  listSubmissions,
  uploadSubmissionWithFile,
} from "../api/submissions";
import type {
  PlatformId,
  SubmissionDetail,
  SubmissionItem,
  SubmissionLanguage,
  SubmissionVerdict,
} from "../types/submissions";

const VERDICT_COLORS: Record<SubmissionVerdict, string> = {
  AC: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  WA: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  TLE: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  MLE: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  RE: "bg-red-500/15 text-red-300 border-red-500/30",
  CE: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  PARTIAL: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  UNKNOWN: "bg-slate-500/15 text-slate-300 border-slate-500/30",
};

function formatOptionalMetric(value: number | null, unit: string): string {
  if (value === null || value === undefined) {
    return "Unavailable";
  }
  return `${value} ${unit}`.trim();
}

interface SubmissionsViewProps {
  initialPlatform?: PlatformId;
  autoOpenImporter?: boolean;
}

export function SubmissionsView({
  initialPlatform,
  autoOpenImporter = false,
}: SubmissionsViewProps) {
  const [items, setItems] = useState<SubmissionItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [verdictFilter, setVerdictFilter] = useState("");
  const [platformFilter, setPlatformFilter] = useState("");

  // Importer toggle & form
  const [showImporter, setShowImporter] = useState(autoOpenImporter);
  const [problemUrl, setProblemUrl] = useState("");
  const [platform, setPlatform] = useState<PlatformId>(initialPlatform ?? "codeforces");
  const [externalId, setExternalId] = useState("");
  const [title, setTitle] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [language, setLanguage] = useState<SubmissionLanguage>("cpp");
  const [verdict, setVerdict] = useState<SubmissionVerdict>("WA");
  const [runtimeInput, setRuntimeInput] = useState("");
  const [memoryInput, setMemoryInput] = useState("");
  const [passedInput, setPassedInput] = useState("");
  const [sourceCode, setSourceCode] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Detail inspector
  const [selectedDetail, setSelectedDetail] = useState<SubmissionDetail | null>(null);
  const [attachDraft, setAttachDraft] = useState("");
  const [attaching, setAttaching] = useState(false);

  const loadSubmissions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listSubmissions({
        platform: platformFilter || undefined,
        verdict: verdictFilter || undefined,
        search: search || undefined,
      });
      setItems(res.results);
      setTotalCount(res.count);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load submissions.");
    } finally {
      setLoading(false);
    }
  }, [platformFilter, verdictFilter, search]);

  useEffect(() => {
    void loadSubmissions();
  }, [loadSubmissions]);

  useEffect(() => {
    if (initialPlatform) {
      setPlatform(initialPlatform);
    }
    if (autoOpenImporter) {
      setShowImporter(true);
    }
  }, [initialPlatform, autoOpenImporter]);

  async function handleUrlParse() {
    if (!problemUrl.trim()) return;
    setError(null);
    try {
      const parsed = await parseProblemUrl(problemUrl);
      setPlatform(parsed.platform);
      if (parsed.external_id) setExternalId(parsed.external_id);
      if (parsed.title_hint && !title) setTitle(parsed.title_hint);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not parse URL.");
    }
  }

  async function handleManualSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      if (selectedFile) {
        const fd = new FormData();
        fd.append("platform", platform);
        if (problemUrl) fd.append("problem_url", problemUrl);
        if (externalId) fd.append("external_id", externalId);
        if (title) fd.append("title", title);
        if (difficulty) fd.append("difficulty", difficulty);
        if (tagsInput) fd.append("tags", tagsInput);
        fd.append("language", language);
        fd.append("verdict", verdict);
        if (runtimeInput !== "") fd.append("runtime_ms", runtimeInput);
        if (memoryInput !== "") fd.append("memory_kb", memoryInput);
        if (passedInput !== "") fd.append("passed_test_count", passedInput);
        fd.append("source_file", selectedFile);
        await uploadSubmissionWithFile(fd);
      } else {
        await createManualSubmission({
          platform,
          problem_url: problemUrl || undefined,
          external_id: externalId || undefined,
          title: title || undefined,
          difficulty: difficulty || undefined,
          tags: tagsInput
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          language,
          verdict,
          runtime_ms: runtimeInput === "" ? null : Number(runtimeInput),
          memory_kb: memoryInput === "" ? null : Number(memoryInput),
          passed_test_count: passedInput === "" ? null : Number(passedInput),
          source_code: sourceCode || undefined,
        });
      }

      setShowImporter(false);
      setProblemUrl("");
      setExternalId("");
      setTitle("");
      setSourceCode("");
      setSelectedFile(null);
      setRuntimeInput("");
      setMemoryInput("");
      setPassedInput("");
      await loadSubmissions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission import failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function openDetail(id: number) {
    setError(null);
    try {
      const detail = await getSubmissionDetail(id);
      setSelectedDetail(detail);
      setAttachDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load submission detail.");
    }
  }

  async function handleAttachCode(event: FormEvent) {
    event.preventDefault();
    if (!selectedDetail || !attachDraft.trim()) return;
    setAttaching(true);
    setError(null);
    try {
      const updated = await attachSourceCode(selectedDetail.id, attachDraft);
      setSelectedDetail(updated);
      setAttachDraft("");
      await loadSubmissions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to attach source code.");
    } finally {
      setAttaching(false);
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

      {/* Action & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: "var(--text-secondary)" }}
            />
            <input
              type="text"
              placeholder="Search problem..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 rounded-lg border text-xs"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            />
          </div>

          <select
            aria-label="Filter by platform"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border text-xs"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <option value="">All Platforms</option>
            <option value="codeforces">Codeforces</option>
            <option value="leetcode">LeetCode</option>
            <option value="atcoder">AtCoder</option>
            <option value="codechef">CodeChef</option>
            <option value="geeksforgeeks">GeeksforGeeks</option>
            <option value="hackerrank">HackerRank</option>
          </select>

          <select
            aria-label="Filter by verdict"
            value={verdictFilter}
            onChange={(e) => setVerdictFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border text-xs"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <option value="">All Verdicts</option>
            <option value="AC">AC</option>
            <option value="WA">WA</option>
            <option value="TLE">TLE</option>
            <option value="MLE">MLE</option>
            <option value="RE">RE</option>
            <option value="CE">CE</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowImporter((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium text-white"
          style={{ backgroundColor: "var(--accent-primary)" }}
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          <span>{showImporter ? "Close Importer" : "Add Submission / Upload Code"}</span>
        </button>
      </div>

      {/* Manual / File / URL Importer */}
      {showImporter && (
        <section
          className="rounded-xl border p-5 space-y-4"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <h2 className="text-sm font-semibold">Manual Submission &amp; C++ Source Upload</h2>
          <form onSubmit={(e) => void handleManualSubmit(e)} className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                placeholder="Optional Problem URL (auto-detects platform & ID)"
                value={problemUrl}
                onChange={(e) => setProblemUrl(e.target.value)}
                className="flex-1 min-w-60 rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
              <button
                type="button"
                onClick={() => void handleUrlParse()}
                className="px-3 py-2 rounded-lg border text-xs font-medium"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                Parse URL
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as PlatformId)}
                className="rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <option value="codeforces">Codeforces</option>
                <option value="leetcode">LeetCode</option>
                <option value="atcoder">AtCoder</option>
                <option value="codechef">CodeChef</option>
                <option value="geeksforgeeks">GeeksforGeeks</option>
                <option value="hackerrank">HackerRank</option>
                <option value="other">Other</option>
              </select>

              <input
                type="text"
                placeholder="Problem ID (e.g. 1900A)"
                value={externalId}
                onChange={(e) => setExternalId(e.target.value)}
                className="rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />

              <input
                type="text"
                placeholder="Problem Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />

              <input
                type="text"
                placeholder="Difficulty (e.g. 1400 or medium)"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as SubmissionLanguage)}
                className="rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <option value="cpp">C++</option>
                <option value="python">Python</option>
                <option value="java">Java</option>
                <option value="javascript">JavaScript</option>
              </select>

              <select
                value={verdict}
                onChange={(e) => setVerdict(e.target.value as SubmissionVerdict)}
                className="rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <option value="WA">Wrong Answer (WA)</option>
                <option value="TLE">Time Limit Exceeded (TLE)</option>
                <option value="MLE">Memory Limit Exceeded (MLE)</option>
                <option value="RE">Runtime Error (RE)</option>
                <option value="CE">Compilation Error (CE)</option>
                <option value="AC">Accepted (AC)</option>
              </select>

              <input
                type="number"
                min={0}
                placeholder="Runtime ms (optional)"
                value={runtimeInput}
                onChange={(e) => setRuntimeInput(e.target.value)}
                className="rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
              <input
                type="number"
                min={0}
                placeholder="Memory KB (optional)"
                value={memoryInput}
                onChange={(e) => setMemoryInput(e.target.value)}
                className="rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
              <input
                type="number"
                min={0}
                placeholder="Passed tests (optional)"
                value={passedInput}
                onChange={(e) => setPassedInput(e.target.value)}
                className="rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
            </div>

            <input
              type="text"
              placeholder="Tags (comma-separated, e.g. binary search, arrays)"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-xs"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            />

            <div className="space-y-2">
              <label className="block text-xs font-medium">
                Source Code (optional, ≤ 100 KB, or upload <code>.cpp</code> file)
              </label>
              <input
                type="file"
                accept=".cpp,.cc,.cxx,.h,.hpp,.py,.java,.txt"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="block text-xs"
              />
              {!selectedFile && (
                <textarea
                  rows={5}
                  value={sourceCode}
                  onChange={(e) => setSourceCode(e.target.value)}
                  placeholder="// Paste untrusted C++ source code here..."
                  className="w-full rounded-lg border p-3 text-xs font-mono"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                  }}
                />
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg text-xs font-medium text-white disabled:opacity-60"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              {submitting ? "Saving..." : "Save Submission"}
            </button>
          </form>
        </section>
      )}

      {/* Submission Table */}
      <section
        className="rounded-xl border overflow-hidden"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div
          className="px-5 py-3 border-b flex items-center justify-between text-xs"
          style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
        >
          <span>Showing {items.length} of {totalCount} submissions</span>
          <span>Unavailable telemetry is shown explicitly rather than 0</span>
        </div>

        {loading ? (
          <p className="p-5 text-xs" style={{ color: "var(--text-secondary)" }}>
            Loading submissions...
          </p>
        ) : items.length === 0 ? (
          <p className="p-6 text-xs" style={{ color: "var(--text-secondary)" }}>
            No submissions yet. Connect Codeforces in Integrations or click &ldquo;Add Submission /
            Upload Code&rdquo; above.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead
                className="border-b"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-secondary)",
                }}
              >
                <tr>
                  <th className="px-4 py-2.5 font-medium">Problem</th>
                  <th className="px-4 py-2.5 font-medium">Platform</th>
                  <th className="px-4 py-2.5 font-medium">Attempt</th>
                  <th className="px-4 py-2.5 font-medium">Verdict</th>
                  <th className="px-4 py-2.5 font-medium">Lang</th>
                  <th className="px-4 py-2.5 font-medium">Runtime</th>
                  <th className="px-4 py-2.5 font-medium">Memory</th>
                  <th className="px-4 py-2.5 font-medium">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                {items.map((sub) => (
                  <tr
                    key={sub.id}
                    onClick={() => void openDetail(sub.id)}
                    className="cursor-pointer hover:bg-indigo-500/5 transition-colors"
                  >
                    <td className="px-4 py-2.5 font-medium">
                      {sub.problem.external_id ? `${sub.problem.external_id} — ` : ""}
                      {sub.problem.title}
                    </td>
                    <td className="px-4 py-2.5 uppercase">{sub.platform}</td>
                    <td className="px-4 py-2.5">#{sub.attempt_sequence}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${VERDICT_COLORS[sub.verdict]}`}
                      >
                        {sub.verdict}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 uppercase">{sub.language}</td>
                    <td className="px-4 py-2.5" style={{ color: "var(--text-secondary)" }}>
                      {formatOptionalMetric(sub.runtime_ms, "ms")}
                    </td>
                    <td className="px-4 py-2.5" style={{ color: "var(--text-secondary)" }}>
                      {formatOptionalMetric(sub.memory_kb, "KB")}
                    </td>
                    <td className="px-4 py-2.5">
                      {sub.has_source_code ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <Code2 className="w-3.5 h-3.5" />
                          Attached
                        </span>
                      ) : (
                        <span style={{ color: "var(--text-secondary)" }}>Metadata only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Submission Detail & Code Attachment */}
      {selectedDetail && (
        <section
          className="rounded-xl border p-5 space-y-4"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">
                {selectedDetail.problem.title} (Attempt #{selectedDetail.attempt_sequence})
              </h3>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Passed tests: {formatOptionalMetric(selectedDetail.passed_test_count, "")} •
                Analysis status: <code>{selectedDetail.analysis_status}</code>
              </p>
            </div>
            {selectedDetail.problem.canonical_url && (
              <a
                href={selectedDetail.problem.canonical_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:underline"
              >
                <span>Open Problem</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          {selectedDetail.source_code ? (
            <pre
              className="rounded-lg border p-3.5 text-xs font-mono overflow-x-auto max-h-80"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <code>{selectedDetail.source_code}</code>
            </pre>
          ) : (
            <form onSubmit={(e) => void handleAttachCode(e)} className="space-y-3">
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                No source code attached to this synced submission yet. Paste code below to prepare
                it for Phase 5 static analysis:
              </p>
              <textarea
                rows={4}
                required
                value={attachDraft}
                onChange={(e) => setAttachDraft(e.target.value)}
                placeholder="// Paste C++ source code..."
                className="w-full rounded-lg border p-3 text-xs font-mono"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
              <button
                type="submit"
                disabled={attaching}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-white disabled:opacity-60"
                style={{ backgroundColor: "var(--accent-primary)" }}
              >
                {attaching ? "Attaching..." : "Attach Source Code"}
              </button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
