"""Submission Evolution Analysis comparing failed and improved attempts."""

import difflib
import re
from typing import Optional

from analysis.models import EpistemicLayer, SubmissionAnalysis, SubmissionMistake
from analysis.services import analyze_submission

from .models import Submission

_VERDICT_RANK = {
    "AC": 4.0,
    "PARTIAL": 3.0,
    "WA": 2.0,
    "TLE": 1.5,
    "MLE": 1.5,
    "RE": 1.0,
    "CE": 1.0,
    "UNKNOWN": 0.0,
}

_COMPLEXITY_ORDER = [
    ("o(1)", 1),
    ("o(log", 2),
    ("o(sqrt", 2.5),
    ("o(n log n)", 4),
    ("o(nlogn)", 4),
    ("o(n * log", 4),
    ("o(n + m)", 3.2),
    ("o(n+m)", 3.2),
    ("o(v + e)", 3.2),
    ("o(n)", 3),
    ("o(n^2)", 5),
    ("o(n²)", 5),
    ("o(n*m)", 5),
    ("o(n^3)", 6),
    ("o(n³)", 6),
    ("o(2^n)", 7),
    ("o(n!)", 8),
]


def _complexity_rank(raw: Optional[str]) -> Optional[float]:
    if not raw:
        return None
    norm = re.sub(r"\s+", " ", raw.strip().lower())
    for key, rank in _COMPLEXITY_ORDER:
        if key in norm:
            return float(rank)
    return None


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


def _brief_finding(m: SubmissionMistake) -> dict:
    return {
        "category_code": m.category.code,
        "category_name": m.category.name,
        "rule_code": m.rule_code,
        "epistemic_layer": m.epistemic_layer,
        "start_line": m.start_line,
        "explanation": m.explanation,
    }


def _collect_mistakes(submission: Submission) -> list[SubmissionMistake]:
    return [
        m
        for m in SubmissionMistake.objects.filter(submission=submission).select_related("category")
        if m.epistemic_layer != EpistemicLayer.CONFIRMED_VERDICT
        and m.category.code != "UNKNOWN_INSUFFICIENT_EVIDENCE"
    ]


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


def _assess_approach(
    older: Submission,
    newer: Submission,
    older_analysis: Optional[SubmissionAnalysis],
    newer_analysis: Optional[SubmissionAnalysis],
    resolved: list[dict],
    newly_introduced: list[dict],
) -> dict:
    """Deterministically evaluate whether `newer` is a better, worse, mixed, or same approach."""
    pos_score = 0.0
    neg_score = 0.0
    reasons: list[str] = []

    old_vr = _VERDICT_RANK.get(older.verdict, 0.0)
    new_vr = _VERDICT_RANK.get(newer.verdict, 0.0)
    if new_vr > old_vr:
        pos_score += 2.0
        reasons.append(f"Verdict improved from {older.verdict} to {newer.verdict}.")
    elif new_vr < old_vr:
        neg_score += 2.0
        reasons.append(f"Verdict regressed from {older.verdict} to {newer.verdict}.")

    if (
        older.passed_test_count is not None
        and newer.passed_test_count is not None
        and older.passed_test_count != newer.passed_test_count
    ):
        if newer.passed_test_count > older.passed_test_count:
            pos_score += 1.0
            reasons.append(
                f"Passed more test cases ({older.passed_test_count} → {newer.passed_test_count})."
            )
        else:
            neg_score += 1.0
            reasons.append(
                f"Passed fewer test cases ({older.passed_test_count} → {newer.passed_test_count})."
            )

    old_t = _complexity_rank(older_analysis.estimated_time_complexity if older_analysis else None)
    new_t = _complexity_rank(newer_analysis.estimated_time_complexity if newer_analysis else None)
    if old_t is not None and new_t is not None and old_t != new_t:
        if new_t < old_t:
            pos_score += 1.5
            reasons.append(
                f"Better time complexity ({older_analysis.estimated_time_complexity} → {newer_analysis.estimated_time_complexity})."
            )
        else:
            neg_score += 1.5
            reasons.append(
                f"Worse time complexity ({older_analysis.estimated_time_complexity} → {newer_analysis.estimated_time_complexity})."
            )

    old_s = _complexity_rank(older_analysis.estimated_space_complexity if older_analysis else None)
    new_s = _complexity_rank(newer_analysis.estimated_space_complexity if newer_analysis else None)
    if old_s is not None and new_s is not None and old_s != new_s:
        if new_s < old_s:
            pos_score += 0.75
            reasons.append(
                f"Lower space complexity ({older_analysis.estimated_space_complexity} → {newer_analysis.estimated_space_complexity})."
            )
        else:
            neg_score += 0.5
            reasons.append(
                f"Higher space complexity ({older_analysis.estimated_space_complexity} → {newer_analysis.estimated_space_complexity})."
            )

    if resolved:
        pos_score += 0.75 * len(resolved)
        reasons.append(f"Fixed {len(resolved)} flagged mistake(s).")
    if newly_introduced:
        neg_score += 0.75 * len(newly_introduced)
        reasons.append(f"Introduced {len(newly_introduced)} new flagged issue(s).")

    if (
        older.verdict == newer.verdict
        and older.runtime_ms is not None
        and newer.runtime_ms is not None
        and abs(newer.runtime_ms - older.runtime_ms) >= 5
    ):
        if newer.runtime_ms < older.runtime_ms:
            pos_score += 0.5
            reasons.append(f"Faster runtime ({older.runtime_ms} ms → {newer.runtime_ms} ms).")
        else:
            neg_score += 0.5
            reasons.append(f"Slower runtime ({older.runtime_ms} ms → {newer.runtime_ms} ms).")

    if pos_score > 0 and neg_score == 0:
        status, label = "improved", "Better Approach"
    elif neg_score > 0 and pos_score == 0:
        status, label = "regressed", "Worse Approach"
    elif pos_score > 0 and neg_score > 0:
        if pos_score - neg_score >= 1.25:
            status, label = "improved", "Better Overall"
        elif neg_score - pos_score >= 1.25:
            status, label = "regressed", "Worse Overall"
        else:
            status, label = "mixed", "Mixed Trade-off"
    else:
        status, label = "same", "Similar Approach"
        if not reasons:
            reasons.append("No measurable change in verdict, complexity, or flagged mistakes.")

    return {"status": status, "label": label, "reasons": reasons}


def _compare_pair(
    older: Submission,
    newer: Submission,
    older_analysis: Optional[SubmissionAnalysis],
    newer_analysis: Optional[SubmissionAnalysis],
    older_mistakes: list[SubmissionMistake],
    newer_mistakes: list[SubmissionMistake],
) -> dict:
    old_lines = (older.source_code or "").splitlines()
    new_lines = (newer.source_code or "").splitlines()
    diff_lines = list(
        difflib.unified_diff(
            old_lines,
            new_lines,
            fromfile=f"Attempt #{older.attempt_sequence} ({older.verdict})",
            tofile=f"Attempt #{newer.attempt_sequence} ({newer.verdict})",
            lineterm="",
            n=2,
        )
    )
    lines_added = sum(1 for ln in diff_lines if ln.startswith("+") and not ln.startswith("+++"))
    lines_removed = sum(1 for ln in diff_lines if ln.startswith("-") and not ln.startswith("---"))

    old_by_key = {_non_verdict_finding_key(m): m for m in older_mistakes}
    new_by_key = {_non_verdict_finding_key(m): m for m in newer_mistakes}

    resolved = [_brief_finding(m) for k, m in old_by_key.items() if k not in new_by_key]
    persisting = [_brief_finding(m) for k, m in new_by_key.items() if k in old_by_key]
    newly_introduced = [_brief_finding(m) for k, m in new_by_key.items() if k not in old_by_key]

    assessment = _assess_approach(
        older,
        newer,
        older_analysis,
        newer_analysis,
        resolved,
        newly_introduced,
    )

    complexity_change = {
        "previous_time": older_analysis.estimated_time_complexity if older_analysis else None,
        "current_time": newer_analysis.estimated_time_complexity if newer_analysis else None,
        "previous_space": older_analysis.estimated_space_complexity if older_analysis else None,
        "current_space": newer_analysis.estimated_space_complexity if newer_analysis else None,
    }

    notes: list[str] = []
    if older.verdict != "AC" and newer.verdict == "AC":
        notes.append(
            f"Progressed from {older.verdict} (Attempt #{older.attempt_sequence}) to AC (Attempt #{newer.attempt_sequence})."
        )
    if resolved:
        notes.append(
            f"Resolved {len(resolved)} static/inferred issue(s): {', '.join(r['category_code'] for r in resolved)}."
        )
    if persisting:
        notes.append(f"{len(persisting)} warning/optimization item(s) still remain in the newer attempt.")
    if newly_introduced:
        notes.append(f"{len(newly_introduced)} new static finding(s) appeared in the newer attempt.")
    if not notes:
        notes.append(
            f"Diffed {lines_added} added and {lines_removed} removed lines between Attempt #{older.attempt_sequence} and Attempt #{newer.attempt_sequence}."
        )

    return {
        "unified_diff": diff_lines[:200],
        "diff_truncated": len(diff_lines) > 200,
        "lines_added": lines_added,
        "lines_removed": lines_removed,
        "resolved_findings": resolved,
        "persisting_findings": persisting,
        "newly_introduced_findings": newly_introduced,
        "complexity_change": complexity_change,
        "summary_notes": notes,
        "approach_assessment": assessment,
    }


def compute_submission_evolution(
    current: Submission,
    *,
    previous: Optional[Submission] = None,
) -> dict:
    """
    Compare a submission with both the earlier attempt (evolution into this submission)
    AND the next attempt (what changed afterward and whether it got better or worse).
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

    next_sub = (
        Submission.objects.filter(
            user=current.user,
            problem=current.problem,
            attempt_sequence__gt=current.attempt_sequence,
        )
        .order_by("attempt_sequence", "id")
        .first()
    )

    _ensure_analyzed(current)
    cur_analysis = SubmissionAnalysis.objects.filter(submission=current).first()
    cur_mistakes = _collect_mistakes(current)
    mistake_pointers = [_brief_finding(m) for m in cur_mistakes]

    next_comparison = None
    if next_sub is not None:
        _ensure_analyzed(next_sub)
        next_analysis = SubmissionAnalysis.objects.filter(submission=next_sub).first()
        next_mistakes = _collect_mistakes(next_sub)
        next_pair = _compare_pair(
            current,
            next_sub,
            cur_analysis,
            next_analysis,
            cur_mistakes,
            next_mistakes,
        )
        next_comparison = {
            "next_submission": _serialize_attempt_brief(next_sub, next_analysis),
            **next_pair,
        }

    if previous is None:
        return {
            "has_previous": False,
            "current_submission": _serialize_attempt_brief(current, cur_analysis),
            "previous_submission": None,
            "unified_diff": [],
            "diff_truncated": False,
            "lines_added": 0,
            "lines_removed": 0,
            "resolved_findings": [],
            "persisting_findings": [],
            "newly_introduced_findings": [],
            "complexity_change": None,
            "approach_assessment": {
                "status": "baseline",
                "label": "First Attempt",
                "reasons": [
                    "This is the earliest recorded attempt for this problem."
                ],
            },
            "mistake_pointers": mistake_pointers,
            "has_next": next_comparison is not None,
            "next_comparison": next_comparison,
            "summary_notes": [
                "This is the earliest recorded attempt for this problem; submit a follow-up attempt to track evolution."
            ],
        }

    _ensure_analyzed(previous)
    prev_analysis = SubmissionAnalysis.objects.filter(submission=previous).first()
    prev_mistakes = _collect_mistakes(previous)
    prev_pair = _compare_pair(
        previous,
        current,
        prev_analysis,
        cur_analysis,
        prev_mistakes,
        cur_mistakes,
    )

    return {
        "has_previous": True,
        "previous_submission": _serialize_attempt_brief(previous, prev_analysis),
        "current_submission": _serialize_attempt_brief(current, cur_analysis),
        "mistake_pointers": mistake_pointers,
        "has_next": next_comparison is not None,
        "next_comparison": next_comparison,
        **prev_pair,
    }
