"""Static + metadata feature extraction preserving NULL vs 0 telemetry fidelity."""

from __future__ import annotations

from analysis.models import SubmissionAnalysis
from submissions.models import Submission

FEATURE_NAMES: list[str] = [
    "verdict_wa",
    "verdict_tle",
    "verdict_mle",
    "verdict_re",
    "verdict_ce",
    "verdict_ac",
    "runtime_ms",
    "runtime_missing",
    "memory_kb",
    "memory_missing",
    "difficulty_numeric",
    "difficulty_missing",
    "attempt_sequence",
    "max_loop_depth",
    "loop_count",
    "has_recursion",
    "has_memoization",
    "source_line_count",
    "has_source",
]


def extract_submission_features(
    submission: Submission,
    analysis: SubmissionAnalysis | None = None,
) -> list[float]:
    verdict = submission.verdict or ""
    runtime_missing = 1.0 if submission.runtime_ms is None else 0.0
    memory_missing = 1.0 if submission.memory_kb is None else 0.0
    diff_raw = submission.problem.difficulty_numeric if submission.problem_id else None
    diff_missing = 1.0 if diff_raw is None else 0.0

    metrics = analysis.ast_metrics if (analysis and isinstance(analysis.ast_metrics, dict)) else {}
    src = submission.source_code or ""
    line_count = float(len(src.splitlines())) if src else 0.0

    return [
        1.0 if verdict == Submission.Verdict.WA else 0.0,
        1.0 if verdict == Submission.Verdict.TLE else 0.0,
        1.0 if verdict == Submission.Verdict.MLE else 0.0,
        1.0 if verdict == Submission.Verdict.RE else 0.0,
        1.0 if verdict == Submission.Verdict.CE else 0.0,
        1.0 if verdict == Submission.Verdict.AC else 0.0,
        0.0 if submission.runtime_ms is None else float(submission.runtime_ms),
        runtime_missing,
        0.0 if submission.memory_kb is None else float(submission.memory_kb),
        memory_missing,
        0.0 if diff_raw is None else float(diff_raw),
        diff_missing,
        float(submission.attempt_sequence or 1),
        float(metrics.get("max_loop_depth", 0) or 0),
        float(metrics.get("loop_count", 0) or 0),
        1.0 if metrics.get("has_recursion") else 0.0,
        1.0 if metrics.get("has_memoization") else 0.0,
        line_count,
        1.0 if src.strip() else 0.0,
    ]
