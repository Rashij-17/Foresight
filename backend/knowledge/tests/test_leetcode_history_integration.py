"""Comprehensive tests for historical LeetCode progress integration & unified Knowledge Map."""

from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from unittest.mock import MagicMock

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from knowledge.estimator import build_concept_detail_payload, build_knowledge_map_payload
from knowledge.taxonomy import normalize_tags_to_concept_slugs, normalize_tags_to_topic_labels
from platforms.leetcode_import import import_leetcode_history, sync_leetcode_account_public
from platforms.models import PlatformAccount, PlatformChoice, Problem
from submissions.models import HistoricalProblemProgress, Submission

User = get_user_model()


def _make_user(username: str):
    return User.objects.create_user(
        username=username,
        email=f"{username}@example.com",
        password="StrongPassword123!",
    )


def _auth_client(user) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def test_topic_normalization_preserves_distinct_concepts():
    raw_tags = [
        "DP",
        "Dynamic Programming",
        "DFS",
        "Depth-First Search",
        "BFS",
        "Breadth-First Search",
        "Binary Tree",
        "Binary Search Tree",
        "BST",
        "Segment Tree",
        "Trie",
        "Union Find",
        "DSU",
        "Shortest Path",
        "Maths",
        "Math",
        "Hash Table",
        "Hashing",
        "Prefix Sum",
        "Two Pointers",
    ]
    labels = normalize_tags_to_topic_labels(raw_tags)
    # Equivalents normalized
    assert labels.count("Dynamic Programming") == 1
    assert labels.count("DFS") == 1
    assert labels.count("BFS") == 1
    assert labels.count("Mathematics") == 1
    assert labels.count("Hashing") == 1
    assert labels.count("Union Find") == 1
    assert labels.count("BST") == 1
    # Distinct concepts NOT incorrectly merged
    assert "DFS" in labels and "BFS" in labels
    assert "Binary Trees" in labels and "BST" in labels
    assert "Segment Trees" in labels and "Tries" in labels
    assert "Union Find" in labels and "Shortest Path" in labels
    assert "Prefix Sum" in labels and "Two Pointers" in labels

    slugs = normalize_tags_to_concept_slugs(raw_tags)
    assert "dynamic-programming" in slugs
    assert "graphs" in slugs
    assert "trees" in slugs
    assert "math-number-theory" in slugs
    assert "hashing" in slugs
    assert "arrays" in slugs


@pytest.mark.django_db
def test_new_user_with_no_solved_problems():
    user = _make_user("lc_empty")
    client = _auth_client(user)

    res = client.get("/api/knowledge/map/")
    assert res.status_code == 200
    assert res.data["concept_count"] == 18
    assert res.data["coverage_summary"]["total_unique_solved"] == 0
    for c in res.data["concepts"]:
        assert c["evidence_mode"] == "none"
        assert c["proficiency_available"] is False
        assert c["accuracy_percent"] is None
        assert c["first_attempt_ac_rate"] is None
        assert c["last_practiced_at"] is None


@pytest.mark.django_db
def test_500_historical_leetcode_problems_no_fabricated_metrics():
    user = _make_user("lc_500")
    tag_pool = [
        ["Array", "Hash Table"],
        ["Dynamic Programming", "Array"],
        ["Binary Search", "Sorting"],
        ["Graph", "Depth-First Search", "Breadth-First Search"],
        ["Tree", "Binary Tree", "Recursion"],
        ["Two Pointers", "Sliding Window"],
    ]
    rows = [
        {
            "numeric_id": str(i + 1),
            "slug": f"lc-prob-{i + 1}",
            "title": f"LC Problem {i + 1}",
            "difficulty": ["Easy", "Medium", "Hard"][i % 3],
            "topicTags": tag_pool[i % len(tag_pool)],
            "status": "solved",
        }
        for i in range(500)
    ]

    client = _auth_client(user)
    resp = client.post(
        "/api/platforms/leetcode/import-history/",
        {"handle": "lc500_user", "completeness": "complete", "problems": rows},
        format="json",
    )
    assert resp.status_code == 200
    assert resp.data["summary"]["imported_solved_count"] == 500
    assert resp.data["summary"]["history_completeness"] == "complete"
    # Zero fabricated rows in Submission table!
    assert Submission.objects.filter(user=user).count() == 0
    assert HistoricalProblemProgress.objects.filter(user=user).count() == 500

    # Verify missing dates & attempts remain NULL
    sample_h = HistoricalProblemProgress.objects.filter(user=user).first()
    assert sample_h is not None
    assert sample_h.solved_at is None
    assert sample_h.attempt_count is None

    # Knowledge Map shows coverage WITHOUT fake accuracy or first-attempt AC
    km = client.get("/api/knowledge/map/?platform=leetcode")
    assert km.status_code == 200
    assert km.data["coverage_summary"]["total_unique_solved"] == 500
    assert km.data["coverage_summary"]["historical_only_problems_count"] == 500

    arrays_node = next(c for c in km.data["concepts"] if c["slug"] == "arrays")
    assert arrays_node["evidence_mode"] == "historical_only"
    assert arrays_node["proficiency_available"] is False
    assert arrays_node["accuracy_percent"] is None
    assert arrays_node["first_attempt_ac_rate"] is None
    assert arrays_node["last_practiced_at"] is None
    assert arrays_node["unique_solved_count"] > 100
    assert sum(arrays_node["difficulty_distribution"].values()) == arrays_node["unique_attempted_count"]


@pytest.mark.django_db
def test_repeated_imports_and_reconciliation_with_extension_capture():
    user = _make_user("lc_reconcile")
    client = _auth_client(user)
    rows = [
        {
            "numeric_id": "1",
            "slug": "two-sum",
            "title": "Two Sum",
            "difficulty": "Easy",
            "topicTags": ["Array", "Hash Table"],
            "status": "solved",
        },
        {
            "numeric_id": "15",
            "slug": "3sum",
            "title": "3Sum",
            "difficulty": "Medium",
            "topicTags": ["Array", "Two Pointers"],
            "status": "solved",
        },
    ]

    # Import twice -> completely idempotent
    r1 = client.post(
        "/api/platforms/leetcode/import-history/",
        {"handle": "recon_user", "problems": rows},
        format="json",
    )
    r2 = client.post(
        "/api/platforms/leetcode/import-history/",
        {"handle": "recon_user", "problems": rows},
        format="json",
    )
    assert r1.status_code == 200 and r2.status_code == 200
    assert HistoricalProblemProgress.objects.filter(user=user).count() == 2
    assert r2.data["summary"]["created_problems_count"] == 0
    assert r2.data["summary"]["skipped_duplicates"] == 2

    # User later re-solves "Two Sum" via extension (WA then AC)
    t1 = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)
    t2 = datetime(2026, 12, 20, 10, 5, tzinfo=timezone.utc)
    s1 = client.post(
        "/api/submissions/sync-capture/",
        {
            "client_submission_uuid": "ext-uuid-1",
            "import_source": "browser_extension",
            "platform": "leetcode",
            "external_id": "two-sum",
            "title": "Two Sum",
            "difficulty": "easy",
            "tags": ["array", "hash table"],
            "language": "cpp",
            "verdict": "WA",
            "submitted_at": t1.isoformat(),
            "auto_analyze": False,
        },
        format="json",
    )
    s2 = client.post(
        "/api/submissions/sync-capture/",
        {
            "client_submission_uuid": "ext-uuid-2",
            "import_source": "browser_extension",
            "platform": "leetcode",
            "external_id": "two-sum",
            "title": "Two Sum",
            "difficulty": "easy",
            "tags": ["array", "hash table"],
            "language": "cpp",
            "verdict": "AC",
            "submitted_at": t2.isoformat(),
            "auto_analyze": False,
        },
        format="json",
    )
    # Duplicate replay of ext-uuid-2 must NOT duplicate
    s2_dup = client.post(
        "/api/submissions/sync-capture/",
        {
            "client_submission_uuid": "ext-uuid-2",
            "import_source": "browser_extension",
            "platform": "leetcode",
            "external_id": "two-sum",
            "title": "Two Sum",
            "difficulty": "easy",
            "tags": ["array", "hash table"],
            "language": "cpp",
            "verdict": "AC",
            "submitted_at": t2.isoformat(),
            "auto_analyze": False,
        },
        format="json",
    )
    assert s1.status_code == 201 and s2.status_code == 201 and s2_dup.status_code == 200
    assert s2_dup.data["duplicate"] is True
    assert Submission.objects.filter(user=user).count() == 2

    # Arrays node: unique solved is STILL 2 (NOT 3!), evidence_mode is "mixed",
    # and accuracy is strictly from the 2 detailed attempts (1 AC / 2 = 50.0%)!
    detail = client.get("/api/knowledge/concepts/arrays/?platform=all")
    assert detail.status_code == 200
    assert detail.data["unique_solved_count"] == 2
    assert detail.data["evidence_mode"] == "mixed"
    assert detail.data["accuracy_percent"] == 50.0
    assert detail.data["first_attempt_ac_rate"] == 0.0  # Two Sum failed on attempt 1
    assert detail.data["historical_only_solved_count"] == 1  # only 3Sum

    q_by_slug = {q["external_id"]: q for q in detail.data["questions"]}
    assert q_by_slug["two-sum"]["source_mode"] == "reconciled"
    assert q_by_slug["two-sum"]["attempts_count"] == 2
    assert q_by_slug["3sum"]["source_mode"] == "historical"
    assert q_by_slug["3sum"]["attempts_count"] is None
    assert q_by_slug["3sum"]["last_practiced_at"] is None


@pytest.mark.django_db
def test_dual_platform_filtering_and_no_cross_platform_title_merge():
    user = _make_user("dual_plat")
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)

    # Identical problem title on BOTH platforms must remain separate!
    import_leetcode_history(
        user=user,
        raw_rows=[
            {
                "slug": "same-title-problem",
                "title": "Watermelon",
                "difficulty": "Easy",
                "tags": ["Math"],
                "status": "solved",
            }
        ],
        import_source=HistoricalProblemProgress.Source.JSON_IMPORT,
        completeness="partial",
    )
    cf_prob = Problem.objects.create(
        platform=PlatformChoice.CODEFORCES,
        external_id="4A",
        title="Watermelon",
        canonical_url="https://codeforces.com/problemset/problem/4/A",
        difficulty_numeric=800,
        raw_tags=["math"],
    )
    Submission.objects.create(
        user=user,
        problem=cf_prob,
        platform=PlatformChoice.CODEFORCES,
        import_source=Submission.ImportSource.CODEFORCES_API,
        language="cpp",
        verdict="AC",
        external_submission_id="cf-sub-1",
        submitted_at=now,
    )

    client = _auth_client(user)
    all_detail = client.get("/api/knowledge/concepts/math-number-theory/?platform=all")
    lc_detail = client.get("/api/knowledge/concepts/math-number-theory/?platform=leetcode")
    cf_detail = client.get("/api/knowledge/concepts/math-number-theory/?platform=codeforces")

    assert all_detail.data["unique_solved_count"] == 2
    assert lc_detail.data["unique_solved_count"] == 1
    assert lc_detail.data["questions"][0]["platform"] == "leetcode"
    assert lc_detail.data["accuracy_percent"] is None
    assert cf_detail.data["unique_solved_count"] == 1
    assert cf_detail.data["questions"][0]["platform"] == "codeforces"
    assert cf_detail.data["accuracy_percent"] == 100.0


@pytest.mark.django_db
def test_partial_errors_missing_tags_invalid_files_and_cookie_rejection():
    user = _make_user("lc_validate")
    client = _auth_client(user)

    # Reject any credential/cookie fields immediately
    bad_cred = client.post(
        "/api/platforms/leetcode/import-history/",
        {"leetcode_session": "secret", "problems": [{"slug": "two-sum", "title": "Two Sum"}]},
        format="json",
    )
    assert bad_cred.status_code == 400

    # Reject malformed JSON file
    malformed_file = SimpleUploadedFile("bad.json", b"{not valid json", content_type="application/json")
    bad_file = client.post(
        "/api/platforms/leetcode/import-history/",
        {"file": malformed_file},
        format="multipart",
    )
    assert bad_file.status_code == 400

    # Partial import: 1 valid untagged, 1 valid tagged, 1 invalid row
    partial_resp = client.post(
        "/api/platforms/leetcode/import-history/",
        {
            "handle": "part_user",
            "completeness": "complete",
            "problems": [
                {"slug": "untagged-one", "title": "Untagged One", "difficulty": "Easy", "tags": []},
                {"slug": "tagged-one", "title": "Tagged One", "difficulty": "Medium", "tags": ["DP", "Array"]},
                {"title": ""},  # invalid: missing slug/id
            ],
        },
        format="json",
    )
    assert partial_resp.status_code == 200
    assert partial_resp.data["summary"]["imported_problems_count"] == 2
    assert partial_resp.data["summary"]["untagged_problems_count"] == 1
    assert partial_resp.data["summary"]["error_count"] == 1
    # Because of error, completeness is downgraded honestly to "partial"!
    assert partial_resp.data["summary"]["history_completeness"] == "partial"

    # CSV upload with stat_status_pairs-free columns works too
    csv_bytes = (
        "slug,title,difficulty,tags,status\n"
        "valid-csv-prob,Valid CSV Problem,Hard,\"Graphs,Shortest Path\",solved\n"
    ).encode("utf-8")
    csv_file = SimpleUploadedFile("lc.csv", csv_bytes, content_type="text/csv")
    csv_resp = client.post(
        "/api/platforms/leetcode/import-history/",
        {"file": csv_file},
        format="multipart",
    )
    assert csv_resp.status_code == 200
    assert csv_resp.data["summary"]["imported_problems_count"] == 1

    # Unauthenticated request rejected (401)
    anon = APIClient()
    assert anon.get("/api/knowledge/map/").status_code == 401
    assert anon.post("/api/platforms/leetcode/import-history/", {"problems": []}, format="json").status_code == 401


@pytest.mark.django_db
def test_cross_user_isolation_and_public_recent_sync_is_partial():
    user_a = _make_user("iso_a")
    user_b = _make_user("iso_b")

    import_leetcode_history(
        user=user_a,
        raw_rows=[
            {"slug": "private-a", "title": "User A Secret", "difficulty": "Hard", "tags": ["DP"]}
        ],
        import_source=HistoricalProblemProgress.Source.JSON_IMPORT,
        handle="user_a_lc",
    )

    client_b = _auth_client(user_b)
    b_map = client_b.get("/api/knowledge/map/?platform=leetcode")
    assert b_map.status_code == 200
    assert b_map.data["coverage_summary"]["total_unique_solved"] == 0
    b_status = client_b.get("/api/platforms/leetcode/history-status/")
    assert b_status.data["imported_problems_count"] == 0

    # User B cannot access User A's platform account public sync endpoint
    acc_a = PlatformAccount.objects.get(user=user_a, platform=PlatformChoice.LEETCODE)
    assert client_b.post(f"/api/platforms/accounts/{acc_a.id}/sync-leetcode-recent/").status_code == 403

    # Mocked public recent-AC sync always labels itself PARTIAL
    mock_session = MagicMock()
    mock_resp = MagicMock(status_code=200)
    mock_resp.json.return_value = {
        "data": {
            "matchedUser": {
                "username": "user_a_lc",
                "submitStats": {
                    "acSubmissionNum": [
                        {"difficulty": "All", "count": 350},
                        {"difficulty": "Easy", "count": 150},
                        {"difficulty": "Medium", "count": 160},
                        {"difficulty": "Hard", "count": 40},
                    ]
                },
            },
            "recentAcSubmissionList": [
                {
                    "id": "999001",
                    "title": "Two Sum",
                    "titleSlug": "two-sum",
                    "timestamp": "1766000000",
                    "lang": "cpp",
                }
            ],
        }
    }
    mock_session.post.return_value = mock_resp

    summary = sync_leetcode_account_public(acc_a, session=mock_session)
    assert summary["history_completeness"] == "partial"
    assert summary["profile_totals"]["all"] == 350
    acc_a.refresh_from_db()
    assert acc_a.sync_status == PlatformAccount.SyncStatus.PARTIAL
    assert acc_a.profile_metadata["leetcode_total_solved"] == 350


@pytest.mark.django_db
def test_large_1200_problem_import_and_map_performance():
    user = _make_user("lc_1200")
    rows = [
        {
            "stat": {
                "frontend_question_id": i + 1,
                "question__title": f"Scale Problem {i + 1}",
                "question__title_slug": f"scale-problem-{i + 1}",
            },
            "difficulty": {"level": (i % 3) + 1},
            "status": "ac",
            "topicTags": ["Array", "Dynamic Programming"] if i % 2 == 0 else ["Graph", "BFS"],
        }
        for i in range(1200)
    ]

    t0 = time.monotonic()
    summary = import_leetcode_history(
        user=user,
        raw_rows=rows,
        import_source=HistoricalProblemProgress.Source.EXTENSION_HISTORY,
        completeness="complete",
    )
    elapsed_import = time.monotonic() - t0
    assert summary["imported_solved_count"] == 1200
    assert elapsed_import < 15.0  # Generous bound for SQLite CI environments

    t1 = time.monotonic()
    payload = build_knowledge_map_payload(user, platform="all")
    detail = build_concept_detail_payload(user, "graphs", platform="leetcode")
    elapsed_query = time.monotonic() - t1

    assert payload["coverage_summary"]["total_unique_solved"] == 1200
    assert detail["unique_solved_count"] == 600
    assert elapsed_query < 5.0
