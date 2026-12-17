"""Tests for Codeforces adapter, apiSig signing, URL parser, and sync services."""

import base64
from unittest.mock import MagicMock

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from platforms.adapters.codeforces import CodeforcesAdapter, build_api_sig
from platforms.models import PlatformAccount
from platforms.services import sync_codeforces_account, sync_codeforces_problemset
from platforms.url_parser import parse_problem_url
from submissions.models import Submission

User = get_user_model()


def test_build_api_sig_matches_codeforces_spec():
    signed = build_api_sig(
        "user.status",
        {"handle": "tourist", "includeSources": "true"},
        api_key="mykey",
        api_secret="mysecret",
        rand_prefix="123456",
        timestamp=1700000000,
    )
    assert signed["apiKey"] == "mykey"
    assert signed["time"] == "1700000000"
    assert signed["apiSig"].startswith("123456")
    assert len(signed["apiSig"]) == 6 + 128  # 6-char rand + SHA-512 hex digest


def test_rate_limiter_enforces_minimum_interval():
    clock = [100.0]
    sleeps = []

    def fake_monotonic():
        return clock[0]

    def fake_sleep(dt):
        sleeps.append(round(dt, 2))
        clock[0] += dt

    mock_session = MagicMock()
    resp = MagicMock(status_code=200)
    resp.json.return_value = {"status": "OK", "result": [{"handle": "test", "rating": 1500}]}
    mock_session.get.return_value = resp

    adapter = CodeforcesAdapter(
        session=mock_session,
        min_interval_seconds=2.1,
        sleep_fn=fake_sleep,
        monotonic_fn=fake_monotonic,
    )
    adapter.fetch_profile("test")
    clock[0] += 0.5  # only 0.5s elapsed
    adapter.fetch_profile("test")

    assert sleeps == [1.6]


def test_fetch_submissions_preserves_null_vs_zero_and_decodes_sources():
    encoded_cpp = base64.b64encode(b"#include <iostream>\nint main(){return 0;}\n").decode("ascii")
    mock_session = MagicMock()
    resp = MagicMock(status_code=200)
    resp.json.return_value = {
        "status": "OK",
        "result": [
            {
                "id": 9001,
                "contestId": 1900,
                "creationTimeSeconds": 1700000100,
                "problem": {"contestId": 1900, "index": "A", "name": "Cover in Water", "rating": 800, "tags": ["greedy"]},
                "author": {"participantType": "CONTESTANT"},
                "programmingLanguage": "GNU C++20 (64)",
                "verdict": "OK",
                "passedTestCount": 0,  # explicit 0
                "timeConsumedMillis": 0,  # explicit 0 ms
                # memoryConsumedBytes intentionally omitted -> None
                "sourceBase64": encoded_cpp,
            }
        ],
    }
    mock_session.get.return_value = resp

    adapter = CodeforcesAdapter(session=mock_session, min_interval_seconds=0.0)
    subs = adapter.fetch_submissions(
        "coder",
        include_sources=True,
        api_key="k",
        api_secret="s",
    )

    assert len(subs) == 1
    assert subs[0].runtime_ms == 0
    assert subs[0].passed_test_count == 0
    assert subs[0].memory_kb is None
    assert subs[0].verdict == "AC"
    assert subs[0].language == "cpp"
    assert subs[0].is_contest_submission is True
    assert "int main()" in (subs[0].source_code or "")


def test_parse_problem_url_supports_major_platforms():
    cf = parse_problem_url("https://codeforces.com/contest/1920/problem/B")
    assert (cf.platform, cf.external_id) == ("codeforces", "1920B")

    lc = parse_problem_url("https://leetcode.com/problems/two-sum/description/")
    assert (lc.platform, lc.external_id, lc.title_hint) == ("leetcode", "two-sum", "Two Sum")

    ac = parse_problem_url("https://atcoder.jp/contests/abc300/tasks/abc300_a")
    assert (ac.platform, ac.external_id) == ("atcoder", "abc300_a")


@pytest.mark.django_db
def test_codeforces_sync_deduplicates_and_encrypts_optional_keys():
    user = User.objects.create_user(
        username="cf_coder", email="cf@example.com", password="StrongPassword!1"
    )
    client = APIClient()
    client.force_authenticate(user=user)

    # Reject API credentials without explicit consent
    no_consent = client.post(
        "/api/platforms/accounts/",
        {
            "platform": "codeforces",
            "handle": "cf_coder",
            "api_key": "key123",
            "api_secret": "sec123",
            "include_sources_consent": False,
        },
        format="json",
    )
    assert no_consent.status_code == 400

    created = client.post(
        "/api/platforms/accounts/",
        {
            "platform": "codeforces",
            "handle": "cf_coder",
            "api_key": "key123",
            "api_secret": "sec123",
            "include_sources_consent": True,
        },
        format="json",
    )
    assert created.status_code == 201
    payload = created.json()
    assert payload["has_api_credentials"] is True
    assert "api_key" not in payload
    assert "encrypted_api_key" not in payload

    account = PlatformAccount.objects.get(id=payload["id"])
    assert account.encrypted_api_key != "key123"

    mock_session = MagicMock()
    info_resp = MagicMock(status_code=200)
    info_resp.json.return_value = {
        "status": "OK",
        "result": [{"handle": "cf_coder", "rating": 1420, "maxRating": 1450, "rank": "specialist"}],
    }
    rating_resp = MagicMock(status_code=200)
    rating_resp.json.return_value = {
        "status": "OK",
        "result": [{"contestId": 1900, "contestName": "Round 911", "rank": 500, "oldRating": 1350, "newRating": 1420, "ratingUpdateTimeSeconds": 1700000500}],
    }
    status_resp = MagicMock(status_code=200)
    status_resp.json.return_value = {
        "status": "OK",
        "result": [
            {
                "id": 1001,
                "contestId": 1900,
                "creationTimeSeconds": 1700000100,
                "problem": {"contestId": 1900, "index": "A", "name": "Test Prob", "rating": 1200, "tags": ["dp"]},
                "author": {"participantType": "PRACTICE"},
                "programmingLanguage": "GNU C++17",
                "verdict": "WRONG_ANSWER",
                "passedTestCount": 3,
                "timeConsumedMillis": 15,
                "memoryConsumedBytes": 1048576,
            },
            {
                "id": 1002,
                "contestId": 1900,
                "creationTimeSeconds": 1700000200,
                "problem": {"contestId": 1900, "index": "A", "name": "Test Prob", "rating": 1200, "tags": ["dp"]},
                "author": {"participantType": "PRACTICE"},
                "programmingLanguage": "GNU C++17",
                "verdict": "OK",
                "passedTestCount": 10,
                "timeConsumedMillis": 30,
                "memoryConsumedBytes": 1048576,
            },
        ],
    }
    mock_session.get.side_effect = [info_resp, rating_resp, status_resp, info_resp, rating_resp, status_resp]

    adapter = CodeforcesAdapter(session=mock_session, min_interval_seconds=0.0)
    first_sync = sync_codeforces_account(account, count=10, include_sources=False, adapter=adapter)
    assert first_sync["created_count"] == 2
    assert first_sync["rating_entries"] == 1

    # Attempt sequence is chronological (1001 -> #1, 1002 -> #2)
    s1 = Submission.objects.get(external_submission_id="1001")
    s2 = Submission.objects.get(external_submission_id="1002")
    assert (s1.attempt_sequence, s2.attempt_sequence) == (1, 2)

    # Second sync deduplicates cleanly
    second_sync = sync_codeforces_account(account, count=10, include_sources=False, adapter=adapter)
    assert second_sync["created_count"] == 0
    assert second_sync["skipped_duplicates"] == 2


@pytest.mark.django_db
def test_problemset_sync_upserts_problems():
    mock_session = MagicMock()
    resp = MagicMock(status_code=200)
    resp.json.return_value = {
        "status": "OK",
        "result": {
            "problems": [
                {"contestId": 1800, "index": "B", "name": "Count Pairs", "rating": 1000, "tags": ["greedy", "strings"]}
            ],
            "problemStatistics": [{"contestId": 1800, "index": "B", "solvedCount": 12000}],
        },
    }
    mock_session.get.return_value = resp
    adapter = CodeforcesAdapter(session=mock_session, min_interval_seconds=0.0)
    summary = sync_codeforces_problemset(adapter=adapter, limit=10)
    assert summary["catalog_synced_count"] == 1


@pytest.mark.django_db
def test_handle_normalizes_codeforces_profile_url():
    user = User.objects.create_user(
        username="url_coder", email="url@example.com", password="StrongPassword!1"
    )
    client = APIClient()
    client.force_authenticate(user=user)

    res = client.post(
        "/api/platforms/accounts/",
        {
            "platform": "codeforces",
            "handle": "https://codeforces.com/profile/rashijohari89/",
        },
        format="json",
    )
    assert res.status_code == 201
    assert res.json()["handle"] == "rashijohari89"

    lc = client.post(
        "/api/platforms/accounts/",
        {
            "platform": "leetcode",
            "handle": "https://leetcode.com/u/rashij_lc/",
        },
        format="json",
    )
    assert lc.status_code == 201
    assert lc.json()["handle"] == "rashij_lc"
    assert lc.json()["sync_status"] == "manual_only"

    gfg = client.post(
        "/api/platforms/accounts/",
        {
            "platform": "geeksforgeeks",
            "handle": "https://www.geeksforgeeks.org/user/rashij_gfg/",
        },
        format="json",
    )
    assert gfg.status_code == 201
    assert gfg.json()["handle"] == "rashij_gfg"
    assert gfg.json()["sync_status"] == "manual_only"

    bad_lc = client.post(
        "/api/platforms/accounts/",
        {
            "platform": "leetcode",
            "handle": "https://leetcode.com/problems/two-sum/",
        },
        format="json",
    )
    assert bad_lc.status_code == 400

    bad = client.post(
        "/api/platforms/accounts/",
        {
            "platform": "codeforces",
            "handle": "https://example.com/someone",
        },
        format="json",
    )
    assert bad.status_code == 400
