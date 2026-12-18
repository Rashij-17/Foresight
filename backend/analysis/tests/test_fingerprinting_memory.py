"""Automated tests for Phase 6 deterministic mistake fingerprinting & persistent personal memory."""

from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from analysis.fingerprinting import (
    build_feature_vector,
    cosine_similarity,
    normalize_cpp_ast_window,
)
from analysis.models import MistakeFingerprint
from analysis.services import analyze_submission
from platforms.models import PlatformChoice
from submissions.models import Problem, Submission

User = get_user_model()


def _make_cpp_sub(
    user,
    *,
    platform: str,
    ext_id: str,
    title: str,
    tags: list[str],
    verdict: str,
    code: str,
    submitted_at,
    attempt_sequence: int = 1,
) -> Submission:
    problem, _ = Problem.objects.get_or_create(
        platform=platform,
        external_id=ext_id,
        defaults={
            "title": title,
            "canonical_url": f"https://example.com/{platform}/{ext_id}",
            "raw_tags": tags,
        },
    )
    return Submission.objects.create(
        user=user,
        problem=problem,
        platform=platform,
        import_source=Submission.ImportSource.MANUAL_ENTRY,
        language=Submission.Language.CPP,
        raw_language="cpp",
        verdict=verdict,
        raw_verdict=verdict,
        source_code=code,
        attempt_sequence=attempt_sequence,
        submitted_at=submitted_at,
    )


def test_canonical_ast_normalization_strips_identifiers_and_computes_cosine():
    code_a = """
    int main() {
        int arr[5] = {1,2,3,4,5};
        for (int i = 0; i <= 5; i++) arr[i] = i;
        return 0;
    }
    """
    code_b = """
    int main() {
        int nums[10] = {0};
        for (int idx = 0; idx <= 10; idx++) nums[idx] = idx;
        return 0;
    }
    """
    tokens_a, sig_a = normalize_cpp_ast_window(code_a, start_line=4, end_line=4, context_lines=0)
    tokens_b, sig_b = normalize_cpp_ast_window(code_b, start_line=4, end_line=4, context_lines=0)

    assert tokens_a
    assert sig_a == sig_b

    vec_a = build_feature_vector(
        category_code="BOUNDARY_CONDITIONS",
        pattern="INCLUSIVE_UPPER_BOUND_INDEXING",
        ast_tokens=tokens_a,
        verdict="WA",
        concepts=["arrays"],
    )
    vec_b = build_feature_vector(
        category_code="BOUNDARY_CONDITIONS",
        pattern="INCLUSIVE_UPPER_BOUND_INDEXING",
        ast_tokens=tokens_b,
        verdict="RE",
        concepts=["binary-search"],
    )
    assert cosine_similarity(vec_a, vec_b) >= 0.82


@pytest.mark.django_db
def test_cross_platform_fingerprinting_links_equivalent_boundary_mistakes_and_recurrence():
    user = User.objects.create_user(
        username="fp_learner",
        email="fp_learner@example.com",
        password="StrongPassword123!",
    )
    now = timezone.now()

    sub_cf = _make_cpp_sub(
        user,
        platform=PlatformChoice.CODEFORCES,
        ext_id="1901A",
        title="Line Trip",
        tags=["arrays", "greedy"],
        verdict=Submission.Verdict.WA,
        code="""
        #include <vector>
        using namespace std;
        int main() {
            vector<int> a(5, 0);
            for (int i = 0; i <= a.size(); i++) a[i] = i;
            return 0;
        }
        """,
        submitted_at=now - timedelta(days=20),
    )
    analyze_submission(sub_cf, run_external=False)

    sub_lc = _make_cpp_sub(
        user,
        platform=PlatformChoice.LEETCODE,
        ext_id="sliding-window-x",
        title="Sliding Window Max",
        tags=["sliding-window", "arrays"],
        verdict=Submission.Verdict.RE,
        code="""
        #include <vector>
        using namespace std;
        int main() {
            int n = 8;
            vector<int> window(n, 0);
            int total = 0;
            for (int right = 0; right < n; right++) total += window[right + 1];
            return 0;
        }
        """,
        submitted_at=now - timedelta(days=18),
    )
    analyze_submission(sub_lc, run_external=False)

    boundary_fps = MistakeFingerprint.objects.filter(
        user=user,
        category__code="BOUNDARY_CONDITIONS",
        algorithmic_pattern="INCLUSIVE_UPPER_BOUND_INDEXING",
    )
    assert boundary_fps.count() == 1
    fp = boundary_fps.first()
    assert fp is not None
    assert fp.occurrence_count == 2
    assert fp.distinct_problem_count == 2
    assert fp.lifecycle_status == MistakeFingerprint.LifecycleStatus.RECURRING
    assert fp.history_snapshots.count() == 2


@pytest.mark.django_db
def test_anti_premature_resolution_and_longitudinal_improvement_and_isolation():
    user = User.objects.create_user(
        username="resolve_learner",
        email="resolve_learner@example.com",
        password="StrongPassword123!",
    )
    other_user = User.objects.create_user(
        username="other_fp_user",
        email="other_fp_user@example.com",
        password="StrongPassword123!",
    )
    now = timezone.now()

    t0 = now - timedelta(days=16)
    fail_code = """
    int main() {
        int a = 100000, b = 100000;
        long long x = a * b;
        return 0;
    }
    """
    sub_fail = _make_cpp_sub(
        user,
        platform=PlatformChoice.CODEFORCES,
        ext_id="ovf-1",
        title="Overflow Problem 1",
        tags=["math"],
        verdict=Submission.Verdict.WA,
        code=fail_code,
        submitted_at=t0,
        attempt_sequence=1,
    )
    analyze_submission(sub_fail, run_external=False)

    fp = MistakeFingerprint.objects.get(
        user=user,
        category__code="INTEGER_OVERFLOW",
    )
    assert fp.lifecycle_status == MistakeFingerprint.LifecycleStatus.NEWLY_DETECTED

    # Same-problem AC retry must NOT resolve or increment independent clean streak
    clean_code = """
    int main() {
        long long a = 100000, b = 100000;
        long long x = a * b;
        return 0;
    }
    """
    same_problem_ac = _make_cpp_sub(
        user,
        platform=PlatformChoice.CODEFORCES,
        ext_id="ovf-1",
        title="Overflow Problem 1",
        tags=["math"],
        verdict=Submission.Verdict.AC,
        code=clean_code,
        submitted_at=t0 + timedelta(minutes=10),
        attempt_sequence=2,
    )
    analyze_submission(same_problem_ac, run_external=False)
    fp.refresh_from_db()
    assert fp.independent_clean_streak == 0
    assert fp.lifecycle_status != MistakeFingerprint.LifecycleStatus.RESOLVED

    # 2 independent distinct problems with AC -> IMPROVING
    for i in (2, 3):
        sub_ok = _make_cpp_sub(
            user,
            platform=PlatformChoice.LEETCODE,
            ext_id=f"math-ok-{i}",
            title=f"Math Clean {i}",
            tags=["math"],
            verdict=Submission.Verdict.AC,
            code=clean_code,
            submitted_at=t0 + timedelta(days=i),
        )
        analyze_submission(sub_ok, run_external=False)

    fp.refresh_from_db()
    assert fp.independent_clean_streak == 2
    assert fp.lifecycle_status == MistakeFingerprint.LifecycleStatus.IMPROVING

    # 2 more independent distinct problems spanning >= 14 days -> RESOLVED
    for i in (4, 5):
        sub_ok = _make_cpp_sub(
            user,
            platform=PlatformChoice.CODEFORCES,
            ext_id=f"math-ok-{i}",
            title=f"Math Clean {i}",
            tags=["math"],
            verdict=Submission.Verdict.AC,
            code=clean_code,
            submitted_at=t0 + timedelta(days=10 + i),
        )
        analyze_submission(sub_ok, run_external=False)

    fp.refresh_from_db()
    assert fp.independent_clean_streak == 4
    assert fp.lifecycle_status == MistakeFingerprint.LifecycleStatus.RESOLVED

    # Verify API endpoints and tenant isolation
    client = APIClient()
    client.force_authenticate(user=user)

    list_res = client.get("/api/mistakes/fingerprints/")
    assert list_res.status_code == 200
    assert list_res.data["count"] >= 1
    assert list_res.data["summary"]["resolved"] == 1

    detail_res = client.get(f"/api/mistakes/fingerprints/{fp.id}/")
    assert detail_res.status_code == 200
    assert len(detail_res.data["occurrences"]) == 1

    other_client = APIClient()
    other_client.force_authenticate(user=other_user)
    assert other_client.get(f"/api/mistakes/fingerprints/{fp.id}/").status_code == 403
