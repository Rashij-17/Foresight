"""Phase 1 security, authentication, and data-integrity regression tests."""

from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
import requests
from django.contrib.auth import get_user_model
from django.core.exceptions import ImproperlyConfigured
from django.test import override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import UserProfile
from agent.orchestrator import run_foresight_agent
from analysis.fingerprinting import rebuild_user_memory, update_memory_for_submission
from analysis.models import MistakeCategory, MistakeFingerprint, SubmissionAnalysis, SubmissionMistake
from analysis.services import analyze_submission
from analysis.taxonomy import ensure_mistake_categories_seeded
from mentor.providers import OllamaMentorProvider, resolve_mentor_provider
from ml_classifier.models import MLModelRun
from ml_classifier.trainer import (
    ARTIFACT_DIR,
    ConsentRequiredError,
    FEATURE_NAMES,
    predict_submission_category,
    purge_user_ml_artifacts,
)
from platforms.adapters.codeforces import CodeforcesAdapter
from platforms.models import PlatformAccount, Problem
from platforms.services import sync_codeforces_account
from submissions.models import Submission

User = get_user_model()


def _make_user(username: str, email: str, password: str = "StrongPass!2026", is_staff: bool = False):
    user = User.objects.create_user(username=username, email=email, password=password)
    if is_staff:
        user.is_staff = True
        user.save(update_fields=["is_staff"])
    return user


def _auth_client(user) -> APIClient:
    client = APIClient()
    refresh = RefreshToken.for_user(user)
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh.access_token}")
    return client


@pytest.mark.django_db
def test_c04_cookie_transport_omits_refresh_from_body_and_rotates():
    _make_user("cookietest", "cookietest@example.com")
    client = APIClient()

    login_res = client.post(
        "/api/auth/login/",
        {"identifier": "cookietest", "password": "StrongPass!2026"},
        format="json",
        HTTP_X_FORESIGHT_AUTH_TRANSPORT="cookie",
    )
    assert login_res.status_code == 200
    assert "access" in login_res.data["tokens"]
    assert "refresh" not in login_res.data["tokens"]
    assert "foresight_refresh" in login_res.cookies
    cookie = login_res.cookies["foresight_refresh"]
    assert cookie["httponly"] is True
    old_refresh = cookie.value

    # Cookie refresh without custom transport header must be rejected (CSRF defense).
    csrf_reject = client.post("/api/auth/refresh/", {}, format="json")
    assert csrf_reject.status_code == 403

    # Cookie refresh from untrusted Origin must be rejected.
    origin_reject = client.post(
        "/api/auth/refresh/",
        {},
        format="json",
        HTTP_X_FORESIGHT_AUTH_TRANSPORT="cookie",
        HTTP_ORIGIN="https://evil.example.com",
    )
    assert origin_reject.status_code == 403

    # Valid cookie refresh rotates token and keeps refresh out of JSON body.
    refresh_res = client.post(
        "/api/auth/refresh/",
        {},
        format="json",
        HTTP_X_FORESIGHT_AUTH_TRANSPORT="cookie",
    )
    assert refresh_res.status_code == 200
    assert "access" in refresh_res.data
    assert "refresh" not in refresh_res.data
    assert refresh_res.cookies["foresight_refresh"].value != old_refresh

    # Old rotated refresh token must be blacklisted.
    reuse_res = client.post("/api/auth/refresh/", {"refresh": old_refresh}, format="json")
    assert reuse_res.status_code == 401

    # Logout via cookie blacklists token and clears cookie.
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh_res.data['access']}")
    logout_res = client.post(
        "/api/auth/logout/",
        {},
        format="json",
        HTTP_X_FORESIGHT_AUTH_TRANSPORT="cookie",
    )
    assert logout_res.status_code == 200
    assert logout_res.cookies["foresight_refresh"].value == ""


@pytest.mark.django_db
def test_c04_logout_rejects_other_users_refresh_token():
    user_a = _make_user("usera_logout", "usera_logout@example.com")
    user_b = _make_user("userb_logout", "userb_logout@example.com")
    refresh_b = str(RefreshToken.for_user(user_b))

    client_a = _auth_client(user_a)
    res = client_a.post("/api/auth/logout/", {"refresh": refresh_b}, format="json")
    assert res.status_code == 403


@pytest.mark.django_db
def test_h01_codeforces_network_error_never_leaks_api_key_or_sig():
    session = MagicMock()
    session.get.side_effect = requests.ConnectionError(
        "HTTPSConnectionPool host=codeforces.com apiKey=SUPERSECRETKEY&apiSig=123456abcdef"
    )
    adapter = CodeforcesAdapter(session=session, sleep_fn=lambda _: None)

    with pytest.raises(Exception) as exc_info:
        adapter._get("user.status", {"handle": "demo", "apiKey": "SUPERSECRETKEY", "apiSig": "123456abcdef"})

    msg = str(exc_info.value)
    assert "SUPERSECRETKEY" not in msg
    assert "123456abcdef" not in msg
    assert "apiKey" not in msg


@pytest.mark.django_db
def test_h02_decryption_failure_resets_sync_status_to_error():
    user = _make_user("cf_decrypt", "cf_decrypt@example.com")
    account = PlatformAccount.objects.create(
        user=user,
        platform="codeforces",
        handle="tourist",
        encrypted_api_key="invalid-cipher",
        encrypted_api_secret="invalid-secret",
        include_sources_consent=True,
    )

    with patch("platforms.services.decrypt_secret", side_effect=ImproperlyConfigured("bad key")):
        with pytest.raises(Exception) as exc_info:
            sync_codeforces_account(account, include_sources=True)

    account.refresh_from_db()
    assert account.sync_status == PlatformAccount.SyncStatus.ERROR
    assert "bad key" not in account.last_error
    assert "decrypted" in str(exc_info.value).lower()


@pytest.mark.django_db
def test_h03_problemset_sync_is_admin_only_and_validates_limit():
    normal_user = _make_user("normal_cf", "normal_cf@example.com")
    admin_user = _make_user("admin_cf", "admin_cf@example.com", is_staff=True)

    res_forbidden = _auth_client(normal_user).post(
        "/api/platforms/codeforces/problemset/sync/", {"limit": 10}, format="json"
    )
    assert res_forbidden.status_code == 403

    res_bad = _auth_client(admin_user).post(
        "/api/platforms/codeforces/problemset/sync/", {"limit": "not-an-int"}, format="json"
    )
    assert res_bad.status_code == 400

    res_oob = _auth_client(admin_user).post(
        "/api/platforms/codeforces/problemset/sync/", {"limit": 99999}, format="json"
    )
    assert res_oob.status_code == 400

    res_bool = _auth_client(admin_user).post(
        "/api/platforms/codeforces/problemset/sync/", {"limit": True}, format="json"
    )
    assert res_bool.status_code == 400


@pytest.mark.django_db
def test_h04_csv_and_json_import_limits_and_validation():
    user = _make_user("importer", "importer@example.com")
    client = _auth_client(user)

    # Non-string csv_text -> 400
    assert client.post("/api/submissions/import-csv/", {"csv_text": ["bad"]}, format="json").status_code == 400

    # Oversized csv_text (> 1 MB) -> 400
    big_csv = "platform,external_id,title,language,verdict\n" + ("a" * (1024 * 1024 + 50))
    assert client.post("/api/submissions/import-csv/", {"csv_text": big_csv}, format="json").status_code == 400

    # > 500 rows CSV -> 400
    header = "platform,external_id,title,language,verdict\n"
    many_rows = header + "".join(f"leetcode,p-{i},P {i},cpp,WA\n" for i in range(501))
    assert client.post("/api/submissions/import-csv/", {"csv_text": many_rows}, format="json").status_code == 400

    # Non-object row in JSON import -> 400
    assert client.post("/api/submissions/import-json/", {"submissions": ["bad"]}, format="json").status_code == 400

    # Negative metrics rejected per row rather than stored
    neg_res = client.post(
        "/api/submissions/import-json/",
        {
            "submissions": [
                {
                    "platform": "leetcode",
                    "external_id": "neg-test",
                    "title": "Neg Test",
                    "language": "cpp",
                    "verdict": "WA",
                    "runtime_ms": -5,
                }
            ]
        },
        format="json",
    )
    assert neg_res.status_code == 200
    assert neg_res.data["created_count"] == 0
    assert neg_res.data["error_count"] == 1


@pytest.mark.django_db
def test_h05_sync_capture_enforces_contest_lockout_without_running_analysis():
    user = _make_user("contestant", "contestant@example.com")
    client = _auth_client(user)

    res = client.post(
        "/api/submissions/sync-capture/",
        {
            "client_submission_uuid": "contest-uuid-1",
            "import_source": "browser_extension",
            "platform": "leetcode",
            "external_id": "contest-p1",
            "title": "Contest P1",
            "language": "cpp",
            "verdict": "WA",
            "submitted_at": "2026-12-19T12:00:00Z",
            "is_contest_submission": True,
            "auto_analyze": True,
            "source_code": "int main(){ int a=1e9, b=1e9; int c = a*b; return 0; }",
        },
        format="json",
    )
    assert res.status_code == 201
    assert res.data["contest_lockout_active"] is True
    assert res.data["coding_assistance_enabled"] is False
    assert res.data["analysis"] is None
    assert res.data["findings"] == []

    sub_id = res.data["submission"]["id"]
    assert SubmissionAnalysis.objects.filter(submission_id=sub_id).count() == 0
    assert SubmissionMistake.objects.filter(submission_id=sub_id).count() == 0

    # After contest ends (practice capture), analysis runs normally.
    practice_res = client.post(
        "/api/submissions/sync-capture/",
        {
            "client_submission_uuid": "practice-uuid-1",
            "import_source": "browser_extension",
            "platform": "leetcode",
            "external_id": "practice-p1",
            "title": "Practice P1",
            "language": "cpp",
            "verdict": "WA",
            "submitted_at": "2026-12-19T14:00:00Z",
            "is_contest_submission": False,
            "auto_analyze": True,
            "source_code": "int main(){ int a=1e9, b=1e9; int c = a*b; return 0; }",
        },
        format="json",
    )
    assert practice_res.status_code == 201
    assert practice_res.data["contest_lockout_active"] is False
    assert practice_res.data["analysis"] is not None
    assert len(practice_res.data["findings"]) >= 1


@pytest.mark.django_db
def test_h06_rebuild_preserves_overrides_and_agent_reports_real_findings():
    ensure_mistake_categories_seeded()
    user = _make_user("agent_mem", "agent_mem@example.com")
    prob = Problem.objects.create(
        platform="leetcode",
        external_id="ovf-1",
        title="Overflow Check",
        canonical_url="https://leetcode.com/problems/ovf-1/",
    )
    sub = Submission.objects.create(
        user=user,
        problem=prob,
        platform="leetcode",
        import_source="manual",
        language="cpp",
        verdict="WA",
        source_code="int solve(int a, int b) { int x = a * b; return x; }",
        submitted_at=datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc),
    )

    _, mistakes = analyze_submission(sub, run_external=False)
    assert len(mistakes) >= 1

    fp = MistakeFingerprint.objects.filter(user=user).first()
    assert fp is not None
    original_pk = fp.id
    fp.is_dismissed = True
    fp.user_note = "Remember to cast to long long"
    fp.manual_revision_marked = True
    fp.save()

    rebuild_user_memory(user)
    fp_after = MistakeFingerprint.objects.get(id=original_pk)
    assert fp_after.is_dismissed is True
    assert fp_after.user_note == "Remember to cast to long long"
    assert fp_after.manual_revision_marked is True

    # Agent static_analysis step must parse tuple return and report real findings count.
    run = run_foresight_agent(user, submission=sub, trigger_type="NEW_SUBMISSION")
    sa_step = next(s for s in run.step_outputs if s["step"] == "static_analysis")
    assert sa_step["status"] == "ok"
    assert sa_step["findings"] >= 1


@pytest.mark.django_db
def test_h07_ollama_disabled_skips_http_probe(monkeypatch):
    monkeypatch.setenv("OLLAMA_ENABLED", "False")
    with patch("mentor.providers.requests.get") as mock_get:
        assert OllamaMentorProvider().is_available() is False
        provider = resolve_mentor_provider(prefer_template=False)
        assert provider.name == "template_fallback"
        mock_get.assert_not_called()


@pytest.mark.django_db
def test_h08_ml_consent_revocation_and_artifact_containment(tmp_path):
    user_a = _make_user("ml_a", "ml_a@example.com")
    user_b = _make_user("ml_b", "ml_b@example.com")
    UserProfile.objects.filter(user=user_a).update(allow_ml_training_consent=True)
    UserProfile.objects.filter(user=user_b).update(allow_ml_training_consent=True)

    prob = Problem.objects.create(platform="leetcode", external_id="ml-p", title="ML P")
    sub_a = Submission.objects.create(
        user=user_a,
        problem=prob,
        platform="leetcode",
        import_source="manual",
        language="cpp",
        verdict="WA",
        submitted_at=datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc),
    )

    # Untrusted path outside ARTIFACT_DIR must never be loaded.
    evil_file = tmp_path / f"user_{user_a.id}_logreg.joblib"
    evil_file.write_bytes(b"not-a-model")
    run_evil = MLModelRun.objects.create(
        user=user_a,
        algorithm="logreg",
        sample_count=10,
        distinct_problems_count=5,
        class_count=2,
        macro_f1=0.8,
        accuracy=0.8,
        baseline_macro_f1=0.5,
        promoted=True,
        artifact_path=str(evil_file),
    )
    with patch("joblib.load") as mock_load:
        assert predict_submission_category(user_a, sub_a) is None
        mock_load.assert_not_called()
    run_evil.delete()

    # Missing scikit-learn returns HTTP 503 instead of unhandled 500.
    with patch("ml_classifier.views.train_user_classifier", side_effect=RuntimeError("scikit-learn not installed")):
        missing_res = _auth_client(user_a).post("/api/ml/train/", {"algorithm": "logistic_regression"}, format="json")
        assert missing_res.status_code == 503

    # Cross-user artifact filename inside ARTIFACT_DIR must never be loaded.
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    other_file = ARTIFACT_DIR / f"user_{user_b.id}_logreg.joblib"
    other_file.write_bytes(b"placeholder")
    try:
        MLModelRun.objects.create(
            user=user_a,
            algorithm="logreg",
            sample_count=10,
            distinct_problems_count=5,
            class_count=2,
            macro_f1=0.8,
            accuracy=0.8,
            baseline_macro_f1=0.5,
            promoted=True,
            artifact_path=str(other_file),
        )
        with patch("joblib.load") as mock_load:
            assert predict_submission_category(user_a, sub_a) is None
            mock_load.assert_not_called()

        # Revoking consent via PATCH /api/profile/ blocks predict and purges owned artifact.
        owned_file = ARTIFACT_DIR / f"user_{user_a.id}_logreg.joblib"
        owned_file.write_bytes(b"owned-placeholder")
        owned_run = MLModelRun.objects.create(
            user=user_a,
            algorithm="logreg",
            sample_count=10,
            distinct_problems_count=5,
            class_count=2,
            macro_f1=0.8,
            accuracy=0.8,
            baseline_macro_f1=0.5,
            promoted=True,
            artifact_path=str(owned_file),
        )

        client_a = _auth_client(user_a)
        patch_res = client_a.patch(
            "/api/profile/", {"allow_ml_training_consent": False}, format="json"
        )
        assert patch_res.status_code == 200
        assert not owned_file.exists()
        owned_run.refresh_from_db()
        assert owned_run.artifact_path == ""

        pred_res = client_a.post(
            "/api/ml/predict/", {"submission_id": sub_a.id}, format="json"
        )
        assert pred_res.status_code == 403
        with pytest.raises(ConsentRequiredError):
            predict_submission_category(user_a, sub_a)
    finally:
        if other_file.exists():
            other_file.unlink()
        owned_check = ARTIFACT_DIR / f"user_{user_a.id}_logreg.joblib"
        if owned_check.exists():
            owned_check.unlink()
