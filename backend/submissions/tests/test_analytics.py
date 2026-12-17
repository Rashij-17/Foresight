"""Tests for Phase 4 submission & verdict analytics endpoint."""

from datetime import datetime, timedelta, timezone

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from platforms.models import PlatformAccount
from submissions.services import ingest_submission, upsert_problem

User = get_user_model()


@pytest.mark.django_db
def test_analytics_empty_user_returns_null_rates_and_averages():
    user = User.objects.create_user(username="empty", email="empty@example.com", password="StrongPassword!1")
    client = APIClient()
    client.force_authenticate(user=user)

    res = client.get("/api/submissions/analytics/")
    assert res.status_code == 200
    summary = res.json()["summary"]
    assert summary["total_submissions"] == 0
    assert summary["submission_acceptance_rate"] is None
    assert summary["distinct_solve_rate"] is None
    assert summary["avg_runtime_ms"] is None
    assert summary["avg_memory_kb"] is None
    assert res.json()["verdict_distribution"] == []


@pytest.mark.django_db
def test_analytics_null_vs_zero_and_first_attempt_and_isolation():
    user_a = User.objects.create_user(username="ana_a", email="ana_a@example.com", password="StrongPassword!1")
    user_b = User.objects.create_user(username="ana_b", email="ana_b@example.com", password="StrongPassword!1")

    now = datetime.now(tz=timezone.utc)
    p1 = upsert_problem(platform="codeforces", external_id="100A", title="P1", raw_tags=["arrays", "dp"])
    p2 = upsert_problem(platform="leetcode", external_id="two-sum", title="Two Sum", raw_tags=["arrays", "hashing"])

    # Problem 1: Attempt 1 WA (0 ms), Attempt 2 AC (20 ms, memory None)
    ingest_submission(
        user=user_a,
        problem=p1,
        platform="codeforces",
        import_source="codeforces_api",
        language="cpp",
        verdict="WA",
        runtime_ms=0,
        memory_kb=None,
        submitted_at=now - timedelta(days=5),
        source_code="int main(){return 0;}",
    )
    ingest_submission(
        user=user_a,
        problem=p1,
        platform="codeforces",
        import_source="codeforces_api",
        language="cpp",
        verdict="AC",
        runtime_ms=20,
        memory_kb=None,
        submitted_at=now - timedelta(days=4),
    )
    # Problem 2: Attempt 1 AC (runtime None, memory 512 KB), older than 30 days
    ingest_submission(
        user=user_a,
        problem=p2,
        platform="leetcode",
        import_source="manual_entry",
        language="cpp",
        verdict="AC",
        runtime_ms=None,
        memory_kb=512,
        submitted_at=now - timedelta(days=45),
    )

    PlatformAccount.objects.create(
        user=user_a,
        platform="codeforces",
        handle="ana_a",
        rating_history=[{"contest_id": 1900, "contest_name": "CF Round", "rank": 100, "old_rating": 1200, "new_rating": 1280, "updated_at": 1700000000}],
    )

    client_a = APIClient()
    client_a.force_authenticate(user=user_a)

    res = client_a.get("/api/submissions/analytics/")
    assert res.status_code == 200
    body = res.json()
    s = body["summary"]

    assert s["total_submissions"] == 3
    assert s["accepted_submissions"] == 2
    assert s["submission_acceptance_rate"] == 66.7
    assert s["distinct_problems_attempted"] == 2
    assert s["distinct_problems_solved"] == 2
    assert s["distinct_solve_rate"] == 100.0
    assert s["first_attempt_total"] == 2
    assert s["first_attempt_ac_count"] == 1
    assert s["first_attempt_ac_rate"] == 50.0
    assert s["source_attached_count"] == 1
    # avg_runtime_ms averages ONLY (0 + 20) / 2 = 10.0, ignoring None!
    assert s["avg_runtime_ms"] == 10.0
    assert s["runtime_sample_count"] == 2
    assert s["avg_memory_kb"] == 512.0
    assert s["memory_sample_count"] == 1
    assert len(body["rating_history"]) == 1

    # Filter last 30 days excludes the 45-day-old LeetCode submission
    res_30 = client_a.get("/api/submissions/analytics/?days=30")
    assert res_30.json()["summary"]["total_submissions"] == 2

    # User B sees 0 submissions
    client_b = APIClient()
    client_b.force_authenticate(user=user_b)
    res_b = client_b.get("/api/submissions/analytics/")
    assert res_b.json()["summary"]["total_submissions"] == 0
