import {
  ArrowRight,
  CheckCircle2,
  GitCompareArrows,
  MinusCircle,
  PlusCircle,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { ApproachAssessment, SubmissionEvolutionResponse } from "../types/submissions";

function approachBadgeStyle(status?: ApproachAssessment["status"]) {
  if (status === "improved") {
    return {
      color: "var(--color-success)",
      borderColor: "var(--color-success-border)",
      backgroundColor: "var(--color-success-soft)",
    };
  }
  if (status === "regressed") {
    return {
      color: "var(--color-error)",
      borderColor: "var(--color-error-border)",
      backgroundColor: "var(--color-error-soft)",
    };
  }
  if (status === "mixed") {
    return {
      color: "var(--color-warning)",
      borderColor: "var(--color-warning-border)",
      backgroundColor: "var(--color-warning-soft)",
    };
  }
  return {
    color: "var(--text-secondary)",
    borderColor: "var(--border-subtle)",
    backgroundColor: "var(--bg-elevated)",
  };
}

interface SubmissionEvolutionPanelProps {
  evolution: SubmissionEvolutionResponse;
}

export function SubmissionEvolutionPanel({ evolution }: SubmissionEvolutionPanelProps) {
  if (!evolution.has_previous || !evolution.previous_submission) {
    return (
      <div
        className="aurora-elevated aurora-enter p-4 text-xs"
        style={{ color: "var(--text-secondary)" }}
      >
        {evolution.summary_notes[0] ??
          "First recorded attempt for this problem — submit a second attempt to unlock Submission Evolution comparison."}
      </div>
    );
  }

  const prev = evolution.previous_submission;
  const curr = evolution.current_submission;

  return (
    <div
      className="aurora-elevated aurora-enter p-4 space-y-3 text-xs"
      aria-label="Submission Evolution Analysis"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <GitCompareArrows className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
          <span>
            Evolution: Attempt #{prev.attempt_sequence} ({prev.verdict})
          </span>
          <ArrowRight className="w-3.5 h-3.5" style={{ color: "var(--text-secondary)" }} />
          <span>
            Attempt #{curr.attempt_sequence} ({curr.verdict})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          {evolution.approach_assessment && (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-semibold"
              style={approachBadgeStyle(evolution.approach_assessment.status)}
            >
              {evolution.approach_assessment.status === "improved" ? (
                <TrendingUp className="w-3 h-3" />
              ) : evolution.approach_assessment.status === "regressed" ? (
                <TrendingDown className="w-3 h-3" />
              ) : null}
              <span>{evolution.approach_assessment.label}</span>
            </span>
          )}
          <span style={{ color: "var(--color-success)" }}>+{evolution.lines_added} lines</span>
          <span style={{ color: "var(--color-error)" }}>-{evolution.lines_removed} lines</span>
        </div>
      </div>

      {evolution.complexity_change && (
        <div
          className="rounded-lg px-3 py-2 flex flex-wrap items-center gap-4 font-mono text-[11px] border"
          style={{ backgroundColor: "var(--bg-code)", borderColor: "var(--border-subtle)" }}
        >
          <span>
            Time: {evolution.complexity_change.previous_time} {"->"}{" "}
            <strong style={{ color: "var(--accent-primary)" }}>
              {evolution.complexity_change.current_time}
            </strong>
          </span>
          <span>
            Space: {evolution.complexity_change.previous_space} {"->"}{" "}
            <strong style={{ color: "var(--accent-primary)" }}>
              {evolution.complexity_change.current_space}
            </strong>
          </span>
        </div>
      )}

      {evolution.summary_notes.length > 0 && (
        <ul className="space-y-1" style={{ color: "var(--text-secondary)" }}>
          {evolution.summary_notes.map((note, idx) => (
            <li key={idx}>• {note}</li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <div
          className="rounded-lg border p-3 space-y-1.5"
          style={{
            borderColor: "rgba(175, 201, 153, 0.30)",
            backgroundColor: "rgba(175, 201, 153, 0.06)",
          }}
        >
          <div
            className="flex items-center gap-1.5 font-semibold"
            style={{ color: "var(--color-success)" }}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Resolved ({evolution.resolved_findings.length})</span>
          </div>
          {evolution.resolved_findings.length === 0 ? (
            <p style={{ color: "var(--text-secondary)" }}>None resolved between these attempts.</p>
          ) : (
            evolution.resolved_findings.map((f, i) => (
              <p key={i}>
                <code>{f.category_code}</code> — {f.explanation}
              </p>
            ))
          )}
        </div>

        <div
          className="rounded-lg border p-3 space-y-1.5"
          style={{
            borderColor: "rgba(235, 190, 125, 0.30)",
            backgroundColor: "rgba(235, 190, 125, 0.06)",
          }}
        >
          <div
            className="flex items-center gap-1.5 font-semibold"
            style={{ color: "var(--color-warning)" }}
          >
            <MinusCircle className="w-3.5 h-3.5" />
            <span>Persisting ({evolution.persisting_findings.length})</span>
          </div>
          {evolution.persisting_findings.length === 0 ? (
            <p style={{ color: "var(--text-secondary)" }}>No unchanged findings.</p>
          ) : (
            evolution.persisting_findings.map((f, i) => (
              <p key={i}>
                <code>{f.category_code}</code> — {f.explanation}
              </p>
            ))
          )}
        </div>

        <div
          className="rounded-lg border p-3 space-y-1.5"
          style={{
            borderColor: "rgba(255, 144, 118, 0.30)",
            backgroundColor: "rgba(255, 144, 118, 0.06)",
          }}
        >
          <div
            className="flex items-center gap-1.5 font-semibold"
            style={{ color: "var(--color-error)" }}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>New ({evolution.newly_introduced_findings.length})</span>
          </div>
          {evolution.newly_introduced_findings.length === 0 ? (
            <p style={{ color: "var(--text-secondary)" }}>No new issues introduced.</p>
          ) : (
            evolution.newly_introduced_findings.map((f, i) => (
              <p key={i}>
                <code>{f.category_code}</code> — {f.explanation}
              </p>
            ))
          )}
        </div>
      </div>

      {evolution.unified_diff.length > 0 && (
        <div
          className="rounded-xl border overflow-x-auto max-h-64 p-2.5 font-mono text-[11px]"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-code)",
          }}
        >
          {evolution.unified_diff.map((line, idx) => {
            let color = "var(--text-secondary)";
            let bg = "transparent";
            if (line.startsWith("+") && !line.startsWith("+++")) {
              color = "var(--color-success)";
              bg = "rgba(175, 201, 153, 0.10)";
            } else if (line.startsWith("-") && !line.startsWith("---")) {
              color = "var(--color-error)";
              bg = "rgba(255, 144, 118, 0.10)";
            } else if (line.startsWith("@@")) {
              color = "var(--accent-peach)";
            }
            return (
              <pre
                key={idx}
                className="px-2 py-0.5 whitespace-pre-wrap break-all rounded"
                style={{ color, backgroundColor: bg }}
              >
                {line || " "}
              </pre>
            );
          })}
        </div>
      )}
    </div>
  );
}
