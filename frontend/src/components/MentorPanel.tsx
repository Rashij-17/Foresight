import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { askMentor, fetchMentorSessions, fetchMentorStatus } from "../api/mentor";
import type { MentorSessionItem, MentorStatusResponse } from "../types/mentor";

const HINT_LEVELS: Array<{ level: 1 | 2 | 3; label: string; desc: string }> = [
  { level: 1, label: "Level 1", desc: "Conceptual nudge" },
  { level: 2, label: "Level 2", desc: "Invariant & edge case" },
  { level: 3, label: "Level 3", desc: "Structural fix checklist" },
];

export function MentorPanel() {
  const [status, setStatus] = useState<MentorStatusResponse | null>(null);
  const [sessions, setSessions] = useState<MentorSessionItem[]>([]);
  const [hintLevel, setHintLevel] = useState<1 | 2 | 3>(1);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMentor = useCallback(async () => {
    try {
      const [st, list] = await Promise.all([
        fetchMentorStatus().catch(() => null),
        fetchMentorSessions().catch(() => null),
      ]);
      if (st && typeof st.ollama_available === "boolean") setStatus(st);
      if (list && Array.isArray(list.results)) setSessions(list.results);
    } catch {
      // Quiet initial load
    }
  }, []);

  useEffect(() => {
    void loadMentor();
  }, [loadMentor]);

  async function handleAsk(event: FormEvent) {
    event.preventDefault();
    setAsking(true);
    setError(null);
    try {
      const created = await askMentor({
        hint_level: hintLevel,
        question: question.trim(),
      });
      setSessions((prev) => [created, ...prev]);
      setQuestion("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate mentor guidance.");
    } finally {
      setAsking(false);
    }
  }

  const latest = sessions[0] ?? null;
  const ollamaOn = Boolean(status?.ollama_available);

  return (
    <section
      className="space-y-6 pt-8 fs-rule-top"
      aria-label="Socratic AI Mentor"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 fs-rule-bottom">
        <div className="space-y-1.5">
          <p className="fs-eyebrow">Progressive anti-spoiler hints · Local-first</p>
          <h2 className="text-[24px] md:text-[26px] font-medium tracking-[-0.03em]">
            Socratic <em className="font-serif-accent font-normal">mentor.</em>
          </h2>
        </div>

        <span
          className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.1em]"
          style={{ color: ollamaOn ? "var(--color-success)" : "var(--accent-peach)" }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: ollamaOn ? "var(--color-success)" : "var(--accent-orange)" }}
          />
          {ollamaOn ? `Ollama · ${status?.default_model}` : "Template fallback ($0)"}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border p-3.5 flex items-start gap-2.5 text-xs"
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

      <form onSubmit={(e) => void handleAsk(e)} className="space-y-4">
        <div className="flex flex-wrap items-center gap-2.5" role="radiogroup" aria-label="Hint level">
          {HINT_LEVELS.map((item) => {
            const active = hintLevel === item.level;
            return (
              <button
                key={item.level}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setHintLevel(item.level)}
                className="px-3.5 py-2 rounded-full border text-xs transition-colors min-h-[38px]"
                style={{
                  borderColor: active ? "var(--accent-peach)" : "var(--border-subtle)",
                  backgroundColor: active ? "var(--accent-soft)" : "transparent",
                  color: active ? "var(--text-primary)" : "var(--text-muted)",
                }}
              >
                <span className="font-mono mr-1.5">{item.label}</span>
                <span>{item.desc}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about your recurring mistake, edge case, or invariant..."
            className="fs-input flex-1 px-4 py-3 text-sm min-h-[44px]"
          />
          <button
            type="submit"
            disabled={asking}
            className="fs-cta shrink-0 justify-center min-h-[44px]"
          >
            <span>{asking ? "Thinking..." : "Ask mentor"}</span>
            {!asking && <span className="fs-arrow" aria-hidden="true">↗</span>}
          </button>
        </div>
      </form>

      {latest && (
        <article
          className="fs-enter rounded-xl border p-5 sm:p-6 space-y-4"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 fs-rule-bottom">
            <span className="fs-eyebrow" style={{ color: "var(--accent-peach)" }}>
              Level {latest.hint_level} · {latest.provider.replace(/_/g, " ")}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.08em]" style={{ color: "var(--text-muted)" }}>
              {latest.model_name}
            </span>
          </div>

          <div
            className="text-[14px] leading-relaxed whitespace-pre-wrap"
            style={{ color: "var(--text-primary)" }}
          >
            {latest.guidance_text}
          </div>

          {Array.isArray(latest.evidence_used) && latest.evidence_used.length > 0 && (
            <div className="pt-3 fs-rule-top flex flex-wrap gap-x-4 gap-y-1.5">
              {latest.evidence_used.map((ev, idx) => (
                <span
                  key={idx}
                  className="font-mono text-[11px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  · {ev}
                </span>
              ))}
            </div>
          )}
        </article>
      )}
    </section>
  );
}
