"""Tests for Phase 14 Python & Java static analysis pipelines."""

from __future__ import annotations

import pytest
from django.utils import timezone

from accounts.models import User
from analysis.engine.multi_lang import run_java_static_pipeline, run_python_static_pipeline
from analysis.services import analyze_submission
from platforms.models import PlatformChoice, Problem
from submissions.models import Submission


def test_python_static_pipeline_detects_mutable_default_and_tle():
    code = """
def solve(nums, memo=[]):
    def dfs(i):
        if i <= 0:
            return 0
        return dfs(i - 1) + dfs(i - 2)
    try:
        for i in range(len(nums) + 1):
            for j in range(len(nums)):
                pass
    except:
        pass
    return dfs(10)
"""
    res = run_python_static_pipeline(code, verdict="TLE")
    rule_codes = {f.rule_code for f in res.findings}
    assert "PY_MUTABLE_DEFAULT_ARG" in rule_codes
    assert "PY_BARE_EXCEPT" in rule_codes
    assert "PY_RANGE_PLUS_ONE" in rule_codes
    assert "PY_NESTED_LOOP_TLE" in rule_codes
    assert "PY_UNMEMOIZED_RECURSION" in rule_codes
    assert res.complexity.time_complexity == "O(n^2)"


def test_java_static_pipeline_detects_bounds_overflow_string_eq_and_scanner():
    code = """
import java.util.*;
class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int a = 100000, b = 100000;
        long prod = a * b;
        String s = "";
        int[] arr = new int[5];
        for (int i = 0; i <= arr.length; i++) {
            s += "x";
            if (s == "xx") break;
        }
    }
}
"""
    res = run_java_static_pipeline(code, verdict="TLE")
    rule_codes = {f.rule_code for f in res.findings}
    assert "JAVA_OFF_BY_ONE_BOUND" in rule_codes
    assert "JAVA_INT_MUL_OVERFLOW" in rule_codes
    assert "JAVA_STRING_CONCAT_LOOP" in rule_codes
    assert "JAVA_STRING_REF_EQUALITY" in rule_codes
    assert "JAVA_SLOW_SCANNER" in rule_codes


@pytest.mark.django_db
def test_analyze_submission_runs_for_python_and_java():
    user = User.objects.create_user(
        username="polyglot_user",
        email="polyglot@example.com",
        password="StrongPassword!2026",
        onboarding_completed=True,
    )
    prob = Problem.objects.create(
        platform=PlatformChoice.LEETCODE,
        external_id="polyglot-1",
        title="Polyglot Problem",
    )
    py_sub = Submission.objects.create(
        user=user,
        problem=prob,
        platform=PlatformChoice.LEETCODE,
        import_source=Submission.ImportSource.MANUAL_ENTRY,
        language=Submission.Language.PYTHON,
        verdict=Submission.Verdict.WA,
        source_code="def f(a=[]):\n    return a\n",
        submitted_at=timezone.now(),
    )
    analysis_obj, findings = analyze_submission(py_sub, run_external=False)
    assert py_sub.analysis_status == Submission.AnalysisStatus.ANALYZED
    assert "python_ast" in analysis_obj.tools_used
    assert any(f.rule_code == "PY_MUTABLE_DEFAULT_ARG" for f in findings)

    java_sub = Submission.objects.create(
        user=user,
        problem=prob,
        platform=PlatformChoice.CODEFORCES,
        import_source=Submission.ImportSource.MANUAL_ENTRY,
        language=Submission.Language.JAVA,
        verdict=Submission.Verdict.WA,
        source_code="for (int i = 0; i <= arr.length; i++) {}\n",
        submitted_at=timezone.now(),
    )
    java_analysis, java_findings = analyze_submission(java_sub, run_external=False)
    assert java_sub.analysis_status == Submission.AnalysisStatus.ANALYZED
    assert "java_static_rules" in java_analysis.tools_used
    assert any(f.rule_code == "JAVA_OFF_BY_ONE_BOUND" for f in java_findings)
