"""Build owner-isolated, evidence-grounded context for the Socratic AI Mentor."""

from __future__ import annotations

from analysis.models import MistakeFingerprint, SubmissionMistake
from knowledge.models import UserConceptMastery
from submissions.models import Submission

from .providers import GroundedMentorContext


class ContestLockoutError(Exception):
    """Raised when mentor hints are requested for an active live-contest submission."""


def build_grounded_context(
    user,
    *,
    submission_id: int | None = None,
    fingerprint_id: int | None = None,
    hint_level: int = 1,
    user_question: str = "",
) -> tuple[GroundedMentorContext, Submission | None, MistakeFingerprint | None]:
    submission: Submission | None = None
    fingerprint: MistakeFingerprint | None = None
    findings_payload: list[dict] = []
    source_snippet = ""

    if submission_id is not None:
        submission = (
            Submission.objects.filter(user=user, pk=submission_id)
            .select_related("problem")
            .first()
        )
        if submission is None:
            raise LookupError("Submission not found.")
        if submission.is_contest_submission:
            raise ContestLockoutError(
                "AI Mentor hints are disabled during live contest mode for fair play."
            )
        findings = list(
            SubmissionMistake.objects.filter(submission=submission)
            .select_related("category")
            .order_by("-confidence", "id")[:5]
        )
        findings_payload = [
            {
                "category_code": f.category.code,
                "category_name": f.category.name,
                "epistemic_layer": f.epistemic_layer,
                "start_line": f.start_line,
                "explanation": f.explanation,
                "corrective_action": f.corrective_action,
            }
            for f in findings
        ]
        if submission.source_code:
            source_snippet = "\n".join(submission.source_code.splitlines()[:60])

    if fingerprint_id is not None:
        fingerprint = (
            MistakeFingerprint.objects.filter(user=user, pk=fingerprint_id)
            .select_related("category")
            .first()
        )
        if fingerprint is None:
            raise LookupError("Mistake pattern not found.")

    recurring_qs = (
        MistakeFingerprint.objects.filter(
            user=user,
            is_dismissed=False,
            lifecycle_status__in=[
                MistakeFingerprint.LifecycleStatus.RECURRING,
                MistakeFingerprint.LifecycleStatus.UNDER_REVISION,
            ],
        )
        .select_related("category")
        .order_by("-occurrence_count", "-last_seen_at")
    )
    recurring_payload = [
        {
            "id": fp.id,
            "title": fp.title,
            "category_name": fp.category.name if fp.category_id else "Recurring",
            "occurrence_count": fp.occurrence_count,
        }
        for fp in (
            [fingerprint] + [r for r in recurring_qs[:4] if r.id != fingerprint.id]
            if fingerprint
            else recurring_qs[:4]
        )
    ]

    weak_concepts = [
        {
            "slug": m.concept.slug,
            "name": m.concept.name,
            "proficiency_score": m.proficiency_score,
            "diagnostic_status": m.diagnostic_status,
        }
        for m in UserConceptMastery.objects.filter(
            user=user,
            diagnostic_status__in=[
                UserConceptMastery.DiagnosticStatus.CONCEPTUAL_WEAKNESS,
                UserConceptMastery.DiagnosticStatus.IMPLEMENTATION_WEAKNESS,
            ],
        )
        .select_related("concept")
        .order_by("proficiency_score")[:4]
    ]

    ctx = GroundedMentorContext(
        problem_title=submission.problem.title if submission else "",
        platform=submission.platform if submission else "",
        verdict=submission.verdict if submission else "",
        is_contest_submission=bool(submission and submission.is_contest_submission),
        findings=findings_payload,
        recurring_patterns=recurring_payload,
        weak_concepts=weak_concepts,
        source_snippet=source_snippet,
        hint_level=max(1, min(3, int(hint_level or 1))),
        user_question=user_question or "",
    )
    return ctx, submission, fingerprint
