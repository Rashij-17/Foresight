"""Tests for Phase 8 Zero-LLM Personalized Recommendation Engine."""

from __future__ import annotations

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User, UserProfile
from analysis.models import MistakeCategory, MistakeFingerprint
from knowledge.models import Concept, UserConceptMastery
from knowledge.taxonomy import ensure_concepts_seeded
from platforms.models import PlatformChoice, Problem
from recommendations.catalog import STARTER_PROBLEMS, ensure_starter_catalog_seeded
from recommendations.engine import generate_user_recommendations
from recommendations.models import RecommendationItem
from submissions.models import Submission


def _make_user(username: str, email: str, experience: str = "beginner") -> User:
    user = User.objects.create_user(
        username=username,
        email=email,
        password="StrongPassword!2026",
        onboarding_completed=True,
    )
    UserProfile.objects.update_or_create(
        user=user,
        defaults={
            "preferred_languages": ["cpp"],
            "experience_level": experience,
            "learning_goal": "mistake_reduction",
        },
    )
    return user


def _auth_client(user: User) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.mark.django_db
def test_starter_catalog_seeds_idempotently():
    first = ensure_starter_catalog_seeded()
    second = ensure_starter_catalog_seeded()

    assert first == len(STARTER_PROBLEMS)
    assert second == 0
    assert Problem.objects.count() >= len(STARTER_PROBLEMS)


@pytest.mark.django_db
def test_recommendations_exclude_solved_problems_and_prioritize_mistakes():
    user = _make_user("alice_rec", "alice_rec@example.com")
    ensure_starter_catalog_seeded()

    solved_problem = Problem.objects.get(
        platform=PlatformChoice.LEETCODE, external_id="subarray-sum-equals-k"
    )
    Submission.objects.create(
        user=user,
        problem=solved_problem,
        platform=PlatformChoice.LEETCODE,
        import_source=Submission.ImportSource.MANUAL_ENTRY,
        language=Submission.Language.CPP,
        verdict=Submission.Verdict.AC,
        submitted_at=timezone.now(),
    )

    cat, _ = MistakeCategory.objects.get_or_create(
        code="BOUNDARY_CONDITIONS",
        defaults={
            "name": "Boundary Conditions",
            "default_layer": "STATIC_FINDING",
            "is_verdict_category": False,
        },
    )
    now = timezone.now()
    MistakeFingerprint.objects.create(
        user=user,
        category=cat,
        canonical_key="BOUNDARY_CONDITIONS::OFF_BY_ONE",
        fingerprint_hash="fp-boundary-1",
        title="Off-by-one loop bound",
        related_concepts=["binary-search", "arrays"],
        lifecycle_status=MistakeFingerprint.LifecycleStatus.RECURRING,
        occurrence_count=4,
        distinct_problem_count=3,
        first_seen_at=now,
        last_seen_at=now,
    )

    recs = generate_user_recommendations(user, limit=10)
    assert len(recs) == 10
    rec_problem_ids = {r.problem_id for r in recs}
    assert solved_problem.id not in rec_problem_ids

    top = recs[0]
    assert top.score_breakdown["mistake_match"] > 0.5
    assert "Boundary Conditions" in top.reason
    assert top.score > 0


@pytest.mark.django_db
def test_prerequisite_dag_boosts_recursion_when_dp_is_conceptual_weakness():
    user = _make_user("bob_prereq", "bob_prereq@example.com", experience="intermediate")
    ensure_concepts_seeded()
    ensure_starter_catalog_seeded()

    dp_concept = Concept.objects.get(slug="dynamic-programming")
    rec_concept = Concept.objects.get(slug="recursion")
    for concept in Concept.objects.all():
        UserConceptMastery.objects.get_or_create(
            user=user,
            concept=concept,
            defaults={
                "proficiency_score": 60.0,
                "evidence_confidence": 0.5,
                "diagnostic_status": UserConceptMastery.DiagnosticStatus.LIMITED_PRACTICE,
            },
        )

    UserConceptMastery.objects.update_or_create(
        user=user,
        concept=dp_concept,
        defaults={
            "proficiency_score": 32.0,
            "evidence_confidence": 0.75,
            "diagnostic_status": UserConceptMastery.DiagnosticStatus.CONCEPTUAL_WEAKNESS,
            "attempts_count": 6,
            "distinct_problems_count": 5,
        },
    )
    UserConceptMastery.objects.update_or_create(
        user=user,
        concept=rec_concept,
        defaults={
            "proficiency_score": 40.0,
            "evidence_confidence": 0.65,
            "diagnostic_status": UserConceptMastery.DiagnosticStatus.IMPLEMENTATION_WEAKNESS,
            "attempts_count": 4,
            "distinct_problems_count": 4,
        },
    )

    recs = generate_user_recommendations(user, limit=20)
    boosted = [r for r in recs if r.prerequisite_redirect_from == "dynamic-programming"]
    assert len(boosted) >= 1
    assert any("recursion" in r.target_concepts for r in boosted)
    assert any("Foundational boost" in r.reason for r in boosted)


@pytest.mark.django_db
def test_api_endpoints_feedback_and_owner_isolation():
    alice = _make_user("alice_api", "alice_api@example.com")
    bob = _make_user("bob_api", "bob_api@example.com")

    alice_client = _auth_client(alice)
    bob_client = _auth_client(bob)

    # Cold-start GET auto-generates recommendations
    res = alice_client.get("/api/recommendations/?limit=6")
    assert res.status_code == 200
    body = res.json()
    assert body["count"] == 6
    assert "formula" in body
    assert "ranking_weights" in body
    first_id = body["results"][0]["id"]
    first_score_before = body["results"][0]["score"]

    # Bob cannot mutate Alice's recommendation
    forbidden = bob_client.patch(
        f"/api/recommendations/{first_id}/feedback/",
        {"action": "dismiss"},
        format="json",
    )
    assert forbidden.status_code == 404

    # Alice dismisses her top recommendation
    dismiss_res = alice_client.patch(
        f"/api/recommendations/{first_id}/feedback/",
        {"action": "dismiss"},
        format="json",
    )
    assert dismiss_res.status_code == 200
    assert dismiss_res.json()["status"] == "dismissed"

    # Refresh applies recency penalty to dismissed recommendation
    refresh_res = alice_client.post("/api/recommendations/refresh/", {"limit": 12}, format="json")
    assert refresh_res.status_code == 200
    refreshed = {item["id"]: item for item in refresh_res.json()["results"]}
    if first_id in refreshed:
        assert refreshed[first_id]["status"] == "dismissed"
        assert refreshed[first_id]["score"] < first_score_before
