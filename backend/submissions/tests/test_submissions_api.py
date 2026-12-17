"""Tests for manual/file/CSV/JSON submission ingestion, deduplication, and isolation."""

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from submissions.models import MAX_SOURCE_CODE_BYTES, Submission

User = get_user_model()


@pytest.mark.django_db
def test_manual_submission_preserves_null_vs_zero_and_deduplicates():
    user = User.objects.create_user(username="s1", email="s1@example.com", password="StrongPassword!1")
    client = APIClient()
    client.force_authenticate(user=user)

    payload = {
        "platform": "leetcode",
        "problem_url": "https://leetcode.com/problems/two-sum/",
        "difficulty": "medium",
        "tags": ["arrays", "hashing"],
        "language": "cpp",
        "verdict": "WA",
        "passed_test_count": 0,  # explicit 0
        # runtime_ms & memory_kb omitted -> must stay None
        "submitted_at": "2026-12-17T10:00:00Z",
        "source_code": "#include <vector>\nint main(){ return 0; }\n",
    }

    res1 = client.post("/api/submissions/manual/", payload, format="json")
    assert res1.status_code == 201
    sub1 = res1.json()["submission"]
    assert sub1["passed_test_count"] == 0
    assert sub1["runtime_ms"] is None
    assert sub1["memory_kb"] is None
    assert sub1["analysis_status"] == "pending"
    assert sub1["attempt_sequence"] == 1

    # Duplicate exact submission returns duplicate=True and does not create a second row
    res2 = client.post("/api/submissions/manual/", payload, format="json")
    assert res2.status_code == 200
    assert res2.json()["duplicate"] is True
    assert Submission.objects.filter(user=user).count() == 1


@pytest.mark.django_db
def test_file_upload_and_attach_code_and_oversize_guard():
    user = User.objects.create_user(username="s2", email="s2@example.com", password="StrongPassword!1")
    client = APIClient()
    client.force_authenticate(user=user)

    cpp_file = SimpleUploadedFile("sol.cpp", b"int main(){int x=0; return x;}", content_type="text/plain")
    up_res = client.post(
        "/api/submissions/manual/",
        {
            "platform": "codeforces",
            "external_id": "1900A",
            "title": "Cover in Water",
            "language": "cpp",
            "verdict": "AC",
            "source_file": cpp_file,
        },
        format="multipart",
    )
    assert up_res.status_code == 201
    assert up_res.json()["submission"]["import_source"] == "file_upload"

    # Metadata-only submission then attach code
    meta_res = client.post(
        "/api/submissions/manual/",
        {
            "platform": "codeforces",
            "external_id": "1900A",
            "title": "Cover in Water",
            "language": "cpp",
            "verdict": "TLE",
            "submitted_at": "2026-12-16T10:00:00Z",  # earlier than first -> attempt_sequence=1
        },
        format="json",
    )
    assert meta_res.status_code == 201
    meta_id = meta_res.json()["submission"]["id"]
    assert meta_res.json()["submission"]["attempt_sequence"] == 1
    assert meta_res.json()["submission"]["analysis_status"] == "metadata_only"

    attach = client.patch(
        f"/api/submissions/{meta_id}/attach-code/",
        {"source_code": "for(int i=0;i<n;i++){}"},
        format="json",
    )
    assert attach.status_code == 200
    assert attach.json()["analysis_status"] == "pending"

    # Reject > 100 KB source code
    huge = "a" * (MAX_SOURCE_CODE_BYTES + 10)
    too_big = client.post(
        "/api/submissions/manual/",
        {
            "platform": "other",
            "title": "Huge Code",
            "language": "cpp",
            "verdict": "CE",
            "source_code": huge,
        },
        format="json",
    )
    assert too_big.status_code == 400


@pytest.mark.django_db
def test_csv_and_json_import_and_tenant_isolation():
    user_a = User.objects.create_user(username="ua", email="ua@example.com", password="StrongPassword!1")
    user_b = User.objects.create_user(username="ub", email="ub@example.com", password="StrongPassword!1")

    client_a = APIClient()
    client_a.force_authenticate(user=user_a)

    csv_payload = (
        "platform,problem_id,problem_title,difficulty,tags,language,verdict,runtime_ms,memory_kb,passed_test_count,submitted_at\n"
        "codechef,FLOW001,Add Two Numbers,800,\"math,implementation\",cpp,AC,10,,5,2026-12-17T08:00:00Z\n"
        "codechef,FLOW001,Add Two Numbers,800,\"math,implementation\",cpp,AC,10,,5,2026-12-17T08:00:00Z\n"
    )
    csv_res = client_a.post("/api/submissions/import-csv/", {"csv_text": csv_payload}, format="json")
    assert csv_res.status_code == 200
    assert csv_res.json()["created_count"] == 1
    assert csv_res.json()["skipped_duplicates"] == 1

    json_res = client_a.post(
        "/api/submissions/import-json/",
        {
            "submissions": [
                {
                    "platform": "hackerrank",
                    "problem_url": "https://www.hackerrank.com/challenges/solve-me-first/problem",
                    "language": "cpp",
                    "verdict": "AC",
                }
            ]
        },
        format="json",
    )
    assert json_res.status_code == 200
    assert json_res.json()["created_count"] == 1

    sub_a_id = csv_res.json()["created_submission_ids"][0]
    client_b = APIClient()
    client_b.force_authenticate(user=user_b)

    assert client_b.get("/api/submissions/").json()["count"] == 0
    assert client_b.get(f"/api/submissions/{sub_a_id}/").status_code == 404 or 403
    # Specifically our view uses get_object_or_404 + IsOwner -> 403
    assert client_b.get(f"/api/submissions/{sub_a_id}/").status_code == 403
    assert (
        client_b.patch(
            f"/api/submissions/{sub_a_id}/attach-code/",
            {"source_code": "int main(){}"},
            format="json",
        ).status_code
        == 403
    )
