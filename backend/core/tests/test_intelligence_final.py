"""Focused regression tests for fix/intelligence-final (Steps 2-7)."""

from __future__ import annotations

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone as dj_tz

from analysis.engine.multi_lang import run_java_static_pipeline, run_python_static_pipeline
from analysis.fingerprinting import aggregate_cross_language_concepts, structural_concept_for_rule
from analysis.models import EpistemicLayer, MistakeFingerprint, SubmissionMistake
from analysis.services import analyze_submission, run_cpp_static_pipeline
from analysis.taxonomy import ensure_mistake_categories_seeded
from knowledge.estimator import recompute_user_knowledge_map
from knowledge.models import UserConceptMastery
from platforms.models import PlatformChoice, Problem
from revision.models import RevisionItem
from revision.scheduler import apply_review_outcome, sync_user_revision_queue
from submissions.models import Submission

User = get_user_model()


def test_cpp_amortized_algorithms_no_false_positive_complexity():
    dijkstra = """
    #include <queue>
    #include <vector>
    using namespace std;
    vector<int> dijkstra(int n, const vector<vector<pair<int,int>>>& g, int s) {
        vector<int> dist(n, 1e9);
        priority_queue<pair<int,int>, vector<pair<int,int>>, greater<>> pq;
        dist[s] = 0; pq.push({0, s});
        while (!pq.empty()) {
            auto [d, u] = pq.top(); pq.pop();
            if (d > dist[u]) continue;
            for (auto [v, w] : g[u]) {
                if (d + w < dist[v]) { dist[v] = d + w; pq.push({dist[v], v}); }
            }
        }
        return dist;
    }
    """
    sieve = """
    #include <vector>
    using namespace std;
    vector<bool> sieve(int n) {
        vector<bool> p(n + 1, true);
        for (int i = 2; i * i <= n; ++i) {
            if (p[i]) {
                for (int j = i * i; j <= n; j += i) p[j] = false;
            }
        }
        return p;
    }
    """
    mono_stack = """
    #include <stack>
    #include <vector>
    using namespace std;
    vector<int> nge(const vector<int>& a) {
        vector<int> ans(a.size(), -1);
        stack<int> st;
        for (int i = 0; i < (int)a.size(); ++i) {
            while (!st.empty() && a[st.top()] < a[i]) { ans[st.top()] = a[i]; st.pop(); }
            st.push(i);
        }
        return ans;
    }
    """
    for label, code in [("dijkstra", dijkstra), ("sieve", sieve), ("mono_stack", mono_stack)]:
        res = run_cpp_static_pipeline(code, verdict="WA", run_external=False)
        bad = [f for f in res.findings if f.category_code == "COMPLEXITY"]
        assert not bad, f"{label} falsely flagged as COMPLEXITY: {bad}"


def test_cpp_control_flow_array_decl_and_explainability_parity():
    # `int m = a[0];` must NOT fabricate an array `a` of size 0!
    guarded = """
    #include <vector>
    using namespace std;
    int maxVal(const vector<int>& a) {
        if (a.empty()) return 0;
        int m = a[0];
        for (int v : a) if (v > m) m = v;
        return m;
    }
    """
    res_g = run_cpp_static_pipeline(guarded, verdict="AC", run_external=False)
    assert res_g.findings == []

    # while(true) with guaranteed return path must NOT emit CPP_MISSING_RETURN
    while_ret = """
    int steps(long long n) {
        int c = 0;
        while (true) {
            if (n <= 1) return c;
            n /= 2; c++;
        }
    }
    """
    res_w = run_cpp_static_pipeline(while_ret, verdict="AC", run_external=False)
    assert not any(f.rule_code == "CPP_MISSING_RETURN" for f in res_w.findings)

    # Raw array starting at i = 2 with i <= 100 MUST still be caught!
    raw_oob = """
    int dpTest() {
        int dp[100];
        dp[0] = dp[1] = 1;
        for (int i = 2; i <= 100; ++i) dp[i] = dp[i - 1];
        return dp[99];
    }
    """
    res_r = run_cpp_static_pipeline(raw_oob, verdict="RE", run_external=False)
    assert any(f.rule_code == "CPP_OFF_BY_ONE_LOOP" for f in res_r.findings)

    # Range-for int overflow MUST be caught AND carry snippet + concept!
    range_ovf = """
    #include <vector>
    using namespace std;
    long long scaledMax(vector<int> vals, int k) {
        long long best = 0;
        for (int x : vals) {
            long long e = x * k;
            if (e > best) best = e;
        }
        return best;
    }
    """
    res_o = run_cpp_static_pipeline(range_ovf, verdict="TLE", run_external=False)
    codes = {f.rule_code for f in res_o.findings}
    assert "CPP_INT_MUL_OVERFLOW" in codes
    assert "CPP_PASS_CONTAINER_BY_VALUE" in codes
    for f in res_o.findings:
        assert f.evidence_payload.get("concept"), f"Missing concept on {f.rule_code}"
        assert f.evidence_payload.get("snippet"), f"Missing snippet on {f.rule_code}"
        assert f.evidence_payload.get("detection_method") == "tree_sitter_ast"

    # Integer division warning includes snippet + concept
    div_loss = """
    double avg(int a, int b) {
        double r = a / b;
        return r;
    }
    """
    res_d = run_cpp_static_pipeline(div_loss, verdict="WA", run_external=False)
    dl = [f for f in res_d.findings if f.rule_code == "CPP_INTEGER_DIVISION_LOSS"][0]
    assert dl.evidence_payload.get("snippet")
    assert dl.evidence_payload.get("concept")


def test_java_bounds_subscript_string_eq_and_nonliteral_concat():
    # Valid `<= a.length - 1` must NOT trigger off-by-one
    valid_minus_one = """
    class SafeLoop {
        int sum(int[] a) {
            int s = 0;
            for (int i = 0; i <= a.length - 1; i++) s += a[i];
            return s;
        }
    }
    """
    assert run_java_static_pipeline(valid_minus_one, verdict="AC").findings == []

    # Subscripted String `tags[i] == "ok"` AND non-literal `out += words[i]` MUST be caught
    bugs = """
    class Combo {
        String join(String[] words) {
            String out = "";
            for (int i = 0; i < words.length; i++) {
                if (words[i] == "ok") out += words[i];
            }
            return out;
        }
    }
    """
    res = run_java_static_pipeline(bugs, verdict="WA")
    rules = {f.rule_code for f in res.findings}
    assert "JAVA_STRING_REF_EQUALITY" in rules
    assert "JAVA_STRING_CONCAT_LOOP" in rules

    # Tiny AC String += must stay silent
    ac_concat = """
    class Tiny {
        String rep(int n) {
            String s = "";
            for (int i = 0; i < n; i++) s += "x";
            return s;
        }
    }
    """
    assert run_java_static_pipeline(ac_concat, verdict="AC").findings == []

    # Ambiguous Object identity check must abstain
    ambig = "class Id { boolean same(Object a, Object b) { return a == b; } }"
    assert run_java_static_pipeline(ambig, verdict="WA").findings == []


@pytest.mark.django_db
def test_cross_language_grouping_user_isolation_and_bsearch_separation():
    ensure_mistake_categories_seeded()
    u1 = User.objects.create_user(username="xl_u1", email="xl_u1@example.com", password="pw")
    u2 = User.objects.create_user(username="xl_u2", email="xl_u2@example.com", password="pw")
    p_cpp = Problem.objects.create(platform=PlatformChoice.LEETCODE, external_id="xl-1", title="XL1", raw_tags=["arrays"])
    p_py = Problem.objects.create(platform=PlatformChoice.LEETCODE, external_id="xl-2", title="XL2", raw_tags=["arrays"])
    p_java = Problem.objects.create(platform=PlatformChoice.LEETCODE, external_id="xl-3", title="XL3", raw_tags=["arrays"])
    p_bs = Problem.objects.create(platform=PlatformChoice.LEETCODE, external_id="xl-4", title="XL4", raw_tags=["binary-search"])
    now = dj_tz.now()

    assert structural_concept_for_rule("CPP_OFF_BY_ONE_LOOP") == "ARRAY_TRAVERSAL_UPPER_BOUND"
    assert structural_concept_for_rule("PY_RANGE_PLUS_ONE") == "ARRAY_TRAVERSAL_UPPER_BOUND"
    assert structural_concept_for_rule("JAVA_OFF_BY_ONE_BOUND") == "ARRAY_TRAVERSAL_UPPER_BOUND"
    assert structural_concept_for_rule("CPP_BSEARCH_INFINITE_LOOP") == "BINARY_SEARCH_TERMINATION"

    s_cpp = Submission.objects.create(
        user=u1, problem=p_cpp, platform=PlatformChoice.LEETCODE, import_source="manual",
        language="cpp", verdict="RE", submitted_at=now,
        source_code="int f(vector<int>& a) { int s=0; for (int i=0; i<=a.size(); ++i) s+=a[i]; return s; }",
    )
    s_py = Submission.objects.create(
        user=u1, problem=p_py, platform=PlatformChoice.LEETCODE, import_source="manual",
        language="python", verdict="RE", submitted_at=now,
        source_code="def f(a):\n    s = 0\n    for i in range(len(a) + 1):\n        s += a[i]\n    return s\n",
    )
    s_java = Submission.objects.create(
        user=u1, problem=p_java, platform=PlatformChoice.LEETCODE, import_source="manual",
        language="java", verdict="RE", submitted_at=now,
        source_code="class S { int f(int[] a) { int s=0; for (int i=0; i<=a.length; i++) s+=a[i]; return s; } }",
    )
    s_bs = Submission.objects.create(
        user=u1, problem=p_bs, platform=PlatformChoice.LEETCODE, import_source="manual",
        language="cpp", verdict="TLE", submitted_at=now,
        source_code="int bs(int l, int r, int t) { while (l < r) { int mid = (l + r) / 2; if (mid < t) l = mid; else r = mid - 1; } return l; }",
    )
    for s in (s_cpp, s_py, s_java, s_bs):
        analyze_submission(s, run_external=False)

    # All 3 off-by-one rule codes remain preserved verbatim while grouping under one concept!
    rule_codes = set(
        SubmissionMistake.objects.filter(submission__user=u1, category__code="BOUNDARY_CONDITIONS")
        .values_list("rule_code", flat=True)
    )
    assert {"CPP_OFF_BY_ONE_LOOP", "PY_RANGE_PLUS_ONE", "JAVA_OFF_BY_ONE_BOUND", "CPP_BSEARCH_INFINITE_LOOP"} <= rule_codes

    groups = {g["structural_concept"]: g for g in aggregate_cross_language_concepts(u1)}
    arr_g = groups["ARRAY_TRAVERSAL_UPPER_BOUND"]
    assert arr_g["is_cross_language"] is True
    assert arr_g["languages"] == ["cpp", "java", "python"]
    assert arr_g["occurrence_count"] == 3
    assert arr_g["distinct_problem_count"] == 3
    # Binary search must stay DISTINCT from array traversal!
    assert "BINARY_SEARCH_TERMINATION" in groups
    assert groups["BINARY_SEARCH_TERMINATION"]["occurrence_count"] == 1
    # Strict user isolation
    assert aggregate_cross_language_concepts(u2) == []


@pytest.mark.django_db
def test_advisory_suggestions_do_not_penalize_mastery_or_create_weaknesses():
    ensure_mistake_categories_seeded()
    user = User.objects.create_user(username="adv_user", email="adv@example.com", password="pw")
    prob = Problem.objects.create(platform=PlatformChoice.LEETCODE, external_id="adv-1", title="Adv 1", raw_tags=["arrays"])
    sub = Submission.objects.create(
        user=user, problem=prob, platform=PlatformChoice.LEETCODE, import_source="manual",
        language="cpp", verdict="AC", submitted_at=dj_tz.now(),
        source_code="int sum(vector<int> a) { int s=0; for (int x : a) s+=x; return s; }",
    )
    analyze_submission(sub, run_external=False)
    # Advisory pass-by-value finding IS recorded for visibility, but MUST NOT pollute MistakeFingerprint or knowledge penalties
    assert SubmissionMistake.objects.filter(
        submission=sub, epistemic_layer=EpistemicLayer.OPTIMIZATION_OPPORTUNITY
    ).exists()
    assert MistakeFingerprint.objects.filter(user=user).count() == 0

    recompute_user_knowledge_map(user)
    km = UserConceptMastery.objects.get(user=user, concept__slug="arrays")
    assert km.mistake_count == 0
    assert km.recurring_fingerprint_count == 0


@pytest.mark.django_db
def test_apply_review_outcome_rejects_unsupported_value():
    ensure_mistake_categories_seeded()
    user = User.objects.create_user(username="rev_val", email="rev_val@example.com", password="pw")
    prob = Problem.objects.create(platform=PlatformChoice.LEETCODE, external_id="rv-1", title="RV1", raw_tags=["arrays"])
    Submission.objects.create(
        user=user, problem=prob, platform=PlatformChoice.LEETCODE, import_source="manual",
        language="cpp", verdict="WA", submitted_at=dj_tz.now(),
    )
    item = RevisionItem.objects.create(
        user=user,
        problem=prob,
        trigger_type=RevisionItem.TriggerType.FAILED_PROBLEM,
        item_key=f"problem:{prob.id}",
        title="RV1",
    )
    with pytest.raises(ValueError, match="Unsupported review outcome"):
        apply_review_outcome(item, "invalid_outcome")
