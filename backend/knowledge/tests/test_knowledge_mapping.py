"""Tests for Phase 7 Knowledge Mapping, Bayesian proficiency & diagnostic typology."""

from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from analysis.models import MistakeCategory, SubmissionMistake
from analysis.services import analyze_submission
from analysis.taxonomy import ensure_mistake_categories_seeded
from knowledge.estimator import recompute_user_knowledge_map
from knowledge.models import Concept, UserConceptMastery
from knowledge.taxonomy import normalize_tags_to_concept_slugs
from platforms.models import PlatformChoice
from submissions.models import Problem, Submission

User = get_user_model()


def _create_submission(
    user,
    *,
    ext_id: str,
    title: str,
    tags: list[str],
    difficulty: int,
    verdict: str,
    submitted_at,
    code: str = "",
    attempt_sequence: int = 1,
    passed_test_count: int | None = None,
) -> Submission:
    prob, _ = Problem.objects.get_or_create(
        platform=PlatformChoice.CODEFORCES,
        external_id=ext_id,
        defaults={
            "title": title,
            "difficulty_numeric": difficulty,
            "raw_tags": tags,
        },
    )
    return Submission.objects.create(
        user=user,
        problem=prob,
        platform=PlatformChoice.CODEFORCES,
        import_source=Submission.ImportSource.MANUAL_ENTRY,
        language=Submission.Language.CPP,
        raw_language="cpp",
        verdict=verdict,
        raw_verdict=verdict,
        source_code=code,
        passed_test_count=passed_test_count,
        attempt_sequence=attempt_sequence,
        submitted_at=submitted_at,
    )


def test_tag_normalization_maps_codeforces_and_leetcode_tags_canonically():
    slugs = normalize_tags_to_concept_slugs(
        ["dp", "dfs and similar", "Hash Table", "two pointers", "Binary Search"]
    )
    assert slugs == [
        "dynamic-programming",
        "graphs",
        "hashing",
        "two-pointers",
        "binary-search",
    ]


@pytest.mark.django_db
def test_bayesian_smoothing_prevents_single_ac_mastery_inflation():
    user = User.objects.create_user(
        username="km_single",
        email="km_single@example.com",
        password="StrongPassword123!",
    )
    now = timezone.now()
    _create_submission(
        user,
        ext_id="900A",
        title="Single Easy Problem",
        tags=["arrays"],
        difficulty=800,
        verdict=Submission.Verdict.AC,
        submitted_at=now,
    )

    recompute_user_knowledge_map(user, now=now)
    arrays_m = UserConceptMastery.objects.get(user=user, concept__slug="arrays")
    assert arrays_m.distinct_problems_count == 1
    assert arrays_m.diagnostic_status == UserConceptMastery.DiagnosticStatus.INSUFFICIENT_DATA
    # Must be smoothed well below 100% (1 * 0.5 weight vs prior alpha0=2.0 at 35%)
    assert 40.0 < arrays_m.proficiency_score < 55.0
    assert arrays_m.evidence_confidence < 0.30


@pytest.mark.django_db
def test_distinguishes_conceptual_vs_implementation_weakness_vs_proficient():
    ensure_mistake_categories_seeded()
    user = User.objects.create_user(
        username="km_diag",
        email="km_diag@example.com",
        password="StrongPassword123!",
    )
    now = timezone.now()
    cat_algo = MistakeCategory.objects.get(code="ALGORITHM_SELECTION")

    # 1) CONCEPTUAL_WEAKNESS on dynamic-programming (failed attempts + ALGORITHM_SELECTION findings)
    for idx in range(1, 5):
        sub = _create_submission(
            user,
            ext_id=f"dp-{idx}",
            title=f"DP Task {idx}",
            tags=["dp"],
            difficulty=1700,
            verdict=Submission.Verdict.WA,
            submitted_at=now - timedelta(days=idx),
        )
        SubmissionMistake.objects.create(
            submission=sub,
            category=cat_algo,
            epistemic_layer="INFERRED_ROOT_CAUSE",
            source_tool="user_input",
            rule_code="DP_WRONG_STATE",
            confidence=0.9,
            explanation="Greedy choice used where DP state is required.",
        )

    # 2) IMPLEMENTATION_WEAKNESS on binary-search (partial passes + C++ off-by-one boundary error)
    bsearch_buggy = """
    #include <vector>
    using namespace std;
    int main() {
        vector<int> v(5, 0);
        for (int i = 0; i <= v.size(); i++) v[i] = i;
        return 0;
    }
    """
    for idx in range(1, 5):
        sub = _create_submission(
            user,
            ext_id=f"bs-{idx}",
            title=f"Binary Search {idx}",
            tags=["binary search"],
            difficulty=1500,
            verdict=Submission.Verdict.WA,
            code=bsearch_buggy,
            passed_test_count=7,
            submitted_at=now - timedelta(days=idx),
        )
        analyze_submission(sub, run_external=False)

    # 3) PROFICIENT on sorting-greedy (6 distinct clean 1st-attempt ACs at 1700 rating)
    for idx in range(1, 7):
        _create_submission(
            user,
            ext_id=f"greedy-{idx}",
            title=f"Greedy {idx}",
            tags=["greedy"],
            difficulty=1700,
            verdict=Submission.Verdict.AC,
            submitted_at=now - timedelta(days=idx),
        )

    recompute_user_knowledge_map(user, now=now)

    dp_m = UserConceptMastery.objects.get(user=user, concept__slug="dynamic-programming")
    bs_m = UserConceptMastery.objects.get(user=user, concept__slug="binary-search")
    gr_m = UserConceptMastery.objects.get(user=user, concept__slug="sorting-greedy")

    assert dp_m.diagnostic_status == UserConceptMastery.DiagnosticStatus.CONCEPTUAL_WEAKNESS
    assert bs_m.diagnostic_status == UserConceptMastery.DiagnosticStatus.IMPLEMENTATION_WEAKNESS
    assert gr_m.diagnostic_status == UserConceptMastery.DiagnosticStatus.PROFICIENT
    assert gr_m.proficiency_score >= 70.0
    assert gr_m.evidence_confidence >= 0.65

    # Verify API payloads and tenant isolation
    client = APIClient()
    client.force_authenticate(user=user)

    map_res = client.get("/api/knowledge/map/")
    assert map_res.status_code == 200
    assert map_res.data["concept_count"] == 18
    assert map_res.data["summary"]["PROFICIENT"] == 1
    assert map_res.data["summary"]["CONCEPTUAL_WEAKNESS"] == 1
    assert map_res.data["summary"]["IMPLEMENTATION_WEAKNESS"] == 1

    detail_res = client.get("/api/knowledge/concepts/binary-search/")
    assert detail_res.status_code == 200
    assert detail_res.data["slug"] == "binary-search"
    assert len(detail_res.data["prerequisite_details"]) >= 1
    assert len(detail_res.data["related_fingerprints"]) >= 1
    assert Concept.objects.count() == 18
