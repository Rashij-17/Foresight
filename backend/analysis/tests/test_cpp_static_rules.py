"""Unit & security tests for C++ Tree-sitter rules, complexity estimation, and isolated analyzers."""

from unittest.mock import MagicMock

import pytest

from analysis.engine.external_analyzers import (
    run_clang_sa,
    run_cppcheck,
    sanitize_for_cli_analyzer,
)
from analysis.engine.parser import UntrustedCodeValidationError
from analysis.models import EpistemicLayer
from analysis.services import run_cpp_static_pipeline
from submissions.models import MAX_SOURCE_CODE_BYTES


def test_detects_uninitialized_var_oob_off_by_one_and_missing_return():
    code = """
    #include <vector>
    using namespace std;

    int helper(vector<int> v, int n) {
        int ans;
        int fixed_arr[5];
        fixed_arr[6] = 1;
        for (int i = 0; i <= v.size(); i++) {
            ans += v[i];
        }
        for (int j = 0; j < n; j++) {
            v[j] = v[j + 1];
        }
    }
    """
    res = run_cpp_static_pipeline(code, verdict="RE", run_external=False)
    rules = {f.rule_code for f in res.findings}

    assert "CPP_UNINIT_VAR" in rules
    assert "CPP_OOB_INDEX" in rules
    assert "CPP_OFF_BY_ONE_LOOP" in rules
    assert "CPP_MISSING_RETURN" in rules
    assert "CPP_PASS_CONTAINER_BY_VALUE" in rules

    by_value = [f for f in res.findings if f.rule_code == "CPP_PASS_CONTAINER_BY_VALUE"][0]
    assert by_value.epistemic_layer == EpistemicLayer.OPTIMIZATION_OPPORTUNITY


def test_detects_integer_overflow_vector_init_memset_and_redundant_compute():
    code = """
    #include <bits/stdc++.h>
    using namespace std;

    int main() {
        int a = 100000, b = 100000;
        long long prod = a * b;
        long long mask = 1 << 35;
        vector<int> dp(10);
        dp.push_back(5);
        int used[100];
        memset(used, 1, sizeof(used));
        char s[100];
        for (int i = 0; i < strlen(s); i++) {
            sort(dp.begin(), dp.end());
        }
        long long total = accumulate(dp.begin(), dp.end(), 0);
        return 0;
    }
    """
    res = run_cpp_static_pipeline(code, verdict="WA", run_external=False)
    rules = {f.rule_code for f in res.findings}

    assert "CPP_INT_MUL_OVERFLOW" in rules
    assert "CPP_INT_SHIFT_OVERFLOW" in rules
    assert "CPP_SUSPICIOUS_VEC_INIT" in rules
    assert "CPP_MEMSET_TRAP" in rules
    assert "CPP_STRLEN_IN_LOOP" in rules
    assert "CPP_SORT_INSIDE_LOOP" in rules
    assert "CPP_ACCUMULATE_INT_OVERFLOW" in rules


def test_detects_recursion_and_infinite_loops():
    code = """
    int bad_rec(int n) {
        return bad_rec(n - 1) + 1;
    }

    int bsearch(int n) {
        int l = 0, r = n - 1;
        while (l < r) {
            int mid = (l + r) / 2;
            l = mid;
        }
        while (true) {
            n++;
        }
        return l;
    }
    """
    res = run_cpp_static_pipeline(code, verdict="TLE", run_external=False)
    rules = {f.rule_code for f in res.findings}

    assert "CPP_RECURSION_NO_BASE" in rules
    assert "CPP_BSEARCH_INFINITE_LOOP" in rules
    assert "CPP_INFINITE_LOOP_RISK" in rules


def test_cautious_complexity_does_not_assume_every_nested_loop_is_on2():
    # Inner loop bounded by constant 26 -> should NOT claim O(n^2)
    code = """
    #include <vector>
    using namespace std;

    int main() {
        int n = 100000;
        vector<int> a(n, 0);
        int sum = 0;
        for (int i = 0; i < n; i++) {
            for (int c = 0; c < 26; c++) {
                sum += (a[i] == c);
            }
        }
        return sum;
    }
    """
    res = run_cpp_static_pipeline(code, verdict="AC", run_external=False)
    assert res.complexity.time_complexity == "O(n)"
    assert not any(f.rule_code == "CPP_SUSPICIOUS_NESTED_LOOP" for f in res.findings)


def test_clean_cpp_code_produces_zero_false_positive_errors():
    code = """
    #include <iostream>
    #include <vector>
    using namespace std;

    int solve(const vector<int>& nums) {
        long long total = 0;
        for (int i = 0; i < (int)nums.size(); i++) {
            total += nums[i];
        }
        return (int)(total % 1000000007LL);
    }

    int main() {
        vector<int> nums = {1, 2, 3};
        cout << solve(nums) << "\\n";
        return 0;
    }
    """
    res = run_cpp_static_pipeline(code, verdict="AC", run_external=False)
    assert len(res.findings) == 0
    assert res.complexity.time_complexity == "O(n)"


def test_untrusted_code_validation_and_cli_sanitization():
    with pytest.raises(UntrustedCodeValidationError):
        run_cpp_static_pipeline("x" * (MAX_SOURCE_CODE_BYTES + 1), run_external=False)

    malicious = '#include "/etc/passwd"\n#include "..\\\\secret.h"\nint main(){return 0;}\n'
    sanitized = sanitize_for_cli_analyzer(malicious)
    assert '"/etc/passwd"' not in sanitized or sanitized.startswith("// [sanitized")
    assert len(sanitized.splitlines()) == len(malicious.splitlines())


def test_external_analyzers_isolated_and_mocked():
    # When missing on host, degrades gracefully with warning
    f_missing, ran_missing, warn_missing = run_cppcheck("int main(){return 0;}", which_fn=lambda _: None)
    assert f_missing == []
    assert ran_missing is False
    assert warn_missing is not None

    # Mocked cppcheck parses template lines & enforces shell=False + timeout
    mock_run = MagicMock(
        return_value=MagicMock(
            stderr="4::warning::uninitvar::Uninitialized variable: x\n",
            stdout="",
        )
    )
    f_cpp, ran_cpp, warn_cpp = run_cppcheck(
        "int main(){int x; return x;}",
        which_fn=lambda _: "/usr/bin/cppcheck",
        run_fn=mock_run,
    )
    assert ran_cpp is True
    assert warn_cpp is None
    assert len(f_cpp) == 1
    assert f_cpp[0].category_code == "INITIALIZATION"
    assert mock_run.call_args.kwargs["shell"] is False
    assert mock_run.call_args.kwargs["timeout"] == 5

    # Mocked clang++ --analyze parses warning without compiling binary
    mock_clang = MagicMock(
        return_value=MagicMock(
            stderr="solution.cpp:3:12: warning: Assigned value is garbage or undefined\n",
            stdout="",
        )
    )
    f_cl, ran_cl, _ = run_clang_sa(
        "int main(){int x; return x;}",
        which_fn=lambda n: "/usr/bin/clang++" if "clang++" in n else None,
        run_fn=mock_clang,
    )
    assert ran_cl is True
    assert len(f_cl) == 1
    assert "--analyze" in mock_clang.call_args.args[0]
    assert "-fsyntax-only" in mock_clang.call_args.args[0]
