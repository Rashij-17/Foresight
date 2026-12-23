import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  BrainCircuit,
  Code2,
  ExternalLink,
  FilePlus2,
  GitCompareArrows,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { getSubmissionAnalysis, runSubmissionAnalysis } from "../api/analysis";
import { parseProblemUrl } from "../api/platforms";
import {
  attachSourceCode,
  createManualSubmission,
  getSubmissionDetail,
  getSubmissionEvolution,
  listSubmissions,
  uploadSubmissionWithFile,
} from "../api/submissions";
import type { SubmissionAnalysisResponse } from "../types/analysis";
import type {
  PlatformId,
  SubmissionDetail,
  SubmissionEvolutionResponse,
  SubmissionItem,
  SubmissionLanguage,
  SubmissionVerdict,
  SyncCaptureResponse,
} from "../types/submissions";
import { PracticeWorkspacePanel } from "./PracticeWorkspacePanel";
import { SubmissionEvolutionPanel } from "./SubmissionEvolutionPanel";

const VERDICT_STYLES: Record<SubmissionVerdict, { color: string; bg: string; border: string }> = {
  AC: { color: "var(--color-success)", bg: "rgba(175, 201, 153, 0.11)", border: "rgba(175, 201, 153, 0.32)" },
  WA: { color: "var(--color-error)", bg: "rgba(255, 144, 118, 0.11)", border: "rgba(255, 144, 118, 0.32)" },
  TLE: { color: "var(--color-warning)", bg: "rgba(235, 190, 125, 0.11)", border: "rgba(235, 190, 125, 0.32)" },
  MLE: { color: "var(--color-warning)", bg: "rgba(235, 190, 125, 0.11)", border: "rgba(235, 190, 125, 0.32)" },
  RE: { color: "#f28b82", bg: "rgba(242, 139, 130, 0.11)", border: "rgba(242, 139, 130, 0.32)" },
  CE: { color: "var(--accent-peach)", bg: "rgba(255, 119, 83, 0.11)", border: "rgba(255, 195, 160, 0.32)" },
  PARTIAL: { color: "var(--color-info)", bg: "rgba(216, 199, 178, 0.10)", border: "rgba(216, 199, 178, 0.28)" },
  UNKNOWN: { color: "var(--text-muted)", bg: "rgba(170, 166, 159, 0.08)", border: "var(--border-subtle)" },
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
  initialSubmissionId?: number;
  initialVerdictFilter?: string;
}

export function SubmissionsView({
  initialPlatform,
  autoOpenImporter = false,
  initialSubmissionId,
  initialVerdictFilter,
}: SubmissionsViewProps) {
  const [items, setItems] = useState<SubmissionItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [verdictFilter, setVerdictFilter] = useState(initialVerdictFilter ?? "");
  const [platformFilter, setPlatformFilter] = useState("");

  const [showImporter, setShowImporter] = useState(autoOpenImporter);
  const [showWorkspace, setShowWorkspace] = useState(false);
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

  const [selectedDetail, setSelectedDetail] = useState<SubmissionDetail | null>(null);
  const [analysisData, setAnalysisData] = useState<SubmissionAnalysisResponse | null>(null);
  const [evolutionData, setEvolutionData] = useState<SubmissionEvolutionResponse | null>(null);
  const [loadingEvolution, setLoadingEvolution] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [attachDraft, setAttachDraft] = useState("");
  const [attaching, setAttaching] = useState(false);
  const detailRef = useRef<HTMLElement | null>(null);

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

  useEffect(() => {
    if (initialVerdictFilter !== undefined) {
      setVerdictFilter(initialVerdictFilter);
    }
  }, [initialVerdictFilter]);

  useEffect(() => {
    if (initialSubmissionId) {
      void openDetail(initialSubmissionId);
    }
  }, [initialSubmissionId]);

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
    setAnalysisData(null);
    setEvolutionData(null);
    try {
      const [detail, existingAnalysis, evo] = await Promise.all([
        getSubmissionDetail(id),
        getSubmissionAnalysis(id).catch(() => null),
        getSubmissionEvolution(id).catch(() => null),
      ]);
      setSelectedDetail(detail);
      setAnalysisData(existingAnalysis);
      setEvolutionData(evo);
      setAttachDraft("");
      requestAnimationFrame(() => {
        detailRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load submission detail.");
    }
  }

  async function handleRunAnalysis(id: number) {
    setAnalyzing(true);
    setError(null);
    try {
      const result = await runSubmissionAnalysis(id);
      setAnalysisData(result);
      await loadSubmissions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Static analysis failed.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleCompareEvolution(id: number) {
    setLoadingEvolution(true);
    setError(null);
    try {
      const evo = await getSubmissionEvolution(id);
      setEvolutionData(evo);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load submission evolution.");
    } finally {
      setLoadingEvolution(false);
    }
  }

  async function handleWorkspaceCaptured(res: SyncCaptureResponse) {
    setError(null);
    setSelectedDetail(res.submission);
    setEvolutionData(null);
    setAnalysisData(
      res.analysis || res.findings.length > 0
        ? {
            submission_id: res.submission.id,
            analysis_status: res.submission.analysis_status,
            analysis: res.analysis,
            findings: res.findings,
          }
        : null
    );
    await loadSubmissions();
    requestAnimationFrame(() => {
      detailRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    });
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

  const flaggedLines = new Set<number>();
  if (analysisData?.findings) {
    for (const f of analysisData.findings) {
      if (f.start_line) {
        const end = f.end_line ?? f.start_line;
        for (let ln = f.start_line; ln <= end; ln++) {
          flaggedLines.add(ln);
        }
      }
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
              className="aurora-input pl-8 pr-3 py-2 text-xs"
            />
          </div>

          <select
            aria-label="Filter by platform"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="aurora-input px-3 py-2 text-xs"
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
            className="aurora-input px-3 py-2 text-xs"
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowWorkspace((prev) => !prev)}
            className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{showWorkspace ? "Close Workspace" : "Practice Workspace"}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowImporter((prev) => !prev)}
            className="aurora-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>{showImporter ? "Close Importer" : "Add Submission / Upload Code"}</span>
          </button>
        </div>
      </div>

      {showWorkspace && (
        <PracticeWorkspacePanel
          initialPlatform={initialPlatform}
          onCaptured={handleWorkspaceCaptured}
          onError={setError}
        />
      )}

      {/* Manual / File / URL Importer */}
      {showImporter && (
        <section className="aurora-card aurora-enter p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-sm font-semibold">
            Manual Submission &amp; C++ Source Upload
          </h2>
          <form onSubmit={(e) => void handleManualSubmit(e)} className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                placeholder="Optional Problem URL (auto-detects platform & ID)"
                value={problemUrl}
                onChange={(e) => setProblemUrl(e.target.value)}
                className="aurora-input flex-1 min-w-60 px-3.5 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => void handleUrlParse()}
                className="aurora-btn-secondary px-3.5 py-2 text-xs font-medium"
              >
                Parse URL
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as PlatformId)}
                className="aurora-input px-3 py-2 text-xs"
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
                className="aurora-input px-3 py-2 text-xs"
              />

              <input
                type="text"
                placeholder="Problem Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="aurora-input px-3 py-2 text-xs"
              />

              <input
                type="text"
                placeholder="Difficulty (e.g. 1400 or medium)"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="aurora-input px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as SubmissionLanguage)}
                className="aurora-input px-3 py-2 text-xs"
              >
                <option value="cpp">C++</option>
                <option value="python">Python</option>
                <option value="java">Java</option>
                <option value="javascript">JavaScript</option>
              </select>

              <select
                value={verdict}
                onChange={(e) => setVerdict(e.target.value as SubmissionVerdict)}
                className="aurora-input px-3 py-2 text-xs"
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
                className="aurora-input px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={0}
                placeholder="Memory KB (optional)"
                value={memoryInput}
                onChange={(e) => setMemoryInput(e.target.value)}
                className="aurora-input px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={0}
                placeholder="Passed tests (optional)"
                value={passedInput}
                onChange={(e) => setPassedInput(e.target.value)}
                className="aurora-input px-3 py-2 text-xs"
              />
            </div>

            <input
              type="text"
              placeholder="Tags (comma-separated, e.g. binary search, arrays)"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              className="aurora-input w-full px-3.5 py-2 text-xs"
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
                  className="aurora-input w-full p-3.5 text-xs font-mono"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="aurora-btn-primary px-5 py-2 text-xs disabled:opacity-60"
            >
              {submitting ? "Saving..." : "Save Submission"}
            </button>
          </form>
        </section>
      )}

      {/* Submission Detail, Static Analysis & Code Line Highlighting (placed above table for instant visibility) */}
      {selectedDetail && (
        <section ref={detailRef} className="aurora-card aurora-enter p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold">
                {selectedDetail.problem.title} (Attempt #{selectedDetail.attempt_sequence})
              </h3>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Passed tests:{" "}
                <span className="font-mono">
                  {formatOptionalMetric(selectedDetail.passed_test_count, "")}
                </span>{" "}
                • Analysis status: <code>{selectedDetail.analysis_status}</code>
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={analyzing}
                onClick={() => void handleRunAnalysis(selectedDetail.id)}
                className="aurora-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs disabled:opacity-60"
              >
                <BrainCircuit className="w-3.5 h-3.5" />
                <span>
                  {analyzing
                    ? "Analyzing..."
                    : selectedDetail.source_code
                      ? "Analyze C++ / Verdict"
                      : "Analyze Verdict"}
                </span>
              </button>
              <button
                type="button"
                disabled={loadingEvolution}
                onClick={() => void handleCompareEvolution(selectedDetail.id)}
                className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-60"
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
                <span>{loadingEvolution ? "Comparing..." : "Compare Evolution"}</span>
              </button>
              {selectedDetail.problem.canonical_url && (
                <a
                  href={selectedDetail.problem.canonical_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs hover:underline"
                  style={{ color: "var(--color-info)" }}
                >
                  <span>Open Problem</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                aria-label="Close submission detail"
                onClick={() => setSelectedDetail(null)}
                className="aurora-btn-secondary p-1.5 text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {analysisData?.analysis && (
            <div className="aurora-elevated aurora-enter p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>Time Estimate:</strong>{" "}
                  <span className="font-mono">
                    {analysisData.analysis.estimated_time_complexity}
                  </span>{" "}
                  • <strong>Space:</strong>{" "}
                  <span className="font-mono">
                    {analysisData.analysis.estimated_space_complexity}
                  </span>
                </span>
                <span className="font-mono text-[11px]" style={{ color: "var(--text-secondary)" }}>
                  Tools:{" "}
                  {analysisData.analysis.tools_used.length
                    ? analysisData.analysis.tools_used.join(", ")
                    : "verdict_only"}
                </span>
              </div>
              <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                {analysisData.analysis.complexity_reason}
              </p>
              {analysisData.findings.length > 0 && (
                <div
                  className="space-y-2 pt-2.5 border-t"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {analysisData.findings.map((f) => (
                    <div key={f.id} className="flex flex-wrap items-start justify-between gap-2">
                      <span>
                        <code style={{ color: "var(--accent-primary)" }}>
                          [{f.epistemic_layer}]
                        </code>{" "}
                        <strong>{f.category_code}</strong>
                        {f.start_line ? ` (Line ${f.start_line})` : ""}: {f.explanation}
                      </span>
                      <span className="font-mono" style={{ color: "var(--text-secondary)" }}>
                        {Math.round(f.confidence * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {evolutionData && <SubmissionEvolutionPanel evolution={evolutionData} />}

          {selectedDetail.source_code ? (
            <div className="space-y-4">
              <div
                className="rounded-lg border overflow-x-auto max-h-96 p-3 text-xs font-mono"
                style={{
                  backgroundColor: "var(--bg-code)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                {selectedDetail.source_code.split("\n").map((lineText, idx) => {
                  const lineNum = idx + 1;
                  const isFlagged = flaggedLines.has(lineNum);
                  return (
                    <div
                      key={lineNum}
                      className={`flex gap-3 px-2.5 py-0.5 rounded-sm ${
                        isFlagged ? "aurora-code-line-flagged" : ""
                      }`}
                    >
                      <span
                        className="select-none w-8 text-right shrink-0"
                        style={{
                          color: isFlagged ? "var(--accent-orange)" : "var(--text-muted)",
                        }}
                      >
                        {lineNum}
                      </span>
                      <pre className="whitespace-pre-wrap break-all">{lineText || " "}</pre>
                    </div>
                  );
                })}
              </div>

              {/* Highlighted Solution Note: Mistake Pointers & Next-Submission Comparison */}
              {(evolutionData?.mistake_pointers?.length ||
                evolutionData?.next_comparison ||
                (evolutionData?.has_previous && evolutionData.approach_assessment)) && (
                <div
                  role="note"
                  aria-label="Solution Review Notes"
                  className="rounded-xl border p-4 space-y-3 text-xs"
                  style={{
                    borderColor: "rgba(255, 195, 160, 0.35)",
                    backgroundColor: "rgba(255, 119, 83, 0.06)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="font-display text-xs font-semibold uppercase tracking-wider"
                      style={{ color: "var(--accent-peach)" }}
                    >
                      Highlighted Note · Attempt #{selectedDetail.attempt_sequence} (
                      {selectedDetail.verdict})
                    </span>
                    {evolutionData?.next_comparison?.approach_assessment && (
                      <span
                        className="px-2.5 py-0.5 rounded-full border font-mono text-[10px] font-semibold"
                        style={{
                          color:
                            evolutionData.next_comparison.approach_assessment.status === "improved"
                              ? "var(--color-success)"
                              : evolutionData.next_comparison.approach_assessment.status ===
                                  "regressed"
                                ? "var(--color-error)"
                                : "var(--color-warning)",
                          borderColor:
                            evolutionData.next_comparison.approach_assessment.status === "improved"
                              ? "var(--color-success-border)"
                              : evolutionData.next_comparison.approach_assessment.status ===
                                  "regressed"
                                ? "var(--color-error-border)"
                                : "var(--color-warning-border)",
                          backgroundColor: "rgba(16, 16, 16, 0.65)",
                        }}
                      >
                        Next attempt:{" "}
                        {evolutionData.next_comparison.approach_assessment.label}
                      </span>
                    )}
                    {!evolutionData?.next_comparison &&
                      evolutionData?.has_previous &&
                      evolutionData.approach_assessment && (
                        <span
                          className="px-2.5 py-0.5 rounded-full border font-mono text-[10px] font-semibold"
                          style={{
                            color:
                              evolutionData.approach_assessment.status === "improved"
                                ? "var(--color-success)"
                                : evolutionData.approach_assessment.status === "regressed"
                                  ? "var(--color-error)"
                                  : "var(--color-warning)",
                            borderColor:
                              evolutionData.approach_assessment.status === "improved"
                                ? "var(--color-success-border)"
                                : evolutionData.approach_assessment.status === "regressed"
                                  ? "var(--color-error-border)"
                                  : "var(--color-warning-border)",
                            backgroundColor: "rgba(16, 16, 16, 0.65)",
                          }}
                        >
                          Vs previous: {evolutionData.approach_assessment.label}
                        </span>
                      )}
                  </div>

                  {/* Mistake pointers committed in this submission */}
                  {evolutionData?.mistake_pointers &&
                    evolutionData.mistake_pointers.length > 0 && (
                      <div className="space-y-1">
                        <div className="font-semibold" style={{ color: "var(--text-primary)" }}>
                          Mistakes committed in this solution:
                        </div>
                        <ul className="space-y-1" style={{ color: "var(--text-secondary)" }}>
                          {evolutionData.mistake_pointers.map((m, idx) => (
                            <li key={idx}>
                              •{" "}
                              <strong style={{ color: "var(--color-warning)" }}>
                                {m.category_name ?? m.category_code}
                              </strong>
                              {m.start_line ? ` (Line ${m.start_line})` : ""}: {m.explanation}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                  {/* Changes made in the next submission & approach comparison */}
                  {evolutionData?.next_comparison && (
                    <div
                      className="space-y-1.5 pt-2.5 border-t"
                      style={{ borderColor: "rgba(255, 195, 160, 0.2)" }}
                    >
                      <div className="font-semibold" style={{ color: "var(--text-primary)" }}>
                        Changes in next submission (Attempt #
                        {evolutionData.next_comparison.next_submission.attempt_sequence} ·{" "}
                        {evolutionData.next_comparison.next_submission.verdict} · +
                        {evolutionData.next_comparison.lines_added}/-
                        {evolutionData.next_comparison.lines_removed} lines):
                      </div>
                      <ul className="space-y-1" style={{ color: "var(--text-secondary)" }}>
                        {evolutionData.next_comparison.approach_assessment.reasons.map(
                          (reason, idx) => (
                            <li key={`r-${idx}`}>• {reason}</li>
                          )
                        )}
                        {evolutionData.next_comparison.resolved_findings.length > 0 && (
                          <li style={{ color: "var(--color-success)" }}>
                            • Fixed:{" "}
                            {evolutionData.next_comparison.resolved_findings
                              .map((f) => f.category_name ?? f.category_code)
                              .join(", ")}
                          </li>
                        )}
                        {evolutionData.next_comparison.newly_introduced_findings.length > 0 && (
                          <li style={{ color: "var(--color-error)" }}>
                            • Newly introduced:{" "}
                            {evolutionData.next_comparison.newly_introduced_findings
                              .map((f) => f.category_name ?? f.category_code)
                              .join(", ")}
                          </li>
                        )}
                      </ul>
                    </div>
                  )}

                  {/* Comparison vs previous attempt when viewing the latest submission */}
                  {!evolutionData?.next_comparison &&
                    evolutionData?.has_previous &&
                    evolutionData.approach_assessment &&
                    evolutionData.approach_assessment.reasons.length > 0 && (
                      <div
                        className="space-y-1 pt-2 border-t"
                        style={{ borderColor: "rgba(255, 195, 160, 0.2)" }}
                      >
                        <div className="font-semibold" style={{ color: "var(--text-primary)" }}>
                          Comparison vs previous attempt (Attempt #
                          {evolutionData.previous_submission?.attempt_sequence} ·{" "}
                          {evolutionData.previous_submission?.verdict}):
                        </div>
                        <ul className="space-y-1" style={{ color: "var(--text-secondary)" }}>
                          {evolutionData.approach_assessment.reasons.map((reason, idx) => (
                            <li key={`pr-${idx}`}>• {reason}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={(e) => void handleAttachCode(e)} className="space-y-3">
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                No source code attached to this synced submission yet. Paste code below to prepare
                it for static analysis:
              </p>
              <textarea
                rows={4}
                required
                value={attachDraft}
                onChange={(e) => setAttachDraft(e.target.value)}
                placeholder="// Paste C++ source code..."
                className="aurora-input w-full p-3.5 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={attaching}
                className="aurora-btn-primary px-4 py-2 text-xs disabled:opacity-60"
              >
                {attaching ? "Attaching..." : "Attach Source Code"}
              </button>
            </form>
          )}
        </section>
      )}

      {/* Submission Table */}
      <section className="aurora-card overflow-hidden">
        <div
          className="px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
        >
          <span>Showing {items.length} of {totalCount} submissions</span>
          <span>Unavailable telemetry is shown explicitly rather than 0</span>
        </div>

        {loading ? (
          <div className="p-5 space-y-2.5">
            {[1, 2, 3].map((row) => (
              <div key={row} className="aurora-skeleton h-9 w-full" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className="p-6 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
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
                  <th className="px-4 py-3 font-medium">Problem</th>
                  <th className="px-4 py-3 font-medium">Platform</th>
                  <th className="px-4 py-3 font-medium">Attempt</th>
                  <th className="px-4 py-3 font-medium">Verdict</th>
                  <th className="px-4 py-3 font-medium">Lang</th>
                  <th className="px-4 py-3 font-medium">Runtime</th>
                  <th className="px-4 py-3 font-medium">Memory</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                {items.map((sub) => {
                  const vStyle = VERDICT_STYLES[sub.verdict];
                  const isSelected = selectedDetail?.id === sub.id;
                  return (
                    <tr
                      key={sub.id}
                      onClick={() => void openDetail(sub.id)}
                      className="cursor-pointer transition-colors duration-150 hover:bg-[#FFC3A0]/[0.04]"
                      style={{
                        backgroundColor: isSelected ? "var(--accent-soft)" : "transparent",
                      }}
                    >
                      <td className="px-4 py-3 font-medium">
                        {sub.problem.external_id ? `${sub.problem.external_id} — ` : ""}
                        {sub.problem.title}
                      </td>
                      <td className="px-4 py-3 uppercase font-mono text-[11px]">{sub.platform}</td>
                      <td className="px-4 py-3 font-mono">#{sub.attempt_sequence}</td>
                      <td className="px-4 py-3">
                        <span
                          className="inline-block px-2.5 py-0.5 rounded-full border text-[11px] font-semibold"
                          style={{
                            color: vStyle.color,
                            backgroundColor: vStyle.bg,
                            borderColor: vStyle.border,
                          }}
                        >
                          {sub.verdict}
                        </span>
                      </td>
                      <td className="px-4 py-3 uppercase font-mono text-[11px]">{sub.language}</td>
                      <td className="px-4 py-3 font-mono" style={{ color: "var(--text-secondary)" }}>
                        {formatOptionalMetric(sub.runtime_ms, "ms")}
                      </td>
                      <td className="px-4 py-3 font-mono" style={{ color: "var(--text-secondary)" }}>
                        {formatOptionalMetric(sub.memory_kb, "KB")}
                      </td>
                      <td className="px-4 py-3">
                        {sub.has_source_code ? (
                          <span
                            className="inline-flex items-center gap-1 font-medium"
                            style={{ color: "var(--color-success)" }}
                          >
                            <Code2 className="w-3.5 h-3.5" />
                            Attached
                          </span>
                        ) : (
                          <span style={{ color: "var(--text-secondary)" }}>Metadata only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
