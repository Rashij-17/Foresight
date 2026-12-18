"""Tests for Phase 9 Intelligent Spaced Revision Scheduler (Module J)."""

from __future__ import annotations

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User, UserProfile
from analysis.models import MistakeCategory, MistakeFingerprint
from knowledge.models import Concept, UserConceptMastery
from knowledge.taxonomy import ensure_concepts_seeded
from platforms.models import PlatformChoice, Problem
from revision.models import RevisionItem
from revision.scheduler import apply_review_outcome, sync_user_revision_queue
from submissions.models import Submission


def _make_user(username: str, email: str) -> User:
    user = User.objects.create_user(
        username=username,
        email=email,
        password="StrongPassword!2026",
        onboarding_completed=True,
    )
    UserProfile.objects.update_or_create(
        user=user,
        defaults={"preferred_languages": ["cpp"]},
    )
    return user


def _auth_client(user: User) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.mark.django_db
def test_sync_detects_all_three_triggers():
    user = _make_user("rev_triggers", "rev_triggers@example.com")
    ensure_concepts_seeded()
    now = timezone.now()

    # Trigger 1a: Failed problem > 24h without AC
    p_fail = Problem.objects.create(
        platform=PlatformChoice.LEETCODE,
        external_id="fail-old",
        title="Old Failed Problem",
    )
    Submission.objects.create(
        user=user,
        problem=p_fail,
        platform=PlatformChoice.LEETCODE,
        import_source=Submission.ImportSource.MANUAL_ENTRY,
        language=Submission.Language.CPP,
        verdict=Submission.Verdict.WA,
        submitted_at=now - timedelta(hours=30),
    )

    # Trigger 1b: AC requiring >= 3 attempts
    p_multi = Problem.objects.create(
        platform=PlatformChoice.CODEFORCES,
        external_id="1900Z",
        title="Multi Attempt AC",
    )
    for idx, v in enumerate([Submission.Verdict.WA, Submission.Verdict.TLE, Submission.Verdict.AC]):
        Submission.objects.create(
            user=user,
            problem=p_multi,
            platform=PlatformChoice.CODEFORCES,
            import_source=Submission.ImportSource.MANUAL_ENTRY,
            language=Submission.Language.CPP,
            verdict=v,
            attempt_sequence=idx + 1,
            submitted_at=now - timedelta(hours=5 - idx),
        )

    # Trigger 2: Recurring mistake fingerprint
    cat, _ = MistakeCategory.objects.get_or_create(
        code="INTEGER_OVERFLOW",
        defaults={
            "name": "Integer Overflow",
            "default_layer": "STATIC_FINDING",
            "is_verdict_category": False,
        },
    )
    MistakeFingerprint.objects.create(
        user=user,
        category=cat,
        canonical_key="INTEGER_OVERFLOW::MUL_INT",
        fingerprint_hash="fp-rev-int",
        title="32-bit int multiply overflow",
        lifecycle_status=MistakeFingerprint.LifecycleStatus.RECURRING,
        occurrence_count=3,
        distinct_problem_count=2,
        first_seen_at=now - timedelta(days=10),
        last_seen_at=now - timedelta(days=1),
    )

    # Trigger 3: Decaying weak concept (> 21 days idle, < 70%)
    dp = Concept.objects.get(slug="dynamic-programming")
    UserConceptMastery.objects.update_or_create(
        user=user,
        concept=dp,
        defaults={
            "proficiency_score": 48.0,
            "evidence_confidence": 0.6,
            "diagnostic_status": UserConceptMastery.DiagnosticStatus.CONCEPTUAL_WEAKNESS,
            "attempts_count": 4,
            "distinct_problems_count": 4,
            "last_practiced_at": now - timedelta(days=28),
        },
    )

    items = sync_user_revision_queue(user)
    keys = {item.item_key for item in items}
    assert f"problem:{p_fail.id}" in keys
    assert f"problem:{p_multi.id}" in keys
    assert any(k.startswith("fingerprint:") for k in keys)
    assert "concept:dynamic-programming" in keys


@pytest.mark.django_db
def test_sm2_interval_progression_hint_and_reset():
    user = _make_user("rev_sm2", "rev_sm2@example.com")
    item = RevisionItem.objects.create(
        user=user,
        trigger_type=RevisionItem.TriggerType.FAILED_PROBLEM,
        item_key="problem:sm2-test",
        title="SM-2 Test Item",
        interval_days=1,
        ease_factor=2.5,
        repetition_count=0,
    )

    expected_intervals = [1, 3, 7, 14, 30]
    for exp in expected_intervals:
        item = apply_review_outcome(item, "clean")
        assert item.interval_days == exp

    assert item.status == RevisionItem.Status.MASTERED
    assert item.ease_factor == 2.8  # clamped at MAX_EASE

    # Hint stretches interval gently by 1.2x
    prev_interval = item.interval_days
    item = apply_review_outcome(item, "hint")
    assert item.interval_days == round(prev_interval * 1.2)

    # Failure resets interval to 1 day and lowers ease factor
    item = apply_review_outcome(item, "failed")
    assert item.interval_days == 1
    assert item.repetition_count == 0
    assert item.status == RevisionItem.Status.DUE
    assert item.ease_factor == 2.6


@pytest.mark.django_db
def test_revision_api_snooze_review_and_owner_isolation():
    alice = _make_user("rev_alice", "rev_alice@example.com")
    bob = _make_user("rev_bob", "rev_bob@example.com")

    item = RevisionItem.objects.create(
        user=alice,
        trigger_type=RevisionItem.TriggerType.FAILED_PROBLEM,
        item_key="problem:alice-1",
        title="Alice Review Problem",
    )

    alice_client = _auth_client(alice)
    bob_client = _auth_client(bob)

    list_res = alice_client.get("/api/revision/")
    assert list_res.status_code == 200
    body = list_res.json()
    assert body["scheduler"] == "sm2_mvp_fsrs_ready"
    assert body["count"] == 1
    assert "fsrs_stability" in body["results"][0]
    assert "fsrs_difficulty" in body["results"][0]

    # Bob cannot access or review Alice's item
    assert bob_client.post(f"/api/revision/{item.id}/review/", {"outcome": "clean"}, format="json").status_code == 404
    assert bob_client.post(f"/api/revision/{item.id}/snooze/", {"days": 3}, format="json").status_code == 404

    # Snooze preserves ease factor
    snooze_res = alice_client.post(f"/api/revision/{item.id}/snooze/", {"days": 3}, format="json")
    assert snooze_res.status_code == 200
    assert snooze_res.json()["status"] == "snoozed"
    assert snooze_res.json()["ease_factor"] == 2.5

    # Clean review advances interval & status
    review_res = alice_client.post(f"/api/revision/{item.id}/review/", {"outcome": "clean"}, format="json")
    assert review_res.status_code == 200
    assert review_res.json()["status"] == "scheduled"
    assert review_res.json()["repetition_count"] == 1
