"""Tests for Phase 11 Optional Local AI Mentor (Ollama + Template Fallback)."""

from __future__ import annotations

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User, UserProfile
from analysis.models import MistakeCategory, MistakeFingerprint
from mentor.providers import OllamaMentorProvider, TemplateFallbackProvider, GroundedMentorContext
from platforms.models import PlatformChoice, Problem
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
def test_template_fallback_mentor_is_evidence_grounded_and_socratic():
    user = _make_user("mentor_tpl", "mentor_tpl@example.com")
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
        user=user,
        category=cat,
        canonical_key="BOUNDARY_CONDITIONS::OFF_BY_ONE",
        fingerprint_hash="fp-mentor-1",
        title="Off-by-one loop bound",
        lifecycle_status=MistakeFingerprint.LifecycleStatus.RECURRING,
        occurrence_count=3,
        distinct_problem_count=2,
        first_seen_at=now,
        last_seen_at=now,
    )

    client = _auth_client(user)
    res = client.post(
        "/api/mentor/ask/",
        {
            "hint_level": 1,
            "question": "Why does my loop skip the last element?",
            "prefer_template": True,
        },
        format="json",
    )
    assert res.status_code == 201
    body = res.json()
    assert body["provider"] == "template_fallback"
    assert body["is_fallback"] is True
    assert body["hint_level"] == 1
    assert "Off-by-one loop bound" in body["guidance_text"]
    assert any("Off-by-one loop bound" in ev for ev in body["evidence_used"])


@pytest.mark.django_db
def test_contest_submission_blocks_mentor_hints():
    user = _make_user("mentor_contest", "mentor_contest@example.com")
    prob = Problem.objects.create(
        platform=PlatformChoice.CODEFORCES,
        external_id="2100A",
        title="Live Contest Problem",
    )
    sub = Submission.objects.create(
        user=user,
        problem=prob,
        platform=PlatformChoice.CODEFORCES,
        import_source=Submission.ImportSource.WORKSPACE,
        language=Submission.Language.CPP,
        verdict=Submission.Verdict.WA,
        is_contest_submission=True,
        submitted_at=timezone.now(),
    )

    client = _auth_client(user)
    res = client.post(
        "/api/mentor/ask/",
        {"submission_id": sub.id, "hint_level": 2, "prefer_template": True},
        format="json",
    )
    assert res.status_code == 403
    assert res.json()["contest_lockout_active"] is True


@pytest.mark.django_db
def test_ollama_provider_used_when_available_and_isolated_sessions(monkeypatch):
    alice = _make_user("mentor_alice", "mentor_alice@example.com")
    bob = _make_user("mentor_bob", "mentor_bob@example.com")

    monkeypatch.setenv("OLLAMA_ENABLED", "True")
    monkeypatch.setattr(OllamaMentorProvider, "is_available", lambda self: True)

    def fake_generate(self, ctx: GroundedMentorContext):
        return TemplateFallbackProvider().generate_guidance(ctx).__class__(
            provider="ollama",
            model_name="qwen2.5-coder:1.5b",
            is_fallback=False,
            guidance_text="Check your loop invariant on index n-1.",
            hint_level=ctx.hint_level,
            evidence_used=ctx.evidence_summary(),
        )

    monkeypatch.setattr(OllamaMentorProvider, "generate_guidance", fake_generate)

    alice_client = _auth_client(alice)
    bob_client = _auth_client(bob)

    status_res = alice_client.get("/api/mentor/status/")
    assert status_res.status_code == 200
    assert status_res.json()["ollama_available"] is True
    assert status_res.json()["active_provider"] == "ollama"

    ask_res = alice_client.post("/api/mentor/ask/", {"hint_level": 2}, format="json")
    assert ask_res.status_code == 201
    assert ask_res.json()["provider"] == "ollama"
    assert ask_res.json()["is_fallback"] is False

    # Bob sees zero of Alice's mentor sessions
    assert bob_client.get("/api/mentor/sessions/").json()["count"] == 0
    assert alice_client.get("/api/mentor/sessions/").json()["count"] == 1
