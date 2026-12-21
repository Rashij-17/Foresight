"""Documented Bayesian-smoothed proficiency estimation, historical coverage tracking,
platform filtering, and weakness typology (Module H)."""

from __future__ import annotations

import math
from collections import Counter, defaultdict
from datetime import timedelta
from typing import Any, Optional

from django.db import transaction
from django.utils import timezone

from analysis.models import EpistemicLayer, MistakeFingerprint, SubmissionMistake
from recommendations.models import RecommendationItem
from submissions.models import HistoricalProblemProgress, Problem, Submission

from .models import Concept, ConceptPrerequisite, ProblemConcept, UserConceptMastery
from .taxonomy import (
    bulk_sync_problem_concepts,
    ensure_concepts_seeded,
    normalize_tags_to_concept_slugs,
    normalize_tags_to_topic_labels,
)

BASELINE_PROFICIENCY = 0.35
PRIOR_ALPHA_0 = 2.0
RECENCY_LAMBDA_PER_DAY = 0.015
CONFIDENCE_RATE = 0.25
VALID_PLATFORM_FILTERS = {"all", "leetcode", "codeforces", "codechef", "geeksforgeeks", "hackerrank", "atcoder", "other"}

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


def normalize_platform_filter(raw: Optional[str]) -> str:
    clean = (raw or "all").strip().lower()
    return clean if clean in VALID_PLATFORM_FILTERS else "all"


def classify_difficulty_band(problem: Problem) -> str:
    """Classify a problem into easy/medium/hard/unknown without fabricating missing values."""
    label = (problem.difficulty_label or "").strip().lower()
    if "easy" in label:
        return "easy"
    if "medium" in label:
        return "medium"
    if "hard" in label:
        return "hard"
    if problem.difficulty_numeric is not None:
        num = int(problem.difficulty_numeric)
        if num <= 1200:
            return "easy"
        if num <= 1700:
            return "medium"
        return "hard"
    return "unknown"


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

    if recurring_fp_count > 0:
        return (
            UserConceptMastery.DiagnosticStatus.CONCEPTUAL_WEAKNESS
            if conceptual_errors > implementation_errors
            else UserConceptMastery.DiagnosticStatus.IMPLEMENTATION_WEAKNESS
        )

    if proficiency_score >= 70.0 and confidence >= 0.65 and recurring_fp_count == 0:
        stale = last_practiced_at is not None and (now - last_practiced_at) > timedelta(days=30)
        if not stale:
            return UserConceptMastery.DiagnosticStatus.PROFICIENT

    return UserConceptMastery.DiagnosticStatus.LIMITED_PRACTICE


def _extract_fp_concept_slugs(raw_tags: list[str]) -> list[str]:
    return normalize_tags_to_concept_slugs(raw_tags)


def _compute_concept_states_for_user(
    user,
    *,
    platform: str = "all",
    now=None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Compute full concept mastery + honest historical coverage states for `user`,
    optionally scoped to a single platform (`leetcode`, `codeforces`, etc.).
    """
    ref_now = now or timezone.now()
    norm_platform = normalize_platform_filter(platform)
    concepts_by_slug = ensure_concepts_seeded()
    ordered_concepts = sorted(concepts_by_slug.values(), key=lambda c: (c.difficulty_tier, c.id))

    subs_qs = Submission.objects.filter(user=user).select_related("problem").order_by(
        "submitted_at", "attempt_sequence", "id"
    )
    hist_qs = HistoricalProblemProgress.objects.filter(user=user).select_related("problem")

    if norm_platform != "all":
        subs_qs = subs_qs.filter(platform=norm_platform)
        hist_qs = hist_qs.filter(platform=norm_platform)

    submissions = list(subs_qs)
    historical_records = list(hist_qs)

    # Map all involved problems cleanly without N+1 queries
    seen_problems: dict[int, Problem] = {}
    for sub in submissions:
        seen_problems[sub.problem_id] = sub.problem
    for hist in historical_records:
        seen_problems[hist.problem_id] = hist.problem

    existing_links: dict[int, list[Concept]] = defaultdict(list)
    if seen_problems:
        for link in ProblemConcept.objects.filter(problem_id__in=seen_problems.keys()).select_related("concept"):
            existing_links[link.problem_id].append(link.concept)

        missing_link_problems = [
            prob for pid, prob in seen_problems.items() if not existing_links.get(pid) and (prob.raw_tags or [])
        ]
        if missing_link_problems:
            bulk_sync_problem_concepts(missing_link_problems, concepts_by_slug)
            existing_links.clear()
            for link in ProblemConcept.objects.filter(problem_id__in=seen_problems.keys()).select_related("concept"):
                existing_links[link.problem_id].append(link.concept)

    untagged_problems_count = sum(
        1 for prob in seen_problems.values() if not existing_links.get(prob.id)
    )

    # Group detailed submissions and historical progress by concept -> problem_id
    concept_sub_problems: dict[int, dict[int, list[Submission]]] = defaultdict(lambda: defaultdict(list))
    for sub in submissions:
        for concept in existing_links.get(sub.problem_id, []):
            concept_sub_problems[concept.id][sub.problem_id].append(sub)

    concept_hist_problems: dict[int, dict[int, HistoricalProblemProgress]] = defaultdict(dict)
    for hist in historical_records:
        for concept in existing_links.get(hist.problem_id, []):
            concept_hist_problems[concept.id][hist.problem_id] = hist

    # Preload non-dismissed findings strictly scoped to matching submissions
    mistakes_by_problem: dict[int, list[SubmissionMistake]] = defaultdict(list)
    mistakes_qs = (
        SubmissionMistake.objects.filter(submission__user=user)
        .exclude(user_feedback_status=SubmissionMistake.FeedbackStatus.DISMISSED)
        .select_related("category", "reclassified_category", "fingerprint", "submission")
    )
    if norm_platform != "all":
        mistakes_qs = mistakes_qs.filter(submission__platform=norm_platform)
    for m in mistakes_qs:
        mistakes_by_problem[m.submission.problem_id].append(m)

    recurring_fps = list(
        MistakeFingerprint.objects.filter(
            user=user,
            is_dismissed=False,
            lifecycle_status=MistakeFingerprint.LifecycleStatus.RECURRING,
        )
    )
    fp_slug_sets = [set(_extract_fp_concept_slugs(fp.related_concepts or [])) for fp in recurring_fps]

    # Global platform totals (for UI filter badges)
    all_user_sub_platforms = set(
        Submission.objects.filter(user=user).values_list("platform", flat=True)
    )
    all_user_hist_platforms = set(
        HistoricalProblemProgress.objects.filter(user=user).values_list("platform", flat=True)
    )
    available_platforms = sorted(all_user_sub_platforms.union(all_user_hist_platforms))

    global_solved_ids: set[int] = set()
    global_attempted_ids: set[int] = set()
    global_hist_only_ids: set[int] = set()
    detailed_ids = {s.problem_id for s in submissions}

    for s in submissions:
        global_attempted_ids.add(s.problem_id)
        if s.verdict == Submission.Verdict.AC:
            global_solved_ids.add(s.problem_id)
    for h in historical_records:
        global_attempted_ids.add(h.problem_id)
        if h.solved:
            global_solved_ids.add(h.problem_id)
        if h.problem_id not in detailed_ids:
            global_hist_only_ids.add(h.problem_id)

    concept_states: list[dict[str, Any]] = []
    for concept in ordered_concepts:
        sub_prob_map = concept_sub_problems.get(concept.id, {})
        hist_prob_map = concept_hist_problems.get(concept.id, {})

        all_prob_ids = set(sub_prob_map.keys()).union(hist_prob_map.keys())
        detailed_distinct = len(sub_prob_map)
        historical_only_ids = set(hist_prob_map.keys()) - set(sub_prob_map.keys())
        historical_only_solved = sum(1 for pid in historical_only_ids if hist_prob_map[pid].solved)

        # Evidence confidence is strictly driven by detailed attempt history (never inflated by solved-only records).
        confidence = round(1.0 - math.exp(-CONFIDENCE_RATE * detailed_distinct), 4)

        platform_breakdown: dict[str, dict[str, int]] = defaultdict(
            lambda: {"solved": 0, "attempted": 0, "historical_only": 0, "detailed": 0}
        )
        difficulty_dist = {"easy": 0, "medium": 0, "hard": 0, "unknown": 0}
        verdict_counts: Counter[str] = Counter()
        sub_topics_counter: Counter[str] = Counter()

        unique_solved = 0
        unique_attempted = len(all_prob_ids)
        detailed_solved = 0
        first_attempt_total = 0
        first_attempt_ac = 0
        total_attempts = 0
        total_accepted_submissions = 0
        weighted_sum = 0.0
        weighted_success_sum = 0.0
        conceptual_errors = 0
        implementation_errors = 0
        partial_wa_count = 0
        total_mistakes = 0
        last_practiced_at = None
        problem_samples: list[dict[str, Any]] = []

        for pid in all_prob_ids:
            problem = seen_problems[pid]
            attempts = sub_prob_map.get(pid, [])
            hist = hist_prob_map.get(pid)
            has_detailed = bool(attempts)
            has_ac = any(s.verdict == Submission.Verdict.AC for s in attempts)
            is_solved = has_ac or bool(hist and hist.solved)

            if is_solved:
                unique_solved += 1
            if has_ac:
                detailed_solved += 1

            p_entry = platform_breakdown[problem.platform]
            p_entry["attempted"] += 1
            if is_solved:
                p_entry["solved"] += 1
            if has_detailed:
                p_entry["detailed"] += 1
            else:
                p_entry["historical_only"] += 1

            band = classify_difficulty_band(problem)
            difficulty_dist[band] += 1

            for tlabel in normalize_tags_to_topic_labels(problem.raw_tags):
                sub_topics_counter[tlabel] += 1

            if has_detailed:
                ordered_att = sorted(attempts, key=lambda s: (s.submitted_at, s.attempt_sequence, s.id))
                total_attempts += len(ordered_att)
                first_attempt_total += 1
                if ordered_att[0].verdict == Submission.Verdict.AC:
                    first_attempt_ac += 1
                for s in ordered_att:
                    verdict_counts[s.verdict] += 1
                    if s.verdict == Submission.Verdict.AC:
                        total_accepted_submissions += 1

                if any(
                    s.verdict == Submission.Verdict.WA
                    and s.passed_test_count is not None
                    and s.passed_test_count > 0
                    for s in ordered_att
                ):
                    partial_wa_count += 1

                latest_dt = ordered_att[-1].submitted_at
                if last_practiced_at is None or latest_dt > last_practiced_at:
                    last_practiced_at = latest_dt

                prob_mistakes = mistakes_by_problem.get(pid, [])
                for m in prob_mistakes:
                    if m.category.is_verdict_category:
                        continue
                    if m.epistemic_layer == EpistemicLayer.OPTIMIZATION_OPPORTUNITY:
                        continue
                    if (
                        float(m.confidence) < 0.65
                        and m.user_feedback_status == SubmissionMistake.FeedbackStatus.PENDING
                    ):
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

                s_p, penalty_p, first_ac = compute_problem_outcome_score(ordered_att, prob_mistakes)
                w_p, norm_diff = compute_difficulty_weight(problem)
                lam_p = compute_recency_decay(latest_dt, ref_now)
                eff_weight = w_p * lam_p
                weighted_sum += eff_weight
                weighted_success_sum += eff_weight * s_p

                problem_samples.append(
                    {
                        "problem_id": pid,
                        "external_id": problem.external_id,
                        "title": problem.title,
                        "platform": problem.platform,
                        "canonical_url": problem.canonical_url,
                        "difficulty": norm_diff,
                        "difficulty_label": problem.difficulty_label,
                        "attempts": len(ordered_att),
                        "first_ac_attempt": first_ac or None,
                        "outcome_score": s_p,
                        "difficulty_weight": w_p,
                        "recency_decay": lam_p,
                        "mistake_penalty": penalty_p,
                        "source_mode": "reconciled" if hist else "detailed",
                        "last_practiced_at": latest_dt.isoformat(),
                    }
                )
            elif hist is not None and hist.solved_at is not None:
                if last_practiced_at is None or hist.solved_at > last_practiced_at:
                    last_practiced_at = hist.solved_at

        # Proficiency uses ONLY detailed Submission records (never fabricates historical-only solves as 1st-attempt ACs).
        if detailed_distinct > 0:
            proficiency = 100.0 * (
                (PRIOR_ALPHA_0 * BASELINE_PROFICIENCY + weighted_success_sum)
                / (PRIOR_ALPHA_0 + weighted_sum)
            )
            proficiency = round(max(0.0, min(100.0, proficiency)), 2)
            proficiency_available = True
            accuracy_percent = (
                round((total_accepted_submissions / total_attempts) * 100.0, 1)
                if total_attempts > 0
                else None
            )
            first_attempt_ac_rate = (
                round((first_attempt_ac / first_attempt_total) * 100.0, 1)
                if first_attempt_total > 0
                else None
            )
        else:
            proficiency = round(BASELINE_PROFICIENCY * 100.0, 2)
            proficiency_available = False
            accuracy_percent = None
            first_attempt_ac_rate = None

        if detailed_distinct > 0 and historical_only_ids:
            evidence_mode = "mixed"
        elif detailed_distinct > 0:
            evidence_mode = "detailed"
        elif unique_attempted > 0:
            evidence_mode = "historical_only"
        else:
            evidence_mode = "none"

        matching_recurring = 0
        if norm_platform == "all":
            matching_recurring = sum(1 for slugs in fp_slug_sets if concept.slug in slugs)
        else:
            # For single-platform views, only count recurring fingerprints evidenced on that platform
            plat_fp_ids = {
                m.fingerprint_id
                for pid in sub_prob_map.keys()
                for m in mistakes_by_problem.get(pid, [])
                if m.fingerprint_id
            }
            for fp, slugs in zip(recurring_fps, fp_slug_sets):
                if fp.id in plat_fp_ids and concept.slug in slugs:
                    matching_recurring += 1

        status_code = classify_diagnostic_status(
            distinct_problems=detailed_distinct,
            proficiency_score=proficiency,
            confidence=confidence,
            conceptual_errors=conceptual_errors,
            implementation_errors=implementation_errors,
            partial_wa_count=partial_wa_count,
            recurring_fp_count=matching_recurring,
            last_practiced_at=last_practiced_at,
            now=ref_now,
        )

        # Keep problem_samples sorted most recent first
        problem_samples.sort(key=lambda item: item.get("last_practiced_at") or "", reverse=True)

        breakdown = {
            "formula": "bayesian_smoothed_weighted_outcome",
            "alpha0": PRIOR_ALPHA_0,
            "baseline": BASELINE_PROFICIENCY,
            "weight_sum": round(weighted_sum, 4),
            "weighted_success_sum": round(weighted_success_sum, 4),
            "conceptual_errors": conceptual_errors,
            "implementation_errors": implementation_errors,
            "problem_samples": problem_samples[:15],
            # Honest coverage vs proficiency separation fields:
            "evidence_mode": evidence_mode,
            "proficiency_available": proficiency_available,
            "unique_solved_count": unique_solved,
            "unique_attempted_count": unique_attempted,
            "detailed_solved_count": detailed_solved,
            "detailed_attempted_count": detailed_distinct,
            "historical_only_solved_count": historical_only_solved,
            "historical_only_count": len(historical_only_ids),
            "accuracy_percent": accuracy_percent,
            "first_attempt_ac_rate": first_attempt_ac_rate,
            "has_sufficient_attempt_history": detailed_distinct >= 3,
            "platform_breakdown": dict(platform_breakdown),
            "difficulty_distribution": difficulty_dist,
            "verdict_breakdown": dict(verdict_counts),
            "normalized_topics": [
                {"topic": t, "count": cnt}
                for t, cnt in sub_topics_counter.most_common(12)
            ],
        }

        concept_states.append(
            {
                "concept": concept,
                "proficiency_score": proficiency,
                "evidence_confidence": confidence,
                "diagnostic_status": status_code,
                "attempts_count": total_attempts,
                "distinct_problems_count": detailed_distinct,
                "accepted_count": detailed_solved,
                "mistake_count": total_mistakes,
                "recurring_fingerprint_count": matching_recurring,
                "last_practiced_at": last_practiced_at,
                "score_breakdown": breakdown,
            }
        )

    metadata = {
        "platform_filter": norm_platform,
        "available_platforms": available_platforms,
        "total_unique_solved": len(global_solved_ids),
        "total_unique_attempted": len(global_attempted_ids),
        "historical_only_problems_count": len(global_hist_only_ids),
        "detailed_problems_count": len(detailed_ids),
        "untagged_problems_count": untagged_problems_count,
        "topics_with_coverage_count": sum(
            1 for cs in concept_states if cs["score_breakdown"]["unique_attempted_count"] > 0
        ),
    }
    return concept_states, metadata


def recompute_user_knowledge_map(
    user,
    *,
    now=None,
) -> list[UserConceptMastery]:
    """
    Evaluate and persist all 18 canonical concepts for `user` using documented Bayesian
    smoothing, recency decay, difficulty weighting, weakness classification, and honest
    historical coverage tracking (combined across all platforms).
    """
    concept_states, _ = _compute_concept_states_for_user(user, platform="all", now=now)

    results: list[UserConceptMastery] = []
    with transaction.atomic():
        for state in concept_states:
            concept = state["concept"]
            mastery, _ = UserConceptMastery.objects.update_or_create(
                user=user,
                concept=concept,
                defaults={
                    "proficiency_score": state["proficiency_score"],
                    "evidence_confidence": state["evidence_confidence"],
                    "diagnostic_status": state["diagnostic_status"],
                    "attempts_count": state["attempts_count"],
                    "distinct_problems_count": state["distinct_problems_count"],
                    "accepted_count": state["accepted_count"],
                    "mistake_count": state["mistake_count"],
                    "recurring_fingerprint_count": state["recurring_fingerprint_count"],
                    "last_practiced_at": state["last_practiced_at"],
                    "score_breakdown": state["score_breakdown"],
                },
            )
            results.append(mastery)

    return results


def build_knowledge_map_payload(
    user,
    *,
    platform: str = "all",
    now=None,
) -> dict[str, Any]:
    """
    Build serialized Knowledge Map response supporting `platform=all|leetcode|codeforces`.
    Preserves all existing response keys while adding honest coverage & platform metadata.
    """
    norm_platform = normalize_platform_filter(platform)
    ensure_concepts_seeded()

    edges = ConceptPrerequisite.objects.select_related("prerequisite").all()
    prereq_map: dict[int, list[str]] = defaultdict(list)
    for edge in edges:
        prereq_map[edge.concept_id].append(edge.prerequisite.slug)

    concept_states, meta = _compute_concept_states_for_user(
        user,
        platform=norm_platform,
        now=now,
    )

    if norm_platform == "all":
        persisted_by_concept_id = {
            m.concept_id: m
            for m in UserConceptMastery.objects.filter(user=user).select_related("concept")
        }
    else:
        persisted_by_concept_id = {}

    summary = {
        code: sum(1 for cs in concept_states if cs["diagnostic_status"] == code)
        for code, _ in UserConceptMastery.DiagnosticStatus.choices
    }

    serialized_concepts: list[dict[str, Any]] = []
    for cs in concept_states:
        concept: Concept = cs["concept"]
        persisted = persisted_by_concept_id.get(concept.id)
        bd = cs["score_breakdown"]
        serialized_concepts.append(
            {
                "id": persisted.id if persisted else concept.id,
                "slug": concept.slug,
                "name": concept.name,
                "group_name": concept.group_name,
                "difficulty_tier": concept.difficulty_tier,
                "description": concept.description,
                "proficiency_score": cs["proficiency_score"],
                "proficiency_available": bd["proficiency_available"],
                "evidence_mode": bd["evidence_mode"],
                "evidence_confidence": cs["evidence_confidence"],
                "diagnostic_status": cs["diagnostic_status"],
                "attempts_count": cs["attempts_count"],
                "distinct_problems_count": cs["distinct_problems_count"],
                "accepted_count": cs["accepted_count"],
                "unique_solved_count": bd["unique_solved_count"],
                "unique_attempted_count": bd["unique_attempted_count"],
                "historical_only_solved_count": bd["historical_only_solved_count"],
                "accuracy_percent": bd["accuracy_percent"],
                "first_attempt_ac_rate": bd["first_attempt_ac_rate"],
                "has_sufficient_attempt_history": bd["has_sufficient_attempt_history"],
                "platform_breakdown": bd["platform_breakdown"],
                "difficulty_distribution": bd["difficulty_distribution"],
                "verdict_breakdown": bd["verdict_breakdown"],
                "mistake_count": cs["mistake_count"],
                "recurring_fingerprint_count": cs["recurring_fingerprint_count"],
                "score_breakdown": bd,
                "last_practiced_at": cs["last_practiced_at"].isoformat() if cs["last_practiced_at"] else None,
                "updated_at": persisted.updated_at.isoformat() if persisted else timezone.now().isoformat(),
                "prerequisites": prereq_map.get(concept.id, []),
            }
        )

    return {
        "concept_count": len(serialized_concepts),
        "platform_filter": norm_platform,
        "coverage_summary": meta,
        "formula_metadata": {
            "alpha0": PRIOR_ALPHA_0,
            "baseline_percent": round(BASELINE_PROFICIENCY * 100.0, 1),
            "recency_lambda_per_day": RECENCY_LAMBDA_PER_DAY,
            "confidence_rule": "1 - exp(-0.25 * distinct_detailed_problems)",
        },
        "summary": summary,
        "concepts": serialized_concepts,
    }


def build_concept_detail_payload(
    user,
    concept_slug: str,
    *,
    platform: str = "all",
) -> dict[str, Any]:
    """
    Build rich interactive topic detail payload including associated problems
    (reconciled across Submission + HistoricalProblemProgress), links, platform
    badges, difficulty & verdict distributions, mistakes, prerequisites, and
    matching recommendations.
    """
    norm_platform = normalize_platform_filter(platform)
    concepts_by_slug = ensure_concepts_seeded()
    concept = concepts_by_slug.get(concept_slug)
    if concept is None:
        raise Concept.DoesNotExist(f"Unknown concept '{concept_slug}'")

    map_payload = build_knowledge_map_payload(user, platform=norm_platform)
    concept_item = next(
        (c for c in map_payload["concepts"] if c["slug"] == concept_slug),
        None,
    )
    if concept_item is None:
        raise Concept.DoesNotExist(f"Unknown concept '{concept_slug}'")

    concept_by_slug_item = {c["slug"]: c for c in map_payload["concepts"]}
    prereq_edges = ConceptPrerequisite.objects.filter(concept=concept).select_related("prerequisite")
    prerequisites = []
    for edge in prereq_edges:
        pm = concept_by_slug_item.get(edge.prerequisite.slug)
        prerequisites.append(
            {
                "slug": edge.prerequisite.slug,
                "name": edge.prerequisite.name,
                "weight": edge.weight,
                "proficiency_score": pm["proficiency_score"] if pm else 35.0,
                "proficiency_available": pm["proficiency_available"] if pm else False,
                "unique_solved_count": pm["unique_solved_count"] if pm else 0,
                "diagnostic_status": pm["diagnostic_status"] if pm else "INSUFFICIENT_DATA",
            }
        )

    linked_problem_ids = set(
        ProblemConcept.objects.filter(concept=concept).values_list("problem_id", flat=True)
    )

    subs_qs = Submission.objects.filter(user=user, problem_id__in=linked_problem_ids).select_related("problem")
    hist_qs = HistoricalProblemProgress.objects.filter(
        user=user, problem_id__in=linked_problem_ids
    ).select_related("problem")
    if norm_platform != "all":
        subs_qs = subs_qs.filter(platform=norm_platform)
        hist_qs = hist_qs.filter(platform=norm_platform)

    subs_by_pid: dict[int, list[Submission]] = defaultdict(list)
    all_problems: dict[int, Problem] = {}
    for s in subs_qs.order_by("submitted_at", "attempt_sequence", "id"):
        subs_by_pid[s.problem_id].append(s)
        all_problems[s.problem_id] = s.problem

    hist_by_pid: dict[int, HistoricalProblemProgress] = {}
    for h in hist_qs:
        hist_by_pid[h.problem_id] = h
        all_problems[h.problem_id] = h.problem

    mistake_counts: Counter[int] = Counter()
    if subs_by_pid:
        m_qs = (
            SubmissionMistake.objects.filter(
                submission__user=user,
                submission__problem_id__in=subs_by_pid.keys(),
            )
            .exclude(user_feedback_status=SubmissionMistake.FeedbackStatus.DISMISSED)
            .exclude(category__is_verdict_category=True)
            .exclude(epistemic_layer=EpistemicLayer.OPTIMIZATION_OPPORTUNITY)
            .values_list("submission__problem_id", flat=True)
        )
        for pid in m_qs:
            mistake_counts[pid] += 1

    questions: list[dict[str, Any]] = []
    for pid, problem in all_problems.items():
        attempts = subs_by_pid.get(pid, [])
        hist = hist_by_pid.get(pid)
        has_detailed = bool(attempts)
        has_ac = any(s.verdict == Submission.Verdict.AC for s in attempts)
        solved = has_ac or bool(hist and hist.solved)

        if has_detailed:
            first_ac = next(
                (idx for idx, s in enumerate(attempts, start=1) if s.verdict == Submission.Verdict.AC),
                None,
            )
            latest_dt = attempts[-1].submitted_at
            verdicts = [s.verdict for s in attempts]
            language = attempts[-1].raw_language or attempts[-1].language
            attempts_val: Optional[int] = len(attempts)
            source_mode = "reconciled" if hist else "detailed"
            last_practiced = latest_dt.isoformat()
        else:
            first_ac = None
            verdicts = []
            language = hist.primary_language if hist else ""
            # Never fabricate attempt count when unavailable!
            attempts_val = hist.attempt_count if hist else None
            source_mode = "historical"
            last_practiced = hist.solved_at.isoformat() if hist and hist.solved_at else None

        questions.append(
            {
                "problem_id": pid,
                "external_id": problem.external_id,
                "numeric_id": problem.numeric_id,
                "title": problem.title,
                "platform": problem.platform,
                "canonical_url": problem.canonical_url,
                "difficulty_label": problem.difficulty_label,
                "difficulty_numeric": problem.difficulty_numeric,
                "difficulty_band": classify_difficulty_band(problem),
                "status": "solved" if solved else "attempted",
                "source_mode": source_mode,
                "raw_tags": list(problem.raw_tags or []),
                "normalized_topics": normalize_tags_to_topic_labels(problem.raw_tags),
                "attempts_count": attempts_val,
                "first_ac_attempt": first_ac,
                "last_practiced_at": last_practiced,
                "language": language,
                "verdicts": verdicts,
                "mistake_count": mistake_counts.get(pid, 0) if has_detailed else 0,
            }
        )

    with_dates = sorted(
        [q for q in questions if q["last_practiced_at"]],
        key=lambda q: q["last_practiced_at"],
        reverse=True,
    )
    without_dates = sorted(
        [q for q in questions if not q["last_practiced_at"]],
        key=lambda q: (0 if q["status"] == "solved" else 1, q["title"].lower()),
    )
    ordered_questions = with_dates + without_dates

    related_fps: list[MistakeFingerprint] = []
    platform_fp_ids: Optional[set[int]] = None
    if norm_platform != "all":
        platform_fp_ids = set(
            SubmissionMistake.objects.filter(
                submission__user=user,
                submission__platform=norm_platform,
                fingerprint__isnull=False,
            ).values_list("fingerprint_id", flat=True)
        )
    for fp in MistakeFingerprint.objects.filter(user=user, is_dismissed=False).select_related("category"):
        if platform_fp_ids is not None and fp.id not in platform_fp_ids:
            continue
        if concept_slug in _extract_fp_concept_slugs(fp.related_concepts or []):
            related_fps.append(fp)

    recs_qs = (
        RecommendationItem.objects.filter(user=user, status=RecommendationItem.Status.PENDING)
        .select_related("problem")
        .order_by("-score", "id")[:25]
    )
    recommendations = []
    for rec in recs_qs:
        if concept_slug in (rec.target_concepts or []):
            recommendations.append(
                {
                    "id": rec.id,
                    "problem_id": rec.problem_id,
                    "platform": rec.problem.platform,
                    "title": rec.problem.title,
                    "difficulty_label": rec.problem.difficulty_label,
                    "canonical_url": rec.problem.canonical_url,
                    "reason": rec.reason,
                    "score": round(rec.score, 3),
                }
            )
        if len(recommendations) >= 5:
            break

    data = {**concept_item}
    data["platform_filter"] = norm_platform
    data["prerequisite_details"] = prerequisites
    data["related_fingerprints_qs"] = related_fps
    data["total_questions_count"] = len(ordered_questions)
    data["questions"] = ordered_questions[:1000]
    data["recommendations"] = recommendations
    return data
