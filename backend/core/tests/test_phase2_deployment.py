"""Phase 2 deployment, PostgreSQL config, persistent ML storage, and sync-lock tests."""

import importlib
import logging
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ImproperlyConfigured
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import UserProfile
from analysis.models import MistakeCategory, SubmissionAnalysis, SubmissionMistake
from analysis.taxonomy import ensure_mistake_categories_seeded
from config import settings as base_settings
from config.logging_filters import SensitiveDataFilter, redact_sensitive_text
from ml_classifier.models import MLModelRun
from ml_classifier.trainer import (
    FEATURE_NAMES,
    predict_submission_category,
    purge_user_ml_artifacts,
    train_user_classifier,
)
from platforms.adapters.base import PlatformAdapterError
from platforms.adapters.codeforces import CodeforcesAdapter
from platforms.models import PlatformAccount, Problem
from platforms.services import SyncAlreadyInProgressError, sync_codeforces_account
from submissions.models import Submission

User = get_user_model()


def _make_user(username: str, email: str):
    return User.objects.create_user(username=username, email=email, password="StrongPass!2026")


def _auth_client(user) -> APIClient:
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(user).access_token}")
    return client


def test_c02_production_refuses_sqlite_fallback_and_configures_neon_pooler(monkeypatch):
    # Missing DATABASE_URL in production must fail loudly (no silent SQLite fallback).
    monkeypatch.setattr("dotenv.load_dotenv", lambda *args, **kwargs: False)
    monkeypatch.setenv("DJANGO_ENV", "production")
    monkeypatch.setenv("DJANGO_DEBUG", "False")
    monkeypatch.setenv("DJANGO_SECRET_KEY", "x" * 64)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("REQUIRE_POSTGRES", raising=False)
    for var in (
        "SECURE_HSTS_SECONDS",
        "SECURE_SSL_REDIRECT",
        "SESSION_COOKIE_SECURE",
        "CSRF_COOKIE_SECURE",
        "AUTH_REFRESH_COOKIE_SECURE",
    ):
        monkeypatch.delenv(var, raising=False)

    with pytest.raises(ImproperlyConfigured, match="DATABASE_URL"):
        importlib.reload(base_settings)

    # Neon pooler URL configures SSL + disables server-side cursors + conn_max_age=0.
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql://user:pass@ep-demo-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require",
    )
    reloaded = importlib.reload(base_settings)
    db = reloaded.DATABASES["default"]
    assert db["ENGINE"] == "django.db.backends.postgresql"
    assert db["DISABLE_SERVER_SIDE_CURSORS"] is True
    assert db["CONN_MAX_AGE"] == 0
    assert db["CONN_HEALTH_CHECKS"] is True
    assert reloaded.DEBUG is False
    assert reloaded.SECURE_PROXY_SSL_HEADER == ("HTTP_X_FORWARDED_PROTO", "https")
    assert reloaded.SECURE_HSTS_SECONDS == 3600
    assert "whitenoise.middleware.WhiteNoiseMiddleware" in reloaded.MIDDLEWARE

    # Restore clean non-prod module state for subsequent tests.
    monkeypatch.setenv("DJANGO_ENV", "test")
    monkeypatch.setenv("DJANGO_DEBUG", "True")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    importlib.reload(base_settings)


def test_c03_sensitive_log_filter_redacts_secrets():
    raw = (
        "Failed GET https://codeforces.com/api/user.status?apiKey=ABC123&apiSig=SIG999 "
        "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abc.def "
        "postgresql://admin:Sup3rSecretPass@db.neon.tech/neondb"
    )
    cleaned = redact_sensitive_text(raw)
    assert "ABC123" not in cleaned
    assert "SIG999" not in cleaned
    assert "eyJhbGciOiJIUzI1NiJ9" not in cleaned
    assert "Sup3rSecretPass" not in cleaned
    assert "[REDACTED]" in cleaned

    rec = logging.LogRecord(
        name="test",
        level=logging.WARNING,
        pathname=__file__,
        lineno=1,
        msg="token=%s",
        args=("my-secret-token",),
        exc_info=None,
    )
    SensitiveDataFilter().filter(rec)
    assert "my-secret-token" not in rec.getMessage()
    assert "[REDACTED]" in rec.getMessage()


@pytest.mark.django_db
def test_step6_ml_model_persists_in_db_blob_with_hmac_integrity():
    ensure_mistake_categories_seeded()
    user = _make_user("ml_blob_user", "ml_blob_user@example.com")
    UserProfile.objects.filter(user=user).update(allow_ml_training_consent=True)

    cat_a = MistakeCategory.objects.get(code="INTEGER_OVERFLOW")
    cat_b = MistakeCategory.objects.get(code="BOUNDARY_CONDITIONS")

    # Seed 8 distinct problems across 2 clear classes so GroupKFold beats majority baseline.
    submissions = []
    for i in range(8):
        prob = Problem.objects.create(
            platform="leetcode",
            external_id=f"blob-p-{i}",
            title=f"Blob Problem {i}",
        )
        is_ovf = i % 2 == 0
        sub = Submission.objects.create(
            user=user,
            problem=prob,
            platform="leetcode",
            import_source="manual",
            language="cpp",
            verdict="WA" if is_ovf else "RE",
            source_code=(
                "int f(int a,int b){return a*b;}" * 4
                if is_ovf
                else "for(int i=0;i<=n;i++) v[i]=0;"
            ),
            submitted_at=datetime(2026, 12, 10 + i, 12, 0, tzinfo=timezone.utc),
        )
        SubmissionAnalysis.objects.create(
            submission=sub,
            ast_metrics={"lines": 25 if is_ovf else 3, "loops": 0 if is_ovf else 3},
        )
        SubmissionMistake.objects.create(
            submission=sub,
            category=cat_a if is_ovf else cat_b,
            epistemic_layer="static_finding",
            source_tool="cpp_ast",
            rule_code="TEST_OVF" if is_ovf else "TEST_BND",
            explanation="test",
            user_feedback_status="confirmed",
        )
        submissions.append(sub)

    run = train_user_classifier(user, algorithm="logistic_regression")
    assert run.promoted is True
    assert run.artifact_path == ""  # No local disk dependency!
    assert run.artifact_blob is not None
    assert run.artifact_size_bytes > 0
    assert len(run.artifact_sha256) == 64
    assert len(run.artifact_hmac) == 64

    # Simulated restart: load directly from DB blob and predict.
    pred = predict_submission_category(user, submissions[0])
    assert pred is not None
    assert pred["storage_backend"] == "database_blob"
    assert pred["predicted_category"] in {"INTEGER_OVERFLOW", "BOUNDARY_CONDITIONS"}

    # Tampered DB blob must be rejected by SHA-256 / HMAC check before joblib.load.
    run.artifact_blob = bytes(run.artifact_blob)[:-1] + b"X"
    run.save(update_fields=["artifact_blob"])
    assert predict_submission_category(user, submissions[0]) is None

    # Consent revocation wipes binary blob cleanly.
    removed = purge_user_ml_artifacts(user)
    assert removed >= 1
    run.refresh_from_db()
    assert run.artifact_blob is None
    assert run.artifact_sha256 == ""
    assert run.artifact_hmac == ""
    assert run.artifact_size_bytes == 0


@pytest.mark.django_db
def test_step7_codeforces_sync_lock_stale_recovery_and_budget():
    user = _make_user("cf_lock_user", "cf_lock_user@example.com")
    account = PlatformAccount.objects.create(
        user=user,
        platform="codeforces",
        handle="tourist",
        sync_status=PlatformAccount.SyncStatus.SYNCING,
    )

    # Fresh SYNCING lock rejects duplicate concurrent sync with 409 Conflict.
    res_409 = _auth_client(user).post(f"/api/platforms/accounts/{account.id}/sync/", {"count": 10}, format="json")
    assert res_409.status_code == 409

    # Stale lock older than 120s recovers automatically and runs sync.
    PlatformAccount.objects.filter(pk=account.pk).update(
        updated_at=datetime.now(tz=timezone.utc) - timedelta(seconds=300)
    )
    account.refresh_from_db()
    fake_adapter = MagicMock()
    fake_adapter.fetch_profile.return_value = MagicMock(rating=3000, max_rating=3500, rank="LGM")
    fake_adapter.fetch_rating_history.return_value = []
    fake_adapter.fetch_submissions.return_value = []

    summary = sync_codeforces_account(account, count=9999, adapter=fake_adapter)
    assert summary["fetched_count"] == 0
    # Requested count must be clamped to CF_MAX_SYNC_COUNT (100).
    _, kwargs = fake_adapter.fetch_submissions.call_args
    assert kwargs["count"] == 100

    # Budget expiry stops CodeforcesAdapter cleanly before making HTTP calls.
    session = MagicMock()
    adapter = CodeforcesAdapter(
        session=session,
        monotonic_fn=lambda: 100.0,
        sleep_fn=lambda _: None,
    )
    adapter._deadline = 50.0  # already past deadline
    with pytest.raises(PlatformAdapterError, match="time budget"):
        adapter._get("user.info", {"handles": "tourist"})
    session.get.assert_not_called()
