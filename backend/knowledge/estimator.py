"""Documented Bayesian-smoothed proficiency estimation and weakness typology (Module H)."""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from analysis.models import MistakeFingerprint, SubmissionMistake
from submissions.models import Problem, Submission

from .models import Concept, ConceptPrerequisite, ProblemConcept, UserConceptMastery
from .taxonomy import ensure_concepts_seeded, sync_problem_concepts

BASELINE_PROFICIENCY = 0.35
PRIOR_ALPHA_0 = 2.0
RECENCY_LAMBDA_PER_DAY = 0.015
CONFIDENCE_RATE = 0.25

CONCEPTUAL_CATEGORIES = {
    "ALGORITHM_SELECTION",
    "CONCEPTUAL_UNDERSTANDING",
    "COMPLEXITY",
    "RECURSION",
    "DATA_STRUCTURE_SELECTION",
}
IMPLEMENTATION_CATEGORIES = {
    "BOUNDARY_CONDITIONS",
    "INTEGER_OVERFLOW",
    "INITIALIZATION",
    "EDGE_CASES",
    "IMPLEMENTATION_ERROR",
    "MEMORY_MANAGEMENT",
}

SEVERITY_PENALTY_WEIGHTS = {
    "critical": 0.22,
    "high": 0.18,
    "medium": 0.12,
    "low": 0.06,
}


def compute_difficulty_weight(problem: Problem) -> tuple[float, int]:
    """
    Normalize difficulty to [800, 2600] and compute w_p = 0.5 + (clip(d_p, 800, 2600) - 800) / 1800.
    Returns (weight, normalized_numeric_difficulty).
    """
    if problem.difficulty_numeric is not None:
        raw_d = int(problem.difficulty_numeric)
    else:
        label = (problem.difficulty_label or "").strip().lower()
        if "easy" in label:
            raw_d = 1000
        elif "medium" in label:
            raw_d = 1500
        elif "hard" in label:
            raw_d = 2000
        else:
            raw_d = 1400

    clipped = max(800, min(2600, raw_d))
    weight = 0.5 + (clipped - 800) / 1800.0
    return round(weight, 4), raw_d


def compute_recency_decay(submitted_at, now) -> float:
    """Compute lambda_p = exp(-0.015 * delta_days)."""
    delta_days = max(0.0, (now - submitted_at).total_seconds() / 86400.0)
    return round(math.exp(-RECENCY_LAMBDA_PER_DAY * delta_days), 4)


def compute_problem_outcome_score(
    attempts: list[Submission],
    active_mistakes: list[SubmissionMistake],
) -> tuple[float, float, int]:
    """
    Compute per-problem outcome score s_p in [0, 1] per docs/KNOWLEDGE_MAPPING.md:
    - First clean AC on attempt 1: 1.00
    - AC on attempt m > 1: max(0.45, 1.00 - 0.15 * (m - 1))
    - No AC: 0.00
    - Subtract min(0.35, sum(severity_weight * confidence)) for non-dismissed findings.
    Returns (final_s_p, mistake_penalty, first_ac_attempt_index_or_0).
    """
    ordered = sorted(attempts, key=lambda s: (s.submitted_at, s.attempt_sequence, s.id))
    first_ac_pos = 0
    for idx, sub in enumerate(ordered, start=1):
        if sub.verdict == Submission.Verdict.AC:
            first_ac_pos = idx
            break

    if first_ac_pos == 0:
        base_score = 0.0
    elif first_ac_pos == 1:
        base_score = 1.0
    else:
        base_score = max(0.45, 1.0 - 0.15 * (first_ac_pos - 1))

    # Deduplicate findings per (rule_code, start_line) so re-analysis/retries never double-count.
    # Ignore optional advisory optimization suggestions & low-confidence (< 0.65) speculation so
    # accepted/clean solutions with improvement hints never get penalized as mastery errors.
    # Also decay penalties by 0.5x when the learner subsequently solved the problem with AC.
    from analysis.models import EpistemicLayer

    deduped_mistakes: dict[tuple[str, int | None], SubmissionMistake] = {}
    for m in active_mistakes:
        if m.category.is_verdict_category:
            continue
        if m.user_feedback_status == SubmissionMistake.FeedbackStatus.DISMISSED:
            continue
        if m.epistemic_layer == EpistemicLayer.OPTIMIZATION_OPPORTUNITY:
            continue
        if float(m.confidence) < 0.65 and m.user_feedback_status == SubmissionMistake.FeedbackStatus.PENDING:
            continue
        key = (m.rule_code, m.start_line)
        prev = deduped_mistakes.get(key)
        if prev is None or float(m.confidence) > float(prev.confidence):
            deduped_mistakes[key] = m

    penalty_sum = 0.0
    for m in deduped_mistakes.values():
        sev = (
            m.fingerprint.severity
            if m.fingerprint_id and m.fingerprint
            else ("high" if m.confidence >= 0.8 else "medium")
        )
        weight = SEVERITY_PENALTY_WEIGHTS.get(sev, 0.10)
        penalty_sum += weight * float(m.confidence)

    if first_ac_pos > 0:
        penalty_sum *= 0.5

    penalty = min(0.35, round(penalty_sum, 4))
    final_score = max(0.0, round(base_score - penalty, 4))
    return final_score, penalty, first_ac_pos


def classify_diagnostic_status(
    *,
    distinct_problems: int,
    proficiency_score: float,
    confidence: float,
    conceptual_errors: int,
    implementation_errors: int,
    partial_wa_count: int,
    recurring_fp_count: int,
    last_practiced_at,
    now,
) -> str:
    """
    Deterministic diagnostic typology separating:
    INSUFFICIENT_DATA, CONCEPTUAL_WEAKNESS, IMPLEMENTATION_WEAKNESS,
    LIMITED_PRACTICE, and PROFICIENT.
    """
    if distinct_problems < 3:
        return UserConceptMastery.DiagnosticStatus.INSUFFICIENT_DATA

    if conceptual_errors > 0 and (
        proficiency_score < 55.0 or conceptual_errors > implementation_errors
    ):
        if proficiency_score < 70.0:
            return UserConceptMastery.DiagnosticStatus.CONCEPTUAL_WEAKNESS

    if (implementation_errors > 0 or partial_wa_count > 0) and proficiency_score < 70.0:
        return UserConceptMastery.DiagnosticStatus.IMPLEMENTATION_WEAKNESS

    # If recurring mistakes remain active even at higher raw proficiency, surface weakness
    # rather than hiding behind LIMITED_PRACTICE.
    if recurring_fp_count > 0:
        return (
            UserConceptMastery.DiagnosticStatus.CONCEPTUAL_WEAKNESS
            if conceptual_errors > implementation_errors
            else UserConceptMastery.DiagnosticStatus.IMPLEMENTATION_WEAKNESS
        )

    if (
        proficiency_score >= 70.0
        and confidence >= 0.65
        and recurring_fp_count == 0
    ):
        stale = last_practiced_at is not None and (now - last_practiced_at) > timedelta(days=30)
        if not stale:
            return UserConceptMastery.DiagnosticStatus.PROFICIENT

    return UserConceptMastery.DiagnosticStatus.LIMITED_PRACTICE


def recompute_user_knowledge_map(
    user,
    *,
    now=None,
) -> list[UserConceptMastery]:
    """
    Evaluate all 18 canonical concepts for `user` using documented Bayesian smoothing,
    recency decay, difficulty weighting, and weakness classification.
    """
    ref_now = now or timezone.now()
    concepts_by_slug = ensure_concepts_seeded()

    submissions = list(
        Submission.objects.filter(user=user)
        .select_related("problem")
        .order_by("submitted_at", "attempt_sequence", "id")
    )

    # Ensure ProblemConcept links are populated for every attempted problem
    seen_problems: dict[int, Problem] = {}
    for sub in submissions:
        seen_problems[sub.problem_id] = sub.problem

    existing_links = defaultdict(list)
    for link in ProblemConcept.objects.filter(problem_id__in=seen_problems.keys()).select_related("concept"):
        existing_links[link.problem_id].append(link.concept)

    problem_to_concepts: dict[int, list[Concept]] = {}
    for pid, prob in seen_problems.items():
        if pid in existing_links and existing_links[pid]:
            problem_to_concepts[pid] = existing_links[pid]
        else:
            problem_to_concepts[pid] = sync_problem_concepts(prob, concepts_by_slug)

    # Group submissions by concept -> problem_id
    concept_problems: dict[int, dict[int, list[Submission]]] = defaultdict(lambda: defaultdict(list))
    for sub in submissions:
        for concept in problem_to_concepts.get(sub.problem_id, []):
            concept_problems[concept.id][sub.problem_id].append(sub)

    # Preload non-dismissed findings for this user's submissions
    mistakes_by_problem: dict[int, list[SubmissionMistake]] = defaultdict(list)
    all_mistakes = (
        SubmissionMistake.objects.filter(submission__user=user)
        .exclude(user_feedback_status=SubmissionMistake.FeedbackStatus.DISMISSED)
        .select_related("category", "reclassified_category", "fingerprint", "submission")
    )
    for m in all_mistakes:
        mistakes_by_problem[m.submission.problem_id].append(m)

    # Active recurring fingerprints mapped to concept slugs
    recurring_fps = list(
        MistakeFingerprint.objects.filter(
            user=user,
            is_dismissed=False,
            lifecycle_status=MistakeFingerprint.LifecycleStatus.RECURRING,
        )
    )

    results: list[UserConceptMastery] = []
    with transaction.atomic():
        for concept in sorted(concepts_by_slug.values(), key=lambda c: (c.difficulty_tier, c.id)):
            prob_map = concept_problems.get(concept.id, {})
            distinct_problems = len(prob_map)
            confidence = round(1.0 - math.exp(-CONFIDENCE_RATE * distinct_problems), 4)

            if distinct_problems == 0:
                mastery, _ = UserConceptMastery.objects.update_or_create(
                    user=user,
                    concept=concept,
                    defaults={
                        "proficiency_score": round(BASELINE_PROFICIENCY * 100.0, 2),
                        "evidence_confidence": 0.0,
                        "diagnostic_status": UserConceptMastery.DiagnosticStatus.INSUFFICIENT_DATA,
                        "attempts_count": 0,
                        "distinct_problems_count": 0,
                        "accepted_count": 0,
                        "mistake_count": 0,
                        "recurring_fingerprint_count": 0,
                        "last_practiced_at": None,
                        "score_breakdown": {
                            "formula": "bayesian_smoothed_weighted_outcome",
                            "alpha0": PRIOR_ALPHA_0,
                            "baseline": BASELINE_PROFICIENCY,
                            "weight_sum": 0.0,
                            "weighted_success_sum": 0.0,
                            "conceptual_errors": 0,
                            "implementation_errors": 0,
                            "problem_samples": [],
                        },
                    },
                )
                results.append(mastery)
                continue

            total_attempts = 0
            total_accepted = 0
            weighted_sum = 0.0
            weighted_success_sum = 0.0
            conceptual_errors = 0
            implementation_errors = 0
            partial_wa_count = 0
            total_mistakes = 0
            last_practiced_at = None
            problem_samples: list[dict] = []

            for pid, attempts in prob_map.items():
                problem = seen_problems[pid]
                total_attempts += len(attempts)
                has_ac = any(s.verdict == Submission.Verdict.AC for s in attempts)
                if has_ac:
                    total_accepted += 1

                if any(
                    s.verdict == Submission.Verdict.WA
                    and s.passed_test_count is not None
                    and s.passed_test_count > 0
                    for s in attempts
                ):
                    partial_wa_count += 1

                latest_sub = max(attempts, key=lambda s: s.submitted_at)
                if last_practiced_at is None or latest_sub.submitted_at > last_practiced_at:
                    last_practiced_at = latest_sub.submitted_at

                from analysis.models import EpistemicLayer

                prob_mistakes = mistakes_by_problem.get(pid, [])
                for m in prob_mistakes:
                    if m.category.is_verdict_category:
                        continue
                    if m.epistemic_layer == EpistemicLayer.OPTIMIZATION_OPPORTUNITY:
                        continue
                    if float(m.confidence) < 0.65 and m.user_feedback_status == SubmissionMistake.FeedbackStatus.PENDING:
                        continue
                    total_mistakes += 1
                    eff_code = (
                        m.reclassified_category.code
                        if m.reclassified_category_id and m.reclassified_category
                        else m.category.code
                    )
                    if eff_code in CONCEPTUAL_CATEGORIES:
                        conceptual_errors += 1
                    elif eff_code in IMPLEMENTATION_CATEGORIES:
                        implementation_errors += 1

                s_p, penalty_p, first_ac = compute_problem_outcome_score(attempts, prob_mistakes)
                w_p, norm_diff = compute_difficulty_weight(problem)
                lam_p = compute_recency_decay(latest_sub.submitted_at, ref_now)

                eff_weight = w_p * lam_p
                weighted_sum += eff_weight
                weighted_success_sum += eff_weight * s_p

                problem_samples.append(
                    {
                        "problem_id": pid,
                        "external_id": problem.external_id,
                        "title": problem.title,
                        "difficulty": norm_diff,
                        "attempts": len(attempts),
                        "first_ac_attempt": first_ac or None,
                        "outcome_score": s_p,
                        "difficulty_weight": w_p,
                        "recency_decay": lam_p,
                        "mistake_penalty": penalty_p,
                    }
                )

            proficiency = 100.0 * (
                (PRIOR_ALPHA_0 * BASELINE_PROFICIENCY + weighted_success_sum)
                / (PRIOR_ALPHA_0 + weighted_sum)
            )
            proficiency = round(max(0.0, min(100.0, proficiency)), 2)

            concept_name_lower = concept.slug.lower()
            matching_recurring = 0
            for fp in recurring_fps:
                fp_slugs = {
                    s for s in _extract_fp_concept_slugs(fp.related_concepts or [])
                }
                if concept_name_lower in fp_slugs:
                    matching_recurring += 1

            status_code = classify_diagnostic_status(
                distinct_problems=distinct_problems,
                proficiency_score=proficiency,
                confidence=confidence,
                conceptual_errors=conceptual_errors,
                implementation_errors=implementation_errors,
                partial_wa_count=partial_wa_count,
                recurring_fp_count=matching_recurring,
                last_practiced_at=last_practiced_at,
                now=ref_now,
            )

            mastery, _ = UserConceptMastery.objects.update_or_create(
                user=user,
                concept=concept,
                defaults={
                    "proficiency_score": proficiency,
                    "evidence_confidence": confidence,
                    "diagnostic_status": status_code,
                    "attempts_count": total_attempts,
                    "distinct_problems_count": distinct_problems,
                    "accepted_count": total_accepted,
                    "mistake_count": total_mistakes,
                    "recurring_fingerprint_count": matching_recurring,
                    "last_practiced_at": last_practiced_at,
                    "score_breakdown": {
                        "formula": "bayesian_smoothed_weighted_outcome",
                        "alpha0": PRIOR_ALPHA_0,
                        "baseline": BASELINE_PROFICIENCY,
                        "weight_sum": round(weighted_sum, 4),
                        "weighted_success_sum": round(weighted_success_sum, 4),
                        "conceptual_errors": conceptual_errors,
                        "implementation_errors": implementation_errors,
                        "problem_samples": problem_samples[:15],
                    },
                },
            )
            results.append(mastery)

    return results


def _extract_fp_concept_slugs(raw_tags: list[str]) -> list[str]:
    from .taxonomy import normalize_tags_to_concept_slugs

    return normalize_tags_to_concept_slugs(raw_tags)


def build_concept_detail_payload(user, concept_slug: str) -> tuple[UserConceptMastery, list[dict], list[MistakeFingerprint]]:
    """Fetch UserConceptMastery + prerequisite mastery statuses + related fingerprints."""
    mastery = (
        UserConceptMastery.objects.filter(user=user, concept__slug=concept_slug)
        .select_related("concept")
        .first()
    )
    if mastery is None:
        recompute_user_knowledge_map(user)
        mastery = (
            UserConceptMastery.objects.filter(user=user, concept__slug=concept_slug)
            .select_related("concept")
            .first()
        )
    if mastery is None:
        raise Concept.DoesNotExist(f"Unknown concept '{concept_slug}'")

    prereq_edges = ConceptPrerequisite.objects.filter(concept=mastery.concept).select_related(
        "prerequisite"
    )
    prereq_ids = [e.prerequisite_id for e in prereq_edges]
    prereq_masteries = {
        m.concept_id: m
        for m in UserConceptMastery.objects.filter(user=user, concept_id__in=prereq_ids).select_related("concept")
    }
    prerequisites = []
    for edge in prereq_edges:
        pm = prereq_masteries.get(edge.prerequisite_id)
        prerequisites.append(
            {
                "slug": edge.prerequisite.slug,
                "name": edge.prerequisite.name,
                "weight": edge.weight,
                "proficiency_score": pm.proficiency_score if pm else 35.0,
                "diagnostic_status": pm.diagnostic_status if pm else "INSUFFICIENT_DATA",
            }
        )

    related_fps: list[MistakeFingerprint] = []
    for fp in MistakeFingerprint.objects.filter(user=user, is_dismissed=False).select_related("category"):
        if concept_slug in _extract_fp_concept_slugs(fp.related_concepts or []):
            related_fps.append(fp)

    return mastery, prerequisites, related_fps
