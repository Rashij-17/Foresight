"""
Phase 16: Deterministic evaluation benchmark for C++, Python, and Java rule engines.

Run directly from backend/:
    ../.venv/Scripts/python.exe -m analysis.benchmark
"""

from __future__ import annotations

import os
from dataclasses import dataclass

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
import django

django.setup()

from analysis.engine.multi_lang import run_java_static_pipeline, run_python_static_pipeline
from analysis.services import run_cpp_static_pipeline


@dataclass(frozen=True)
class BenchmarkCase:
    name: str
    language: str
    verdict: str
    code: str
    expected_category: str


BENCHMARK_CASES: list[BenchmarkCase] = [
    BenchmarkCase(
        "cpp_off_by_one",
        "cpp",
        "WA",
        "int main(){ int n=5; int a[5]={0}; for(int i=0;i<=n;++i) a[i]=i; }",
        "BOUNDARY_CONDITIONS",
    ),
    BenchmarkCase(
        "cpp_int_mul_overflow",
        "cpp",
        "WA",
        "int main(){ int a=100000, b=100000; long long c = a * b; return 0; }",
        "INTEGER_OVERFLOW",
    ),
    BenchmarkCase(
        "cpp_nested_loop_tle",
        "cpp",
        "TLE",
        "int main(){ int n=1000; for(int i=0;i<n;i++) for(int j=0;j<n;j++){} }",
        "COMPLEXITY",
    ),
    BenchmarkCase(
        "py_mutable_default",
        "python",
        "WA",
        "def f(x, acc=[]):\n    acc.append(x)\n    return acc\n",
        "IMPLEMENTATION_ERROR",
    ),
    BenchmarkCase(
        "py_nested_loop_tle",
        "python",
        "TLE",
        "for i in range(n):\n    for j in range(n):\n        pass\n",
        "COMPLEXITY",
    ),
    BenchmarkCase(
        "java_off_by_one",
        "java",
        "RE",
        "for (int i = 0; i <= arr.length; i++) {}\n",
        "BOUNDARY_CONDITIONS",
    ),
    BenchmarkCase(
        "java_int_overflow",
        "java",
        "WA",
        "long prod = a * b;\n",
        "INTEGER_OVERFLOW",
    ),
    BenchmarkCase(
        "java_string_eq",
        "java",
        "WA",
        'if (s == "ok") return;\n',
        "LOGICAL_ERROR",
    ),
]


def run_benchmark() -> dict:
    hits = 0
    results: list[dict] = []

    for case in BENCHMARK_CASES:
        if case.language == "cpp":
            res = run_cpp_static_pipeline(case.code, verdict=case.verdict, run_external=False)
        elif case.language == "python":
            res = run_python_static_pipeline(case.code, verdict=case.verdict)
        else:
            res = run_java_static_pipeline(case.code, verdict=case.verdict)

        predicted = {f.category_code for f in res.findings}
        matched = case.expected_category in predicted
        if matched:
            hits += 1
        results.append(
            {
                "case": case.name,
                "language": case.language,
                "expected": case.expected_category,
                "predicted": sorted(predicted),
                "matched": matched,
            }
        )

    total = len(BENCHMARK_CASES)
    return {
        "total": total,
        "hits": hits,
        "recall": round(hits / total, 4) if total else 0.0,
        "results": results,
    }


if __name__ == "__main__":
    import json

    print(json.dumps(run_benchmark(), indent=2))
