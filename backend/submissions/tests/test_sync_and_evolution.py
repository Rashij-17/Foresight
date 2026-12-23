"""Tests for idempotent sync-capture, live contest lockout, and Submission Evolution Analysis."""

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from submissions.models import Submission

User = get_user_model()


@pytest.mark.django_db
def test_sync_capture_is_idempotent_auto_analyzes_and_tracks_evolution():
    user = User.objects.create_user(username="sync_u", email="sync@example.com", password="StrongPassword!1")
    client = APIClient()
    client.force_authenticate(user=user)

    # Attempt #1 (WA with 32-bit int overflow)
    attempt1_payload = {
        "client_submission_uuid": "evt-0001-wa",
        "import_source": "browser_extension",
        "platform": "leetcode",
        "problem_url": "https://leetcode.com/problems/two-sum/",
        "language": "cpp",
        "verdict": "WA",
        "runtime_ms": 0,
        "memory_kb": None,
        "source_code": (
            "#include <iostream>\n"
            "int main() {\n"
            "    int a = 100000, b = 100000;\n"
            "    long long prod = a * b;\n"
            "    return 0;\n"
            "}\n"
        ),
    }

    r1 = client.post("/api/submissions/sync-capture/", attempt1_payload, format="json")
    assert r1.status_code == 201
    b1 = r1.json()
    assert b1["created"] is True
    assert b1["coding_assistance_enabled"] is True
    assert b1["submission"]["analysis_status"] == "analyzed"
    assert any(f["category_code"] == "INTEGER_OVERFLOW" for f in b1["findings"])

    # Retry with exact same client_submission_uuid -> must deduplicate cleanly!
    r1_retry = client.post("/api/submissions/sync-capture/", attempt1_payload, format="json")
    assert r1_retry.status_code == 200
    assert r1_retry.json()["created"] is False
    assert r1_retry.json()["duplicate"] is True
    assert Submission.objects.filter(user=user).count() == 1

    # Attempt #2 (AC fixing int -> 1LL * a * b)
    attempt2_payload = {
        "client_submission_uuid": "evt-0002-ac",
        "import_source": "workspace",
        "platform": "leetcode",
        "problem_url": "https://leetcode.com/problems/two-sum/",
        "language": "cpp",
        "verdict": "AC",
        "runtime_ms": 4,
        "memory_kb": 10240,
        "source_code": (
            "#include <iostream>\n"
            "int main() {\n"
            "    int a = 100000, b = 100000;\n"
            "    long long prod = 1LL * a * b;\n"
            "    return 0;\n"
            "}\n"
        ),
    }
    r2 = client.post("/api/submissions/sync-capture/", attempt2_payload, format="json")
    assert r2.status_code == 201
    sub2_id = r2.json()["submission"]["id"]
    assert r2.json()["submission"]["attempt_sequence"] == 2

    # Evolution endpoint compares Attempt #1 -> Attempt #2
    evo = client.get(f"/api/submissions/{sub2_id}/evolution/")
    assert evo.status_code == 200
    eb = evo.json()
    assert eb["has_previous"] is True
    assert eb["previous_submission"]["verdict"] == "WA"
    assert eb["current_submission"]["verdict"] == "AC"
    assert any(r["rule_code"] == "CPP_INT_MUL_OVERFLOW" for r in eb["resolved_findings"])
    assert eb["lines_added"] >= 1
    assert eb["lines_removed"] >= 1

    # Sync status lists automated captures
    status_res = client.get("/api/submissions/sync-status/")
    assert status_res.status_code == 200
    assert status_res.json()["total_automated_captures"] == 2


@pytest.mark.django_db
def test_contest_lockout_disables_assistance_in_sync_capture_and_isolates_evolution():
    u1 = User.objects.create_user(username="c1", email="c1@example.com", password="StrongPassword!1")
    u2 = User.objects.create_user(username="c2", email="c2@example.com", password="StrongPassword!1")
    c1 = APIClient()
    c1.force_authenticate(user=u1)

    res = c1.post(
        "/api/submissions/sync-capture/",
        {
            "client_submission_uuid": "contest-evt-1",
            "import_source": "browser_extension",
            "platform": "codeforces",
            "external_id": "1950A",
            "title": "Stair Peak",
            "language": "cpp",
            "verdict": "WA",
            "is_contest_submission": True,
            "source_code": "int main(){int x; return x;}",
        },
        format="json",
    )
    assert res.status_code == 201
    body = res.json()
    assert body["contest_lockout_active"] is True
    assert body["coding_assistance_enabled"] is False
    assert body["findings"] == []  # coding assistance suppressed during live contest

    c2 = APIClient()
    c2.force_authenticate(user=u2)
    assert c2.get(f"/api/submissions/{body['submission']['id']}/evolution/").status_code == 403


@pytest.mark.django_db
def test_evolution_reports_next_comparison_and_approach_assessment():
    user = User.objects.create_user(
        username="evo_next",
        email="evo_next@example.com",
        password="StrongPassword123!",
    )
    client = APIClient()
    client.force_authenticate(user=user)

    r1 = client.post(
        "/api/submissions/sync-capture/",
        {
            "client_submission_uuid": "evo-next-1",
            "platform": "leetcode",
            "external_id": "bounds-task",
            "title": "Bounds Task",
            "language": "cpp",
            "verdict": "WA",
            "passed_test_count": 12,
            "source_code": "#include <vector>\nusing namespace std;\nint main(){ vector<int> a(5); for(int i=0;i<=a.size();i++) a[i]=i; }",
            "submitted_at": "2026-12-23T10:00:00Z",
        },
        format="json",
    )
    r2 = client.post(
        "/api/submissions/sync-capture/",
        {
            "client_submission_uuid": "evo-next-2",
            "platform": "leetcode",
            "external_id": "bounds-task",
            "title": "Bounds Task",
            "language": "cpp",
            "verdict": "AC",
            "passed_test_count": 50,
            "source_code": "#include <vector>\nusing namespace std;\nint main(){ vector<int> a(5); for(size_t i=0;i<a.size();i++) a[i]=static_cast<int>(i); }",
            "submitted_at": "2026-12-23T10:05:00Z",
        },
        format="json",
    )
    assert r1.status_code == 201 and r2.status_code == 201

    id1 = r1.data["submission"]["id"]
    id2 = r2.data["submission"]["id"]

    evo1 = client.get(f"/api/submissions/{id1}/evolution/")
    assert evo1.status_code == 200
    assert evo1.data["has_next"] is True
    assert evo1.data["next_comparison"]["approach_assessment"]["status"] == "improved"
    assert evo1.data["next_comparison"]["next_submission"]["verdict"] == "AC"
    assert len(evo1.data["mistake_pointers"]) >= 1

    evo2 = client.get(f"/api/submissions/{id2}/evolution/")
    assert evo2.status_code == 200
    assert evo2.data["has_previous"] is True
    assert evo2.data["approach_assessment"]["status"] == "improved"
