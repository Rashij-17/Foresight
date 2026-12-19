"""Tests for Phase 12 Consent-Gated Local ML Mistake Classifier."""

from __future__ import annotations

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User, UserProfile
from analysis.models import MistakeCategory, SubmissionMistake
from platforms.models import PlatformChoice, Problem
from submissions.models import Submission


def _make_user(username: str, email: str, *, ml_consent: bool = False) -> User:
    user = User.objects.create_user(
        username=username,
        email=email,
        password="StrongPassword!2026",
        onboarding_completed=True,
    )
    UserProfile.objects.update_or_create(
        user=user,
        defaults={"allow_ml_training_consent": ml_consent},
    )
    return user


def _auth_client(user: User) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.mark.django_db
def test_ml_training_blocked_without_explicit_consent():
    user = _make_user("ml_noconsent", "ml_noconsent@example.com", ml_consent=False)
    client = _auth_client(user)

    status_res = client.get("/api/ml/status/")
    assert status_res.status_code == 200
    assert status_res.json()["consent_enabled"] is False
    assert status_res.json()["eligible_samples"] == 0

    train_res = client.post("/api/ml/train/", {"algorithm": "logistic_regression"}, format="json")
    assert train_res.status_code == 403
    assert train_res.json()["consent_required"] is True


@pytest.mark.django_db
def test_ml_training_group_kfold_and_advisory_prediction(tmp_path, monkeypatch):
    from ml_classifier import trainer

    monkeypatch.setattr(trainer, "ARTIFACT_DIR", tmp_path)

    user = _make_user("ml_yes", "ml_yes@example.com", ml_consent=True)
    cat_overflow, _ = MistakeCategory.objects.get_or_create(
        code="INTEGER_OVERFLOW",
        defaults={"name": "Integer Overflow", "default_layer": "STATIC_FINDING", "is_verdict_category": False},
    )
    cat_tle, _ = MistakeCategory.objects.get_or_create(
        code="COMPLEXITY",
        defaults={"name": "Complexity", "default_layer": "OPTIMIZATION_OPPORTUNITY", "is_verdict_category": False},
    )

    now = timezone.now()
    sample_subs = []
    # 4 distinct WA overflow problems + 4 distinct TLE complexity problems -> clear signal
    for i in range(4):
        p_wa = Problem.objects.create(
            platform=PlatformChoice.CODEFORCES,
            external_id=f"ML_WA_{i}",
            title=f"Overflow Problem {i}",
            difficulty_numeric=1200 + i * 50,
        )
        s_wa = Submission.objects.create(
            user=user,
            problem=p_wa,
            platform=PlatformChoice.CODEFORCES,
            import_source=Submission.ImportSource.MANUAL_ENTRY,
            language=Submission.Language.CPP,
            verdict=Submission.Verdict.WA,
            runtime_ms=15,
            memory_kb=1024,
            source_code="int main(){ long long x = a * b; }",
            submitted_at=now,
        )
        SubmissionMistake.objects.create(
            submission=s_wa,
            category=cat_overflow,
            epistemic_layer="USER_CONFIRMED",
            source_tool="dsa_rule_engine",
            confidence=1.0,
            explanation="Overflow",
            user_feedback_status="confirmed",
        )
        sample_subs.append(s_wa)

        p_tle = Problem.objects.create(
            platform=PlatformChoice.CODEFORCES,
            external_id=f"ML_TLE_{i}",
            title=f"Complexity Problem {i}",
            difficulty_numeric=1600 + i * 50,
        )
        s_tle = Submission.objects.create(
            user=user,
            problem=p_tle,
            platform=PlatformChoice.CODEFORCES,
            import_source=Submission.ImportSource.MANUAL_ENTRY,
            language=Submission.Language.CPP,
            verdict=Submission.Verdict.TLE,
            runtime_ms=2000,
            memory_kb=2048,
            source_code="int main(){ for(int i=0;i<n;i++) for(int j=0;j<n;j++){} }",
            submitted_at=now,
        )
        SubmissionMistake.objects.create(
            submission=s_tle,
            category=cat_tle,
            epistemic_layer="USER_CONFIRMED",
            source_tool="dsa_rule_engine",
            confidence=1.0,
            explanation="TLE",
            user_feedback_status="confirmed",
        )
        sample_subs.append(s_tle)

    client = _auth_client(user)
    train_res = client.post("/api/ml/train/", {"algorithm": "logistic_regression"}, format="json")
    assert train_res.status_code == 201
    body = train_res.json()
    assert body["sample_count"] == 8
    assert body["distinct_problems_count"] == 8
    assert body["cv_scheme"].startswith("GroupKFold")
    assert body["macro_f1"] > body["baseline_macro_f1"]
    assert body["promoted"] is True

    pred_res = client.post("/api/ml/predict/", {"submission_id": sample_subs[0].id}, format="json")
    assert pred_res.status_code == 200
    assert pred_res.json()["available"] is True
    assert pred_res.json()["predicted_category"] == "INTEGER_OVERFLOW"
    assert "Advisory ML hypothesis" in pred_res.json()["epistemic_note"]
