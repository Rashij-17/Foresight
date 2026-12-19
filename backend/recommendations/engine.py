"""
Deterministic, zero-LLM content-based recommendation engine (Phase 8 / Module I).

Composite score formula (see docs/RECOMMENDATION_ENGINE.md):
    Score(i) = w1 * MistakeMatch(i)
             + w2 * WeaknessUrgency(i)
             + w3 * DifficultyFit(i)
             + w4 * ContentSim(i)
             + w5 * RevisionPriority(i)
             - w6 * RecencyPenalty(i)
"""

from __future__ import annotations

import heapq
import math
from collections import defaultdict
from datetime import timedelta

from django.utils import timezone

from accounts.models import DEFAULT_RANKING_WEIGHTS, UserProfile
from analysis.models import MistakeFingerprint
from knowledge.estimator import recompute_user_knowledge_map
from knowledge.models import Concept, ConceptPrerequisite, ProblemConcept, UserConceptMastery
from knowledge.taxonomy import ensure_concepts_seeded, normalize_tags_to_concept_slugs, sync_problem_concepts
from platforms.models import Problem
from submissions.models import Submission

from .catalog import ensure_starter_catalog_seeded
from .models import RecommendationItem

# Maps recurring MistakeCategory codes onto canonical DSA concept slugs
MISTAKE_CATEGORY_CONCEPT_HINTS: dict[str, list[str]] = {
    "BOUNDARY_CONDITIONS": ["arrays", "two-pointers", "sliding-window", "binary-search"],
    "INTEGER_OVERFLOW": ["math-number-theory", "binary-search", "bit-manipulation"],
    "INITIALIZATION": ["arrays", "dynamic-programming", "graphs"],
    "EDGE_CASES": ["arrays", "strings", "trees", "graphs"],
    "COMPLEXITY": ["hashing", "two-pointers", "sorting-greedy", "sliding-window"],
    "ALGORITHM_SELECTION": ["dynamic-programming", "graphs", "sorting-greedy", "binary-search"],
    "DATA_STRUCTURE_SELECTION": ["hashing", "heaps", "stacks", "queues"],
    "RECURSION": ["recursion", "trees", "backtracking"],
    "MEMORY_MANAGEMENT": ["graphs", "dynamic-programming", "strings"],
    "IMPLEMENTATION_ERROR": ["binary-search", "recursion", "linked-lists"],
    "LOGICAL_ERROR": ["two-pointers", "sliding-window", "dynamic-programming"],
    "CONCEPTUAL_UNDERSTANDING": ["recursion", "dynamic-programming", "graphs"],
}

EXPERIENCE_TARGET_RATING: dict[str, float] = {
    "beginner": 1100.0,
    "intermediate": 1400.0,
    "advanced": 1700.0,
    "competitive": 1950.0,
}

DIFFICULTY_SIGMA = 320.0
PREREQ_DEFICIT_THRESHOLD = 55.0
RECENCY_WINDOW_DAYS = 7


def _load_ranking_weights(user) -> dict[str, float]:
    weights = dict(DEFAULT_RANKING_WEIGHTS)
    profile = getattr(user, "profile", None)
    if profile is None:
        profile = UserProfile.objects.filter(user=user).first()
    if profile and isinstance(profile.ranking_weights, dict):
        for key in DEFAULT_RANKING_WEIGHTS:
            val = profile.ranking_weights.get(key)
            if isinstance(val, (int, float)) and math.isfinite(val) and val >= 0:
                weights[key] = float(val)
    return weights


def _estimate_target_difficulty(user, solved_ratings: list[int], has_conceptual_weakness: bool) -> float:
    profile = getattr(user, "profile", None) or UserProfile.objects.filter(user=user).first()
    exp = profile.experience_level if profile else "beginner"
    base = EXPERIENCE_TARGET_RATING.get(exp, 1200.0)
    if solved_ratings:
        avg_solved = sum(solved_ratings) / len(solved_ratings)
        # Blend historical solved band with experience goal for smooth Zone of Proximal Development
        base = 0.65 * (avg_solved + 100.0) + 0.35 * base
    if has_conceptual_weakness:
        base -= 120.0
    return max(800.0, min(2400.0, base))


def _cosine_similarity(vec_a: dict[str, float], vec_b: dict[str, float]) -> float:
    if not vec_a or not vec_b:
        return 0.0
    dot = sum(val * vec_b.get(key, 0.0) for key, val in vec_a.items())
    if dot <= 0.0:
        return 0.0
    norm_a = math.sqrt(sum(val * val for val in vec_a.values()))
    norm_b = math.sqrt(sum(val * val for val in vec_b.values()))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return min(1.0, dot / (norm_a * norm_b))


def _gaussian_difficulty_fit(problem_difficulty: int | None, target: float) -> float:
    if problem_difficulty is None:
        return 0.65  # neutral fit when difficulty metadata is unavailable
    diff = float(problem_difficulty) - target
    return math.exp(-(diff * diff) / (2.0 * DIFFICULTY_SIGMA * DIFFICULTY_SIGMA))


def _build_reason(
    problem: Problem,
    primary_concept_names: list[str],
    matched_fps: list[MistakeFingerprint],
    prereq_redirect_from_name: str,
    prereq_target_name: str,
    difficulty_fit: float,
    target_diff: float,
    weak_concept_names: list[str],
) -> str:
    clauses: list[str] = []

    if prereq_redirect_from_name and prereq_target_name:
        clauses.append(
            f"Foundational boost: strengthens {prereq_target_name} before tackling {prereq_redirect_from_name} where you have a conceptual weakness"
        )

    if matched_fps:
        top_fp = matched_fps[0]
        cat_label = top_fp.category.name if top_fp.category_id else "Recurring Mistake"
        clauses.append(
            f"targets your {top_fp.lifecycle_status.replace('_', ' ')} {cat_label} pattern ({top_fp.occurrence_count}x across {top_fp.distinct_problem_count} problem(s))"
        )
    elif weak_concept_names:
        clauses.append(f"addresses weak proficiency in {', '.join(weak_concept_names[:2])}")
    elif primary_concept_names:
        clauses.append(f"builds balanced coverage in {', '.join(primary_concept_names[:2])}")

    if problem.difficulty_numeric is not None and difficulty_fit >= 0.72:
        clauses.append(
            f"matches your target difficulty zone (~{round(target_diff)}) at {problem.difficulty_numeric}"
        )
    elif problem.difficulty_label:
        clauses.append(f"fits your current {problem.difficulty_label} progression tier")

    if not clauses:
        return "Recommended to expand your cross-topic problem-solving coverage."

    text = "; ".join(clauses)
    return text[0].upper() + text[1:] + "."


def generate_user_recommendations(
    user,
    *,
    limit: int = 12,
    seed_catalog: bool = True,
) -> list[RecommendationItem]:
    """
    Recompute and persist ranked zero-LLM problem recommendations for `user`.
    """
    now = timezone.now()
    concepts_by_slug = ensure_concepts_seeded()
    if seed_catalog:
        ensure_starter_catalog_seeded()

    # Ensure user knowledge map is populated
    masteries = list(
        UserConceptMastery.objects.filter(user=user).select_related("concept")
    )
    if len(masteries) < len(concepts_by_slug):
        masteries = recompute_user_knowledge_map(user)

    mastery_by_slug: dict[str, UserConceptMastery] = {m.concept.slug: m for m in masteries}

    # Load user submissions to exclude cleanly solved problems and compute recency
    submissions = list(
        Submission.objects.filter(user=user).select_related("problem")
    )
    solved_problem_ids: set[int] = set()
    recent_attempt_ids: set[int] = set()
    solved_ratings: list[int] = []
    recency_cutoff = now - timedelta(days=RECENCY_WINDOW_DAYS)

    for sub in submissions:
        if sub.verdict == Submission.Verdict.AC:
            solved_problem_ids.add(sub.problem_id)
            if sub.problem.difficulty_numeric is not None:
                solved_ratings.append(sub.problem.difficulty_numeric)
        if sub.submitted_at and sub.submitted_at >= recency_cutoff:
            recent_attempt_ids.add(sub.problem_id)

    # Load active non-dismissed mistake fingerprints
    active_fps = list(
        MistakeFingerprint.objects.filter(user=user, is_dismissed=False)
        .exclude(lifecycle_status=MistakeFingerprint.LifecycleStatus.RESOLVED)
        .select_related("category")
        .order_by("-occurrence_count", "-last_seen_at")
    )

    # Map concept slugs -> active fingerprints matching that concept
    fps_by_concept: dict[str, list[MistakeFingerprint]] = defaultdict(list)
    user_target_vector: dict[str, float] = defaultdict(float)

    for fp in active_fps:
        status_mult = 1.4 if fp.lifecycle_status == "recurring" else (1.2 if fp.lifecycle_status == "under_revision" else 0.85)
        weight = status_mult * (1.0 + math.log1p(max(1, fp.occurrence_count)))
        cat_code = fp.category.code if fp.category else ""
        linked_slugs = set(normalize_tags_to_concept_slugs(fp.related_concepts))
        linked_slugs.update(MISTAKE_CATEGORY_CONCEPT_HINTS.get(cat_code, []))
        for slug in linked_slugs:
            if slug in concepts_by_slug:
                fps_by_concept[slug].append(fp)
                user_target_vector[slug] += weight

    # Compute weakness deficits and prerequisite DAG boosts
    has_conceptual_weakness = False
    weakness_deficit_by_slug: dict[str, float] = {}
    for slug, mastery in mastery_by_slug.items():
        deficit = max(0.0, (100.0 - mastery.proficiency_score) / 100.0)
        if mastery.diagnostic_status == UserConceptMastery.DiagnosticStatus.CONCEPTUAL_WEAKNESS:
            has_conceptual_weakness = True
            deficit = min(1.0, deficit * 1.25)
        elif mastery.diagnostic_status == UserConceptMastery.DiagnosticStatus.IMPLEMENTATION_WEAKNESS:
            deficit = min(1.0, deficit * 1.15)
        elif mastery.diagnostic_status == UserConceptMastery.DiagnosticStatus.INSUFFICIENT_DATA:
            deficit = 0.45
        weakness_deficit_by_slug[slug] = deficit
        user_target_vector[slug] += deficit * 1.5

    # Prerequisite DAG check: if target concept is CONCEPTUAL_WEAKNESS and prerequisite < 55 -> boost prerequisite
    prereq_boost_by_slug: dict[str, tuple[float, str]] = {}
    edges = ConceptPrerequisite.objects.select_related("concept", "prerequisite").all()
    for edge in edges:
        target_m = mastery_by_slug.get(edge.concept.slug)
        prereq_m = mastery_by_slug.get(edge.prerequisite.slug)
        if (
            target_m
            and prereq_m
            and target_m.diagnostic_status == UserConceptMastery.DiagnosticStatus.CONCEPTUAL_WEAKNESS
            and prereq_m.proficiency_score < PREREQ_DEFICIT_THRESHOLD
        ):
            boost = min(0.45, 0.25 + edge.weight * 0.2)
            prev = prereq_boost_by_slug.get(edge.prerequisite.slug)
            if not prev or boost > prev[0]:
                prereq_boost_by_slug[edge.prerequisite.slug] = (boost, edge.concept.slug)
            user_target_vector[edge.prerequisite.slug] += 2.0 * edge.weight

    weights = _load_ranking_weights(user)
    target_diff = _estimate_target_difficulty(user, solved_ratings, has_conceptual_weakness)

    # Preserve existing recommendation statuses (especially dismissed/completed)
    existing_items = {
        rec.problem_id: rec
        for rec in RecommendationItem.objects.filter(user=user)
    }

    # Load active due/overdue RevisionItem references so spaced repetition directly boosts rank.
    from revision.models import RevisionItem

    due_revs = list(
        RevisionItem.objects.filter(user=user, status=RevisionItem.Status.DUE)
        .select_related("concept")
    )
    due_rev_problem_ids = {r.problem_id for r in due_revs if r.problem_id}
    due_rev_fp_ids = {r.fingerprint_id for r in due_revs if r.fingerprint_id}
    due_rev_concept_slugs = {r.concept.slug for r in due_revs if r.concept_id and r.concept}

    # Build problem -> concept slugs map efficiently
    problems = list(Problem.objects.all())
    links = ProblemConcept.objects.select_related("concept").all()
    concepts_by_problem: dict[int, list[str]] = defaultdict(list)
    for link in links:
        concepts_by_problem[link.problem_id].append(link.concept.slug)

    for problem in problems:
        if not concepts_by_problem.get(problem.id) and problem.raw_tags:
            synced = sync_problem_concepts(problem, concepts_by_slug=concepts_by_slug)
            concepts_by_problem[problem.id] = [c.slug for c in synced]

    # Rank eligible candidate problems using heapq
    scored_heap: list[tuple[float, int, dict]] = []
    max_fp_weight = max((fp.occurrence_count for fp in active_fps), default=1)

    for problem in problems:
        if problem.id in solved_problem_ids:
            continue

        existing = existing_items.get(problem.id)
        if existing and existing.status == RecommendationItem.Status.COMPLETED:
            continue

        p_slugs = concepts_by_problem.get(problem.id, [])
        if not p_slugs:
            p_slugs = normalize_tags_to_concept_slugs(problem.raw_tags)

        # 1. MistakeMatch (0..1)
        matched_fp_map: dict[int, MistakeFingerprint] = {}
        for slug in p_slugs:
            for fp in fps_by_concept.get(slug, []):
                matched_fp_map[fp.id] = fp
        matched_fps = sorted(
            matched_fp_map.values(),
            key=lambda f: f.occurrence_count,
            reverse=True,
        )
        if matched_fps:
            top_occ = matched_fps[0].occurrence_count
            mistake_match = min(1.0, 0.55 + 0.45 * (top_occ / max(1, max_fp_weight)))
        else:
            mistake_match = 0.0

        # 2. WeaknessUrgency (0..1) + Prerequisite DAG boost
        prereq_boost = 0.0
        prereq_redirect_from = ""
        prereq_target_slug = ""
        if p_slugs:
            raw_weakness = max(weakness_deficit_by_slug.get(slug, 0.35) for slug in p_slugs)
            for slug in p_slugs:
                if slug in prereq_boost_by_slug:
                    b_val, from_slug = prereq_boost_by_slug[slug]
                    if b_val > prereq_boost:
                        prereq_boost = b_val
                        prereq_redirect_from = from_slug
                        prereq_target_slug = slug
            weakness_urgency = min(1.0, raw_weakness + prereq_boost)
        else:
            weakness_urgency = 0.30

        # 3. DifficultyFit (0..1)
        difficulty_fit = _gaussian_difficulty_fit(problem.difficulty_numeric, target_diff)

        # 4. ContentSim (cosine similarity between user target vector & problem concept vector)
        problem_vec = {slug: 1.0 for slug in p_slugs}
        content_sim = _cosine_similarity(user_target_vector, problem_vec)

        # 5. RevisionPriority (0..1) — integrates live DUE RevisionItems + lifecycle + DAG
        has_due_revision = (
            problem.id in due_rev_problem_ids
            or any(fp.id in due_rev_fp_ids for fp in matched_fps)
            or any(slug in due_rev_concept_slugs for slug in p_slugs)
        )
        has_under_revision = any(fp.lifecycle_status == "under_revision" for fp in matched_fps)
        has_recurring = any(fp.lifecycle_status == "recurring" for fp in matched_fps)
        if has_due_revision or has_under_revision:
            revision_priority = 1.0
        elif has_recurring:
            revision_priority = 0.75
        elif prereq_boost > 0:
            revision_priority = 0.65
        else:
            revision_priority = 0.0

        # 6. RecencyPenalty (0..1) — penalized if recently attempted or previously dismissed
        recency_penalty = 0.0
        if problem.id in recent_attempt_ids:
            recency_penalty = max(recency_penalty, 0.65)
        if existing and existing.status == RecommendationItem.Status.DISMISSED:
            recency_penalty = 1.0

        weighted_total = (
            weights["mistake_match"] * mistake_match
            + weights["weakness_urgency"] * weakness_urgency
            + weights["difficulty_fit"] * difficulty_fit
            + weights["content_sim"] * content_sim
            + weights["revision_priority"] * revision_priority
            - weights["recency_penalty"] * recency_penalty
        )
        rounded_score = round(weighted_total, 4)

        primary_names = [concepts_by_slug[s].name for s in p_slugs if s in concepts_by_slug]
        weak_names = [
            concepts_by_slug[s].name
            for s in p_slugs
            if s in mastery_by_slug
            and mastery_by_slug[s].diagnostic_status
            in {
                UserConceptMastery.DiagnosticStatus.CONCEPTUAL_WEAKNESS,
                UserConceptMastery.DiagnosticStatus.IMPLEMENTATION_WEAKNESS,
            }
        ]
        redirect_from_name = (
            concepts_by_slug[prereq_redirect_from].name
            if prereq_redirect_from in concepts_by_slug
            else ""
        )
        redirect_target_name = (
            concepts_by_slug[prereq_target_slug].name
            if prereq_target_slug in concepts_by_slug
            else ""
        )

        reason = _build_reason(
            problem=problem,
            primary_concept_names=primary_names,
            matched_fps=matched_fps,
            prereq_redirect_from_name=redirect_from_name,
            prereq_target_name=redirect_target_name,
            difficulty_fit=difficulty_fit,
            target_diff=target_diff,
            weak_concept_names=weak_names,
        )

        payload = {
            "problem": problem,
            "score": rounded_score,
            "score_breakdown": {
                "mistake_match": round(mistake_match, 3),
                "weakness_urgency": round(weakness_urgency, 3),
                "difficulty_fit": round(difficulty_fit, 3),
                "content_sim": round(content_sim, 3),
                "revision_priority": round(revision_priority, 3),
                "recency_penalty": round(recency_penalty, 3),
                "prerequisite_boost": round(prereq_boost, 3),
                "target_difficulty": round(target_diff),
                "weighted_total": rounded_score,
            },
            "target_concepts": p_slugs,
            "matched_fingerprint_ids": [fp.id for fp in matched_fps],
            "prerequisite_redirect_from": prereq_redirect_from,
            "reason": reason,
        }
        # Negate score for max-heap ordering via heapq
        heapq.heappush(scored_heap, (-rounded_score, problem.id, payload))

    # Diversify top picks across primary concepts (avoid returning 10 clones of the same topic)
    selected: list[dict] = []
    deferred: list[dict] = []
    concept_counts: dict[str, int] = defaultdict(int)

    while scored_heap and len(selected) < max(limit * 2, 24):
        _, _, candidate = heapq.heappop(scored_heap)
        primary = candidate["target_concepts"][0] if candidate["target_concepts"] else "_general"
        if concept_counts[primary] < 2 or len(selected) >= limit:
            selected.append(candidate)
            concept_counts[primary] += 1
        else:
            deferred.append(candidate)

    ordered_candidates = (selected + deferred)[:limit]

    # Remove stale pending items for solved problems
    if solved_problem_ids:
        RecommendationItem.objects.filter(
            user=user,
            problem_id__in=solved_problem_ids,
            status=RecommendationItem.Status.PENDING,
        ).delete()

    # Upsert ranked recommendations preserving user feedback status
    persisted: list[RecommendationItem] = []
    for item in ordered_candidates:
        problem = item["problem"]
        existing = existing_items.get(problem.id)
        status = existing.status if existing else RecommendationItem.Status.PENDING
        rec, _ = RecommendationItem.objects.update_or_create(
            user=user,
            problem=problem,
            defaults={
                "score": item["score"],
                "score_breakdown": item["score_breakdown"],
                "target_concepts": item["target_concepts"],
                "matched_fingerprint_ids": item["matched_fingerprint_ids"],
                "prerequisite_redirect_from": item["prerequisite_redirect_from"],
                "reason": item["reason"],
                "status": status,
            },
        )
        persisted.append(rec)

    persisted.sort(key=lambda r: (-r.score, r.id))
    return persisted
