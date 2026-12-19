"""Phase 4 intelligence, analysis accuracy, H-09 revision, knowledge & recommendation tests."""

from datetime import datetime, timedelta, timezone

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone as dj_tz

from analysis.engine.multi_lang import run_java_static_pipeline, run_python_static_pipeline
from analysis.engine.parser import UntrustedCodeValidationError
from analysis.fingerprinting import recompute_fingerprint_lifecycle
from analysis.models import MistakeCategory, MistakeFingerprint, SubmissionMistake
from analysis.services import analyze_submission, run_cpp_static_pipeline
from analysis.taxonomy import ensure_mistake_categories_seeded
from knowledge.estimator import (
    classify_diagnostic_status,
    compute_difficulty_weight,
    compute_problem_outcome_score,
)
from knowledge.models import Concept, UserConceptMastery
from platforms.models import Problem
from recommendations.engine import generate_user_recommendations
from recommendations.models import RecommendationItem
from revision.models import RevisionItem
from revision.scheduler import sync_user_revision_queue
from submissions.evolution import compute_submission_evolution
from submissions.models import Submission

User = get_user_model()


def _make_user(username: str, email: str):
    return User.objects.create_user(username=username, email=email, password="StrongPass!2026")


def test_h10_cpp_python_java_false_positive_and_fn_fixes():
    # C++: valid if/else returns must NOT trigger CPP_MISSING_RETURN
    res_ret = run_cpp_static_pipeline("int f(int x) { if (x > 0) return 1; else return -1; }", run_external=False)
    assert not any(f.rule_code == "CPP_MISSING_RETURN" for f in res_ret.findings)

    # C++: vector<int> v(n, 1e9) fill value must NOT trigger CPP_OVERSIZED_ALLOC
    res_fill = run_cpp_static_pipeline("int f(int n) { vector<int> d(n, 1e9); return d[0]; }", run_external=False)
    assert not any(f.rule_code == "CPP_OVERSIZED_ALLOC" for f in res_fill.findings)

    # C++: raw fixed C-array off-by-one MUST trigger BOUNDARY_CONDITIONS
    res_raw = run_cpp_static_pipeline(
        "int main() { int a[5]; for (int i = 0; i <= 5; ++i) a[i] = i; return 0; }",
        run_external=False,
    )
    assert any(f.category_code == "BOUNDARY_CONDITIONS" for f in res_raw.findings)

    # C++: accidental assignment in if condition & literal div-by-zero
    res_assign = run_cpp_static_pipeline("int f(int x) { if (x = 5) return 1; return 0; }", run_external=False)
    assert any(f.rule_code == "CPP_ASSIGN_IN_CONDITION" for f in res_assign.findings)
    res_div0 = run_cpp_static_pipeline("int f(int x) { return x / 0; }", run_external=False)
    assert any(f.rule_code == "CPP_DIV_BY_ZERO" for f in res_div0.findings)

    # Python: @cache recursive fn before plain fn must NOT leak state; range(1, n+1) valid
    res_py = run_python_static_pipeline(
        "from functools import cache\n@cache\ndef fib(n):\n    return n if n <= 1 else fib(n-1)+fib(n-2)\ndef sum_n(n):\n    s=0\n    for i in range(1, n+1): s+=i\n    return s",
        verdict="TLE",
    )
    assert not any(f.rule_code in {"PY_UNMEMOIZED_RECURSION", "PY_RANGE_PLUS_ONE"} for f in res_py.findings)

    # Python: nested list aliasing detected via AST
    res_alias = run_python_static_pipeline("def g(n, m):\n    a = [[0]*m]*n\n    return a")
    assert any(f.rule_code == "PY_NESTED_LIST_ALIASING" for f in res_alias.findings)

    # Python: oversized source raises UntrustedCodeValidationError (not raw ValueError)
    with pytest.raises(UntrustedCodeValidationError):
        run_python_static_pipeline("x = 1\n" * 5005)

    # Java: s.equals("a") && x == 1, char 'a', comments, and long*long must NOT false-positive
    res_java_ok = run_java_static_pipeline(
        'class Ok { boolean f(String s, int x, char c, long a, long b) {\n'
        '/* if (s == "bad") */\n'
        'long p = a * b;\n'
        'return s.equals("a") && x == 1 && c == \'a\'; } }'
    )
    assert res_java_ok.findings == []


@pytest.mark.django_db
def test_h09_mastered_revision_item_reopens_on_new_failure_and_boosts_recommendations():
    ensure_mistake_categories_seeded()
    user = _make_user("rev_h09", "rev_h09@example.com")
    prob = Problem.objects.create(
        platform="leetcode",
        external_id="h09-prob",
        title="H09 Problem",
        raw_tags=["arrays"],
        difficulty_label="easy",
    )
    old_time = dj_tz.now() - timedelta(days=5)
    Submission.objects.create(
        user=user,
        problem=prob,
        platform="leetcode",
        import_source="manual",
        language="cpp",
        verdict="WA",
        submitted_at=old_time,
    )

    items = sync_user_revision_queue(user)
    rev = next(i for i in items if i.item_key == f"problem:{prob.id}")
    rev.status = RevisionItem.Status.MASTERED
    rev.last_reviewed_at = dj_tz.now() - timedelta(days=2)
    rev.interval_days = 30
    rev.save(update_fields=["status", "last_reviewed_at", "interval_days"])

    # Sync with no new failures keeps MASTERED intact
    sync_user_revision_queue(user)
    rev.refresh_from_db()
    assert rev.status == RevisionItem.Status.MASTERED

    # New WA submission after last_reviewed_at MUST reopen MASTERED item to DUE!
    Submission.objects.create(
        user=user,
        problem=prob,
        platform="leetcode",
        import_source="manual",
        language="cpp",
        verdict="WA",
        submitted_at=dj_tz.now() - timedelta(hours=1),
    )
    sync_user_revision_queue(user)
    rev.refresh_from_db()
    assert rev.status == RevisionItem.Status.DUE
    assert rev.interval_days == 1
    assert "Re-opened after mastery" in rev.reason

    # Recommendations must reflect DUE RevisionItem priority without crashing
    generate_user_recommendations(user, limit=30)
    rev_rec = RecommendationItem.objects.filter(user=user, problem_id=prob.id).first()
    if rev_rec is None:
        # Also verify the due concept ("arrays") boosted a matching starter recommendation!
        recs_all = list(RecommendationItem.objects.filter(user=user))
        assert any(r.score_breakdown.get("revision_priority") == 1.0 for r in recs_all)
    else:
        assert rev_rec.score_breakdown.get("revision_priority") == 1.0


@pytest.mark.django_db
def test_knowledge_dedup_difficulty_alignment_and_python_evolution():
    ensure_mistake_categories_seeded()
    user = _make_user("know_evo", "know_evo@example.com")

    # Unified difficulty band check (easy=1000, hard=2000)
    _, easy_d = compute_difficulty_weight(Problem(difficulty_label="easy"))
    _, hard_d = compute_difficulty_weight(Problem(difficulty_label="hard"))
    assert easy_d == 1000
    assert hard_d == 2000

    # High proficiency with active recurring fingerprint must NOT return LIMITED_PRACTICE
    diag = classify_diagnostic_status(
        distinct_problems=5,
        proficiency_score=85.0,
        confidence=0.8,
        conceptual_errors=0,
        implementation_errors=2,
        partial_wa_count=0,
        recurring_fp_count=1,
        last_practiced_at=dj_tz.now(),
        now=dj_tz.now(),
    )
    assert diag == UserConceptMastery.DiagnosticStatus.IMPLEMENTATION_WEAKNESS

    # Python evolution diff works and reports diff_truncated=False cleanly
    prob = Problem.objects.create(platform="leetcode", external_id="py-evo", title="Py Evo")
    sub1 = Submission.objects.create(
        user=user,
        problem=prob,
        platform="leetcode",
        import_source="manual",
        language="python",
        verdict="WA",
        attempt_sequence=1,
        source_code="def f(x, buf=[]):\n    buf.append(x)\n    return buf\n",
        submitted_at=datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc),
    )
    sub2 = Submission.objects.create(
        user=user,
        problem=prob,
        platform="leetcode",
        import_source="manual",
        language="python",
        verdict="AC",
        attempt_sequence=2,
        source_code="def f(x, buf=None):\n    if buf is None:\n        buf = []\n    buf.append(x)\n    return buf\n",
        submitted_at=datetime(2026, 12, 18, 11, 0, tzinfo=timezone.utc),
    )
    evo = compute_submission_evolution(sub2, previous=sub1)
    assert evo["has_previous"] is True
    assert evo["diff_truncated"] is False
    assert any(r["rule_code"] == "PY_MUTABLE_DEFAULT_ARG" for r in evo["resolved_findings"])

    # Duplicate mistake findings on same (rule_code, start_line) do not double-count penalty
    cat = MistakeCategory.objects.get(code="IMPLEMENTATION_ERROR")
    m1 = SubmissionMistake(
        submission=sub1, category=cat, epistemic_layer="STATIC_FINDING",
        source_tool="dsa_rule_engine", rule_code="PY_MUTABLE_DEFAULT_ARG",
        start_line=1, confidence=0.8, explanation="dup1",
    )
    m2 = SubmissionMistake(
        submission=sub1, category=cat, epistemic_layer="STATIC_FINDING",
        source_tool="dsa_rule_engine", rule_code="PY_MUTABLE_DEFAULT_ARG",
        start_line=1, confidence=0.8, explanation="dup2",
    )
    _, pen_single, _ = compute_problem_outcome_score([sub1], [m1])
    _, pen_double, _ = compute_problem_outcome_score([sub1], [m1, m2])
    assert pen_single == pen_double

    # Resolved (AC achieved) decays mistake penalty by 0.5x
    _, pen_resolved, _ = compute_problem_outcome_score([sub1, sub2], [m1])
    assert pen_resolved < pen_single


@pytest.mark.django_db
def test_fingerprinting_untagged_ac_neutral_and_mean_confidence():
    ensure_mistake_categories_seeded()
    user = _make_user("fp_p4", "fp_p4@example.com")
    prob_tagged = Problem.objects.create(
        platform="leetcode", external_id="fp-t1", title="Tagged", raw_tags=["arrays"]
    )
    prob_untagged = Problem.objects.create(
        platform="leetcode", external_id="fp-u1", title="Untagged", raw_tags=[]
    )
    sub_bad = Submission.objects.create(
        user=user, problem=prob_tagged, platform="leetcode", import_source="manual",
        language="cpp", verdict="WA",
        source_code="int f(int a, int b) { long long p = a * b; return p; }",
        submitted_at=datetime(2026, 12, 10, 10, 0, tzinfo=timezone.utc),
    )
    analyze_submission(sub_bad, run_external=False)
    fp = MistakeFingerprint.objects.filter(user=user).first()
    assert fp is not None

    # Untagged AC submission must NOT inflate clean streak of a concept-scoped fingerprint
    Submission.objects.create(
        user=user, problem=prob_untagged, platform="leetcode", import_source="manual",
        language="cpp", verdict="AC",
        submitted_at=datetime(2026, 12, 12, 10, 0, tzinfo=timezone.utc),
    )
    fp = recompute_fingerprint_lifecycle(fp)
    assert fp.independent_clean_streak == 0
