"""
Reproducible evaluator for Foresight's 300-example benchmark (dev vs holdout).

Run from backend/:
    ..\.venv\Scripts\python.exe -m analysis.evaluate_benchmark --split all
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
import time
from collections import defaultdict
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
DATASET_PATH = REPO_ROOT / "docs" / "benchmarks" / "BENCHMARK_DATASET.json"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.test_settings")

import django  # noqa: E402

django.setup()

from analysis.engine.multi_lang import run_java_static_pipeline, run_python_static_pipeline  # noqa: E402
from analysis.services import run_cpp_static_pipeline  # noqa: E402


def _predict_case(case: dict) -> tuple[set[str], float]:
    t0 = time.perf_counter()
    lang = case["language"]
    code = case["source_code"]
    verdict = case["verdict"]

    if lang == "cpp":
        res = run_cpp_static_pipeline(code, verdict=verdict, run_external=False)
    elif lang == "python":
        res = run_python_static_pipeline(code, verdict=verdict)
    elif lang == "java":
        res = run_java_static_pipeline(code, verdict=verdict)
    else:
        return set(), 0.0

    # Ignore pure verdict wrappers & informational notes when scoring bug detection accuracy.
    cats = {
        f.category_code
        for f in res.findings
        if f.epistemic_layer in {"STATIC_FINDING", "INFERRED_ROOT_CAUSE", "OPTIMIZATION_OPPORTUNITY"}
        and f.category_code != "UNKNOWN_INSUFFICIENT_EVIDENCE"
    }
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return cats, elapsed_ms


def evaluate(split: str = "holdout") -> dict:
    data = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    cases = [c for c in data["cases"] if split == "all" or c["split"] == split]

    # Sample-level binary bug detection + multi-label category metrics
    tp = fp = tn = fn = 0
    cat_tp: dict[str, int] = defaultdict(int)
    cat_fp: dict[str, int] = defaultdict(int)
    cat_fn: dict[str, int] = defaultdict(int)
    by_lang: dict[str, dict[str, int]] = defaultdict(lambda: {"tp": 0, "fp": 0, "tn": 0, "fn": 0})
    latencies: list[float] = []
    abstentions = 0
    examples_fp: list[dict] = []
    examples_fn: list[dict] = []

    for c in cases:
        pred_cats, ms = _predict_case(c)
        latencies.append(ms)
        exp_cats = set(c["expected_categories"])
        lang = c["language"]

        if not pred_cats:
            abstentions += 1

        if c["is_correct"]:
            if pred_cats:
                fp += 1
                by_lang[lang]["fp"] += 1
                if len(examples_fp) < 8:
                    examples_fp.append({"id": c["id"], "lang": lang, "predicted": sorted(pred_cats), "note": c["expected_explanation"]})
            else:
                tn += 1
                by_lang[lang]["tn"] += 1
        else:
            # Count TP if expected category matched; FN otherwise
            if exp_cats & pred_cats:
                tp += 1
                by_lang[lang]["tp"] += 1
            else:
                fn += 1
                by_lang[lang]["fn"] += 1
                if len(examples_fn) < 8:
                    examples_fn.append({"id": c["id"], "lang": lang, "expected": sorted(exp_cats), "predicted": sorted(pred_cats), "note": c["expected_explanation"]})

        for cat in exp_cats & pred_cats:
            cat_tp[cat] += 1
        for cat in pred_cats - exp_cats:
            cat_fp[cat] += 1
        for cat in exp_cats - pred_cats:
            cat_fn[cat] += 1

    def _prf(t: int, f_p: int, f_n: int) -> dict:
        p = t / (t + f_p) if (t + f_p) else 0.0
        r = t / (t + f_n) if (t + f_n) else 0.0
        f1 = 2 * p * r / (p + r) if (p + r) else 0.0
        return {"precision": round(p, 4), "recall": round(r, 4), "f1": round(f1, 4)}

    sorted_lat = sorted(latencies)
    p95_idx = min(len(sorted_lat) - 1, int(len(sorted_lat) * 0.95))
    all_cats = sorted(set(cat_tp) | set(cat_fp) | set(cat_fn))

    return {
        "split": split,
        "total_cases": len(cases),
        "bug_cases": tp + fn,
        "clean_cases": tn + fp,
        "confusion": {"tp": tp, "fp": fp, "tn": tn, "fn": fn},
        "overall": _prf(tp, fp, fn),
        "fpr": round(fp / (fp + tn), 4) if (fp + tn) else 0.0,
        "fnr": round(fn / (fn + tp), 4) if (fn + tp) else 0.0,
        "coverage": round((len(cases) - abstentions) / len(cases), 4) if cases else 0.0,
        "abstention_rate": round(abstentions / len(cases), 4) if cases else 0.0,
        "avg_latency_ms": round(statistics.mean(latencies), 3) if latencies else 0.0,
        "p95_latency_ms": round(sorted_lat[p95_idx], 3) if sorted_lat else 0.0,
        "by_language": {
            lang: {**m, **_prf(m["tp"], m["fp"], m["fn"]), "fpr": round(m["fp"] / (m["fp"] + m["tn"]), 4) if (m["fp"] + m["tn"]) else 0.0}
            for lang, m in sorted(by_lang.items())
        },
        "by_category": {
            cat: {"tp": cat_tp[cat], "fp": cat_fp[cat], "fn": cat_fn[cat], **_prf(cat_tp[cat], cat_fp[cat], cat_fn[cat])}
            for cat in all_cats
        },
        "sample_false_positives": examples_fp,
        "sample_false_negatives": examples_fn,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--split", choices=["dev", "holdout", "all"], default="holdout")
    args = parser.parse_args()
    print(json.dumps(evaluate(args.split), indent=2))


if __name__ == "__main__":
    main()
