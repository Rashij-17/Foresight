"""Submission Evolution Analysis comparing failed and improved attempts."""

import difflib
from typing import Optional

from analysis.models import EpistemicLayer, SubmissionAnalysis, SubmissionMistake
from analysis.services import analyze_submission

from .models import Submission


def _ensure_analyzed(submission: Submission) -> None:
    if submission.source_code and submission.language in {
        Submission.Language.CPP,
        Submission.Language.PYTHON,
        Submission.Language.JAVA,
    }:
        if not SubmissionAnalysis.objects.filter(submission=submission).exists():
            analyze_submission(submission, run_external=False)


def _non_verdict_finding_key(finding: SubmissionMistake) -> tuple[str, str, int | None]:
    return (finding.category.code, finding.rule_code, finding.start_line)


def _serialize_attempt_brief(sub: Submission, analysis: Optional[SubmissionAnalysis]) -> dict:
    return {
        "id": sub.id,
        "attempt_sequence": sub.attempt_sequence,
        "verdict": sub.verdict,
        "language": sub.language,
        "runtime_ms": sub.runtime_ms,
        "memory_kb": sub.memory_kb,
        "passed_test_count": sub.passed_test_count,
        "submitted_at": sub.submitted_at.isoformat(),
        "estimated_time_complexity": analysis.estimated_time_complexity if analysis else None,
        "estimated_space_complexity": analysis.estimated_space_complexity if analysis else None,
        "ast_metrics": analysis.ast_metrics if analysis else {},
    }


def compute_submission_evolution(
    current: Submission,
    *,
    previous: Optional[Submission] = None,
) -> dict:
    """
    Compare a submission with an earlier attempt on the same problem to surface
    how the code, static findings, and complexity evolved.
    """
    if previous is None:
        previous = (
            Submission.objects.filter(
                user=current.user,
                problem=current.problem,
                attempt_sequence__lt=current.attempt_sequence,
            )
            .order_by("-attempt_sequence", "-id")
            .first()
        )

    _ensure_analyzed(current)
    cur_analysis = SubmissionAnalysis.objects.filter(submission=current).first()

    if previous is None:
        return {
            "has_previous": False,
            "current_submission": _serialize_attempt_brief(current, cur_analysis),
            "previous_submission": None,
            "unified_diff": [],
            "lines_added": 0,
            "lines_removed": 0,
            "resolved_findings": [],
            "persisting_findings": [],
            "newly_introduced_findings": [],
            "complexity_change": None,
            "summary_notes": [
                "This is the earliest recorded attempt for this problem; submit a follow-up attempt to track evolution."
            ],
        }

    _ensure_analyzed(previous)
    prev_analysis = SubmissionAnalysis.objects.filter(submission=previous).first()

    prev_lines = (previous.source_code or "").splitlines()
    cur_lines = (current.source_code or "").splitlines()
    diff_lines = list(
        difflib.unified_diff(
            prev_lines,
            cur_lines,
            fromfile=f"Attempt #{previous.attempt_sequence} ({previous.verdict})",
            tofile=f"Attempt #{current.attempt_sequence} ({current.verdict})",
            lineterm="",
            n=2,
        )
    )
    lines_added = sum(1 for ln in diff_lines if ln.startswith("+") and not ln.startswith("+++"))
    lines_removed = sum(1 for ln in diff_lines if ln.startswith("-") and not ln.startswith("---"))

    prev_mistakes = [
        m
        for m in SubmissionMistake.objects.filter(submission=previous).select_related("category")
        if m.epistemic_layer != EpistemicLayer.CONFIRMED_VERDICT
        and m.category.code != "UNKNOWN_INSUFFICIENT_EVIDENCE"
    ]
    cur_mistakes = [
        m
        for m in SubmissionMistake.objects.filter(submission=current).select_related("category")
        if m.epistemic_layer != EpistemicLayer.CONFIRMED_VERDICT
        and m.category.code != "UNKNOWN_INSUFFICIENT_EVIDENCE"
    ]

    prev_by_key = {_non_verdict_finding_key(m): m for m in prev_mistakes}
    cur_by_key = {_non_verdict_finding_key(m): m for m in cur_mistakes}

    def _brief(m: SubmissionMistake) -> dict:
        return {
            "category_code": m.category.code,
            "category_name": m.category.name,
            "rule_code": m.rule_code,
            "epistemic_layer": m.epistemic_layer,
            "start_line": m.start_line,
            "explanation": m.explanation,
        }

    resolved = [_brief(m) for k, m in prev_by_key.items() if k not in cur_by_key]
    persisting = [_brief(m) for k, m in cur_by_key.items() if k in prev_by_key]
    newly_introduced = [_brief(m) for k, m in cur_by_key.items() if k not in prev_by_key]

    complexity_change = {
        "previous_time": prev_analysis.estimated_time_complexity if prev_analysis else None,
        "current_time": cur_analysis.estimated_time_complexity if cur_analysis else None,
        "previous_space": prev_analysis.estimated_space_complexity if prev_analysis else None,
        "current_space": cur_analysis.estimated_space_complexity if cur_analysis else None,
    }

    notes: list[str] = []
    if previous.verdict != "AC" and current.verdict == "AC":
        notes.append(f"Progressed from {previous.verdict} (Attempt #{previous.attempt_sequence}) to AC (Attempt #{current.attempt_sequence}).")
    if resolved:
        resolved_names = ", ".join(r["category_code"] for r in resolved)
        notes.append(f"Resolved {len(resolved)} static/inferred issue(s): {resolved_names}.")
    if persisting:
        notes.append(f"{len(persisting)} warning/optimization item(s) still remain in the newer attempt.")
    if newly_introduced:
        notes.append(f"{len(newly_introduced)} new static finding(s) appeared in the newer attempt.")
    if not notes:
        notes.append(
            f"Diffed {lines_added} added and {lines_removed} removed lines between Attempt #{previous.attempt_sequence} and Attempt #{current.attempt_sequence}."
        )

    return {
        "has_previous": True,
        "previous_submission": _serialize_attempt_brief(previous, prev_analysis),
        "current_submission": _serialize_attempt_brief(current, cur_analysis),
        "unified_diff": diff_lines[:200],
        "diff_truncated": len(diff_lines) > 200,
        "lines_added": lines_added,
        "lines_removed": lines_removed,
        "resolved_findings": resolved,
        "persisting_findings": persisting,
        "newly_introduced_findings": newly_introduced,
        "complexity_change": complexity_change,
        "summary_notes": notes,
    }
