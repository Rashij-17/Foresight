"""Deterministic submission and verdict analytics service (Module C & O)."""

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Optional

from platforms.models import PlatformAccount

from .models import Submission


def _pct(part: int, whole: int) -> Optional[float]:
    if whole <= 0:
        return None
    return round((part / whole) * 100.0, 1)


def compute_user_submission_analytics(
    *,
    user,
    days: Optional[int] = None,
    platform: str = "",
) -> dict:
    """
    Compute honest submission, verdict, telemetry, and rating analytics
    strictly scoped to one user. Unavailable (NULL) runtime/memory metrics
    are excluded from averages rather than treated as 0.
    """
    qs = Submission.objects.filter(user=user).select_related("problem").order_by("submitted_at", "id")

    if platform:
        qs = qs.filter(platform=platform.strip().lower())
    if days is not None and days > 0:
        cutoff = datetime.now(tz=timezone.utc) - timedelta(days=days)
        qs = qs.filter(submitted_at__gte=cutoff)

    subs = list(qs)
    total = len(subs)

    verdict_counts: Counter[str] = Counter()
    platform_stats: dict[str, dict[str, int]] = defaultdict(
        lambda: {"total": 0, "accepted": 0, "non_accepted": 0}
    )
    lang_stats: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "accepted": 0})
    daily_stats: dict[str, dict[str, int]] = defaultdict(
        lambda: {"total": 0, "accepted": 0, "failed": 0}
    )
    tag_stats: dict[str, dict[str, int]] = defaultdict(
        lambda: {"attempts": 0, "accepted": 0, "failed": 0}
    )

    attempted_problems: set[int] = set()
    solved_problems: set[int] = set()
    first_attempt_total = 0
    first_attempt_ac = 0
    source_attached = 0

    runtime_values: list[int] = []
    memory_values: list[int] = []

    for sub in subs:
        is_ac = sub.verdict == Submission.Verdict.AC
        verdict_counts[sub.verdict] += 1

        p_entry = platform_stats[sub.platform]
        p_entry["total"] += 1
        if is_ac:
            p_entry["accepted"] += 1
        else:
            p_entry["non_accepted"] += 1

        l_entry = lang_stats[sub.language]
        l_entry["total"] += 1
        if is_ac:
            l_entry["accepted"] += 1

        day_key = sub.submitted_at.astimezone(timezone.utc).strftime("%Y-%m-%d")
        d_entry = daily_stats[day_key]
        d_entry["total"] += 1
        if is_ac:
            d_entry["accepted"] += 1
        else:
            d_entry["failed"] += 1

        attempted_problems.add(sub.problem_id)
        if is_ac:
            solved_problems.add(sub.problem_id)

        if sub.attempt_sequence == 1:
            first_attempt_total += 1
            if is_ac:
                first_attempt_ac += 1

        if sub.source_code:
            source_attached += 1

        if sub.runtime_ms is not None:
            runtime_values.append(sub.runtime_ms)
        if sub.memory_kb is not None:
            memory_values.append(sub.memory_kb)

        for tag in sub.problem.raw_tags or []:
            clean_tag = str(tag).strip()
            if not clean_tag:
                continue
            t_entry = tag_stats[clean_tag]
            t_entry["attempts"] += 1
            if is_ac:
                t_entry["accepted"] += 1
            else:
                t_entry["failed"] += 1

    accepted_count = verdict_counts.get(Submission.Verdict.AC, 0)

    verdict_order = ["AC", "WA", "TLE", "MLE", "RE", "CE", "PARTIAL", "UNKNOWN"]
    verdict_distribution = [
        {
            "verdict": v,
            "count": verdict_counts[v],
            "percentage": _pct(verdict_counts[v], total) or 0.0,
        }
        for v in verdict_order
        if verdict_counts[v] > 0
    ]

    platform_breakdown = [
        {"platform": plat, **counts}
        for plat, counts in sorted(platform_stats.items(), key=lambda kv: -kv[1]["total"])
    ]
    language_breakdown = [
        {"language": lang, **counts}
        for lang, counts in sorted(lang_stats.items(), key=lambda kv: -kv[1]["total"])
    ]
    daily_timeline = [
        {"date": day, **counts} for day, counts in sorted(daily_stats.items(), key=lambda kv: kv[0])
    ]
    tag_breakdown = [
        {"tag": tag, **counts}
        for tag, counts in sorted(
            tag_stats.items(), key=lambda kv: (-kv[1]["attempts"], kv[0])
        )[:12]
    ]

    # Pull Codeforces rating progression if connected
    cf_accounts = PlatformAccount.objects.filter(user=user, platform="codeforces")
    if platform and platform.strip().lower() != "codeforces":
        cf_accounts = PlatformAccount.objects.none()

    rating_series: list[dict] = []
    for acc in cf_accounts:
        for entry in acc.rating_history or []:
            rating_series.append(
                {
                    "handle": acc.handle,
                    "contest_id": entry.get("contest_id"),
                    "contest_name": entry.get("contest_name", ""),
                    "new_rating": entry.get("new_rating"),
                    "old_rating": entry.get("old_rating"),
                    "rank": entry.get("rank"),
                    "updated_at": entry.get("updated_at"),
                }
            )
    rating_series.sort(key=lambda item: item.get("updated_at") or 0)

    return {
        "summary": {
            "total_submissions": total,
            "accepted_submissions": accepted_count,
            "submission_acceptance_rate": _pct(accepted_count, total),
            "distinct_problems_attempted": len(attempted_problems),
            "distinct_problems_solved": len(solved_problems),
            "distinct_solve_rate": _pct(len(solved_problems), len(attempted_problems)),
            "first_attempt_total": first_attempt_total,
            "first_attempt_ac_count": first_attempt_ac,
            "first_attempt_ac_rate": _pct(first_attempt_ac, first_attempt_total),
            "source_attached_count": source_attached,
            "avg_runtime_ms": (
                round(sum(runtime_values) / len(runtime_values), 1)
                if runtime_values
                else None
            ),
            "runtime_sample_count": len(runtime_values),
            "avg_memory_kb": (
                round(sum(memory_values) / len(memory_values), 1)
                if memory_values
                else None
            ),
            "memory_sample_count": len(memory_values),
        },
        "verdict_distribution": verdict_distribution,
        "platform_breakdown": platform_breakdown,
        "language_breakdown": language_breakdown,
        "daily_timeline": daily_timeline,
        "tag_breakdown": tag_breakdown,
        "rating_history": rating_series,
    }
