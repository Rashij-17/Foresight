"""Tests for Phase 13 contest-gated Predictive Mistake Prevention (Module K)."""

from __future__ import annotations

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User, UserProfile
from analysis.models import MistakeCategory, MistakeFingerprint


def _make_user(username: str, email: str) -> User:
    user = User.objects.create_user(
        username=username,
        email=email,
        password="StrongPassword!2026",
        onboarding_completed=True,
    )
    UserProfile.objects.update_or_create(user=user, defaults={"preferred_languages": ["cpp"]})
    return user


def _auth_client(user: User) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.mark.django_db
def test_contest_mode_blocks_pre_submit_alerts():
    user = _make_user("prev_contest", "prev_contest@example.com")
    client = _auth_client(user)

    res = client.post(
        "/api/prevention/check/",
        {
            "source_code": "int main(){ int a=1,b=2; long long c = a * b; }",
            "language": "cpp",
            "is_contest_active": True,
        },
        format="json",
    )
    assert res.status_code == 403
    assert res.json()["contest_lockout_active"] is True


@pytest.mark.django_db
def test_detects_direct_historical_match_and_isolates_users():
    alice = _make_user("prev_alice", "prev_alice@example.com")
    bob = _make_user("prev_bob", "prev_bob@example.com")
    now = timezone.now()

    cat, _ = MistakeCategory.objects.get_or_create(
        code="BOUNDARY_CONDITIONS",
        defaults={
            "name": "Boundary Conditions",
            "default_layer": "STATIC_FINDING",
            "is_verdict_category": False,
        },
    )
    MistakeFingerprint.objects.create(
        user=alice,
        category=cat,
        canonical_key="BOUNDARY_CONDITIONS::INCLUSIVE_UPPER_BOUND",
        fingerprint_hash="fp-prev-1",
        title="Off-by-one loop bound",
        related_concepts=["arrays", "binary-search"],
        lifecycle_status=MistakeFingerprint.LifecycleStatus.RECURRING,
        occurrence_count=3,
        distinct_problem_count=2,
        first_seen_at=now,
        last_seen_at=now,
    )

    draft_cpp = """
    #include <vector>
    using namespace std;
    int sum(vector<int>& a) {
        int n = a.size();
        int total = 0;
        for (int i = 0; i <= n; ++i) {
            total += a[i];
        }
        return total;
    }
    """

    alice_res = _auth_client(alice).post(
        "/api/prevention/check/",
        {"source_code": draft_cpp, "language": "cpp", "tags": ["arrays"]},
        format="json",
    )
    assert alice_res.status_code == 200
    body = alice_res.json()
    assert body["contest_lockout_active"] is False
    assert body["alert_count"] >= 1
    assert any(
        a["category_code"] == "BOUNDARY_CONDITIONS" and a["is_confirmed_bug"] is False
        for a in body["alerts"]
    )

    # Bob has no fingerprints, so he does not see Alice's historical pattern alert
    bob_res = _auth_client(bob).post(
        "/api/prevention/check/",
        {"source_code": "int main() { return 0; }", "language": "cpp", "tags": ["arrays"]},
        format="json",
    )
    assert bob_res.status_code == 200
    assert bob_res.json()["alert_count"] == 0
    assert bob_res.json()["risk_level"] == "low"


@pytest.mark.django_db
def test_concept_history_reminder_without_static_match():
    user = _make_user("prev_concept", "prev_concept@example.com")
    now = timezone.now()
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
        fingerprint_hash="fp-prev-ovf",
        title="32-bit int multiply overflow",
        related_concepts=["math-number-theory"],
        lifecycle_status=MistakeFingerprint.LifecycleStatus.RECURRING,
        occurrence_count=2,
        distinct_problem_count=2,
        first_seen_at=now,
        last_seen_at=now,
    )

    res = _auth_client(user).post(
        "/api/prevention/check/",
        {"source_code": "int main() { return 0; }", "language": "cpp", "tags": ["math"]},
        format="json",
    )
    assert res.status_code == 200
    body = res.json()
    assert body["risk_level"] == "moderate"
    assert any(a["match_type"] == "concept_history" for a in body["alerts"])
