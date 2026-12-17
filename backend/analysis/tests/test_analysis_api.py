"""Integration tests for Phase 5 analysis API, 6-layer separation, feedback, and isolation."""

from datetime import datetime, timezone

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from analysis.models import EpistemicLayer
from submissions.services import ingest_submission, upsert_problem

User = get_user_model()


@pytest.mark.django_db
def test_analyze_metadata_only_emits_confirmed_verdict_and_insufficient_evidence():
    user = User.objects.create_user(username="meta_u", email="meta@example.com", password="StrongPassword!1")
    prob = upsert_problem(platform="codeforces", external_id="1900B", title="Test Prob")
    sub = ingest_submission(
        user=user,
        problem=prob,
        platform="codeforces",
        import_source="codeforces_api",
        language="cpp",
        verdict="TLE",
        submitted_at=datetime.now(tz=timezone.utc),
        source_code=None,
    ).submission

    client = APIClient()
    client.force_authenticate(user=user)

    res = client.post(f"/api/submissions/{sub.id}/analyze/")
    assert res.status_code == 200
    body = res.json()
    assert body["analysis_status"] == "metadata_only"
    layers = {f["epistemic_layer"]: f for f in body["findings"]}
    assert EpistemicLayer.CONFIRMED_VERDICT in layers
    assert layers[EpistemicLayer.CONFIRMED_VERDICT]["category_code"] == "VERDICT_TLE"
    assert layers[EpistemicLayer.CONFIRMED_VERDICT]["confidence"] == 1.0
    assert layers[EpistemicLayer.INFERRED_ROOT_CAUSE]["category_code"] == "UNKNOWN_INSUFFICIENT_EVIDENCE"


@pytest.mark.django_db
def test_analyze_cpp_submission_feedback_and_tenant_isolation():
    user_a = User.objects.create_user(username="ana_u1", email="u1@example.com", password="StrongPassword!1")
    user_b = User.objects.create_user(username="ana_u2", email="u2@example.com", password="StrongPassword!1")

    prob = upsert_problem(platform="codeforces", external_id="1901A", title="Line Trip")
    buggy_cpp = """
    #include <vector>
    using namespace std;
    int main() {
        int a = 100000, b = 100000;
        long long res = a * b;
        return 0;
    }
    """
    sub = ingest_submission(
        user=user_a,
        problem=prob,
        platform="codeforces",
        import_source="manual_entry",
        language="cpp",
        verdict="WA",
        submitted_at=datetime.now(tz=timezone.utc),
        source_code=buggy_cpp,
    ).submission

    client_a = APIClient()
    client_a.force_authenticate(user=user_a)

    res = client_a.post(f"/api/submissions/{sub.id}/analyze/")
    assert res.status_code == 200
    body = res.json()
    assert body["analysis_status"] == "analyzed"

    overflow_finding = next(
        f for f in body["findings"] if f["category_code"] == "INTEGER_OVERFLOW"
    )
    assert overflow_finding["epistemic_layer"] == EpistemicLayer.INFERRED_ROOT_CAUSE

    # User B cannot analyze or give feedback on User A's submission/finding
    client_b = APIClient()
    client_b.force_authenticate(user=user_b)
    assert client_b.post(f"/api/submissions/{sub.id}/analyze/").status_code == 403
    assert (
        client_b.patch(
            f"/api/mistakes/findings/{overflow_finding['id']}/feedback/",
            {"action": "confirm"},
            format="json",
        ).status_code
        == 403
    )

    # User A confirms finding -> promotes to USER_CONFIRMED with confidence 1.0
    fb = client_a.patch(
        f"/api/mistakes/findings/{overflow_finding['id']}/feedback/",
        {"action": "confirm"},
        format="json",
    )
    assert fb.status_code == 200
    assert fb.json()["epistemic_layer"] == EpistemicLayer.USER_CONFIRMED
    assert fb.json()["confidence"] == 1.0
    assert fb.json()["user_feedback_status"] == "confirmed"

    # Re-analyzing preserves user's confirmed feedback
    re_res = client_a.post(f"/api/submissions/{sub.id}/analyze/")
    re_overflow = next(
        f for f in re_res.json()["findings"] if f["rule_code"] == "CPP_INT_MUL_OVERFLOW"
    )
    assert re_overflow["user_feedback_status"] == "confirmed"
    assert re_overflow["epistemic_layer"] == EpistemicLayer.USER_CONFIRMED

    # Taxonomy endpoint lists all seeded categories and 6 layers
    tax = client_a.get("/api/analysis/taxonomy/")
    assert tax.status_code == 200
    assert len(tax.json()["epistemic_layers"]) == 6
    assert any(c["code"] == "UNKNOWN_INSUFFICIENT_EVIDENCE" for c in tax.json()["categories"])
