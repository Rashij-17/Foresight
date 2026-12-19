"""
Deterministic SM-2-inspired spaced repetition scheduler (Phase 9 / Module J).

Triggers RevisionItem records for:
1. Failed problems (WA/TLE/MLE/RE) after 24h without clean AC, or AC after >= 3 attempts.
2. Recurring / under-revision mistake fingerprints paired with a representative problem.
3. Decaying weak concepts (not practiced in > 21 days with proficiency < 70).

Schedule:
    Initial intervals: 1 -> 3 -> 7 -> 14 -> 30 days
    Ease factor E clamped to [1.3, 2.8] (default 2.5)
    - clean: advance step or round(interval * E), E = min(2.8, E + 0.1)
    - hint:  interval = max(1, round(interval * 1.2))
    - failed: interval = 1, E = max(1.3, E - 0.2), repetition_count = 0
"""

from __future__ import annotations

from collections import defaultdict
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from analysis.fingerprinting import recompute_fingerprint_lifecycle
from analysis.models import MistakeFingerprint
from knowledge.models import UserConceptMastery
from submissions.models import Submission

from .models import RevisionItem

INITIAL_INTERVALS = (1, 3, 7, 14, 30)
MIN_EASE = 1.3
MAX_EASE = 2.8
DEFAULT_EASE = 2.5
FAILURE_VERDICTS = {
    Submission.Verdict.WA,
    Submission.Verdict.TLE,
    Submission.Verdict.MLE,
    Submission.Verdict.RE,
}
CONCEPT_DECAY_DAYS = 21
CONCEPT_WEAK_THRESHOLD = 70.0
FAILED_PROBLEM_DELAY_HOURS = 24
MASTERED_INTERVAL_DAYS = 30


def _refresh_due_statuses(user, now) -> None:
    """Promote scheduled items whose next_due_at has passed into `due`."""
    RevisionItem.objects.filter(
        user=user,
        status=RevisionItem.Status.SCHEDULED,
        next_due_at__lte=now,
    ).update(status=RevisionItem.Status.DUE)

    RevisionItem.objects.filter(
        user=user,
        status=RevisionItem.Status.SNOOZED,
        next_due_at__lte=now,
    ).update(status=RevisionItem.Status.DUE)


def sync_user_revision_queue(user) -> list[RevisionItem]:
    """
    Idempotently detect triggers and synchronize the user's spaced repetition queue.
    Preserves existing intervals/ease factors for already-tracked items.
    """
    now = timezone.now()
    _refresh_due_statuses(user, now)

    existing_by_key = {
        item.item_key: item
        for item in RevisionItem.objects.filter(user=user)
    }

    # Trigger 1: Failed problems (WA/TLE/MLE/RE) >= 24h without clean AC, OR AC requiring >= 3 attempts
    submissions = list(
        Submission.objects.filter(user=user)
        .select_related("problem")
        .order_by("submitted_at", "id")
    )
    subs_by_problem: dict[int, list[Submission]] = defaultdict(list)
    for sub in submissions:
        subs_by_problem[sub.problem_id].append(sub)

    with transaction.atomic():
        for problem_id, subs in subs_by_problem.items():
            problem = subs[-1].problem
            has_ac = any(s.verdict == Submission.Verdict.AC for s in subs)
            failed_subs = [s for s in subs if s.verdict in FAILURE_VERDICTS]
            attempts_to_ac = len(subs)

            key = f"problem:{problem_id}"
            existing_item = existing_by_key.get(key)
            if existing_item is not None:
                # H-09: Re-trigger MASTERED items if a newer failure occurred after last review.
                if (
                    existing_item.status == RevisionItem.Status.MASTERED
                    and failed_subs
                    and (
                        existing_item.last_reviewed_at is None
                        or failed_subs[-1].submitted_at > existing_item.last_reviewed_at
                    )
                ):
                    last_fail = failed_subs[-1]
                    existing_item.status = RevisionItem.Status.DUE
                    existing_item.interval_days = 1
                    existing_item.repetition_count = 0
                    existing_item.next_due_at = now
                    existing_item.reason = (
                        f"Re-opened after mastery: new {last_fail.verdict} attempt recorded "
                        f"after your last review."
                    )
                    existing_item.save(
                        update_fields=[
                            "status",
                            "interval_days",
                            "repetition_count",
                            "next_due_at",
                            "reason",
                            "updated_at",
                        ]
                    )
                continue

            should_trigger = False
            reason = ""
            if not has_ac and failed_subs:
                last_fail = failed_subs[-1]
                if now - last_fail.submitted_at >= timedelta(hours=FAILED_PROBLEM_DELAY_HOURS):
                    should_trigger = True
                    reason = (
                        f"Last attempt ended in {last_fail.verdict} over 24h ago with no accepted "
                        f"solve yet — revisit cleanly from scratch."
                    )
            elif has_ac and attempts_to_ac >= 3:
                should_trigger = True
                reason = (
                    f"Solved after {attempts_to_ac} attempts — scheduled for spaced reinforcement to "
                    f"cement first-try accuracy."
                )

            if should_trigger:
                item, _ = RevisionItem.objects.get_or_create(
                    user=user,
                    item_key=key,
                    defaults={
                        "trigger_type": RevisionItem.TriggerType.FAILED_PROBLEM,
                        "title": problem.title,
                        "reason": reason,
                        "problem": problem,
                        "status": RevisionItem.Status.DUE,
                        "interval_days": 1,
                        "ease_factor": DEFAULT_EASE,
                        "repetition_count": 0,
                        "next_due_at": now,
                    },
                )
                existing_by_key[key] = item

        # Trigger 2: Recurring / under-revision mistake fingerprints
        fingerprints = list(
            MistakeFingerprint.objects.filter(
                user=user,
                is_dismissed=False,
                lifecycle_status__in=[
                    MistakeFingerprint.LifecycleStatus.RECURRING,
                    MistakeFingerprint.LifecycleStatus.UNDER_REVISION,
                ],
            )
            .select_related("category")
            .prefetch_related("occurrences__submission__problem")
        )
        for fp in fingerprints:
            key = f"fingerprint:{fp.id}"
            existing_item = existing_by_key.get(key)
            if existing_item is not None:
                # H-09: Re-open MASTERED fingerprint revision item if mistake recurred post-review.
                if (
                    existing_item.status == RevisionItem.Status.MASTERED
                    and (
                        existing_item.last_reviewed_at is None
                        or fp.last_seen_at > existing_item.last_reviewed_at
                    )
                ):
                    existing_item.status = RevisionItem.Status.DUE
                    existing_item.interval_days = 1
                    existing_item.repetition_count = 0
                    existing_item.next_due_at = now
                    existing_item.reason = (
                        f"Re-opened after mastery: recurring mistake seen again "
                        f"({fp.occurrence_count}x across {fp.distinct_problem_count} problem(s))."
                    )
                    existing_item.save(
                        update_fields=[
                            "status",
                            "interval_days",
                            "repetition_count",
                            "next_due_at",
                            "reason",
                            "updated_at",
                        ]
                    )
                continue

            # Sort prefetched occurrences in Python (avoids N+1 SQL query!).
            occs = list(fp.occurrences.all())
            rep_occ = max(occs, key=lambda o: o.created_at) if occs else None
            rep_problem = rep_occ.submission.problem if rep_occ and rep_occ.submission else None
            cat_name = fp.category.name if fp.category_id else "Recurring Mistake"
            item, _ = RevisionItem.objects.get_or_create(
                user=user,
                item_key=key,
                defaults={
                    "trigger_type": RevisionItem.TriggerType.RECURRING_MISTAKE,
                    "title": f"{cat_name}: {fp.title}",
                    "reason": (
                        f"{fp.lifecycle_status.replace('_', ' ').capitalize()} mistake pattern seen "
                        f"{fp.occurrence_count}x across {fp.distinct_problem_count} problem(s). "
                        f"Aim for a clean, bug-free solve without hitting this trap."
                    ),
                    "problem": rep_problem,
                    "fingerprint": fp,
                    "status": RevisionItem.Status.DUE,
                    "interval_days": 1,
                    "ease_factor": DEFAULT_EASE,
                    "repetition_count": 0,
                    "next_due_at": now,
                },
            )
            existing_by_key[key] = item

        # Trigger 3: Decaying weak concepts (not practiced in > 21 days with proficiency < 70)
        decay_cutoff = now - timedelta(days=CONCEPT_DECAY_DAYS)
        masteries = list(
            UserConceptMastery.objects.filter(
                user=user,
                proficiency_score__lt=CONCEPT_WEAK_THRESHOLD,
                attempts_count__gt=0,
                last_practiced_at__lt=decay_cutoff,
            ).select_related("concept")
        )
        for mastery in masteries:
            key = f"concept:{mastery.concept.slug}"
            existing_item = existing_by_key.get(key)
            if existing_item is not None:
                if existing_item.status == RevisionItem.Status.MASTERED:
                    existing_item.status = RevisionItem.Status.DUE
                    existing_item.interval_days = 1
                    existing_item.repetition_count = 0
                    existing_item.next_due_at = now
                    existing_item.reason = (
                        f"Re-opened after mastery: concept decayed to "
                        f"{round(mastery.proficiency_score)}% proficiency with no practice in "
                        f"> {CONCEPT_DECAY_DAYS} days."
                    )
                    existing_item.save(
                        update_fields=[
                            "status",
                            "interval_days",
                            "repetition_count",
                            "next_due_at",
                            "reason",
                            "updated_at",
                        ]
                    )
                continue
            days_idle = max(1, (now - mastery.last_practiced_at).days)
            item, _ = RevisionItem.objects.get_or_create(
                user=user,
                item_key=key,
                defaults={
                    "trigger_type": RevisionItem.TriggerType.DECAYING_CONCEPT,
                    "title": f"Refresh: {mastery.concept.name}",
                    "reason": (
                        f"Not practiced in {days_idle} day(s) with {round(mastery.proficiency_score)}% "
                        f"proficiency — solve one targeted problem to prevent retention decay."
                    ),
                    "concept": mastery.concept,
                    "status": RevisionItem.Status.DUE,
                    "interval_days": 1,
                    "ease_factor": DEFAULT_EASE,
                    "repetition_count": 0,
                    "next_due_at": now,
                },
            )
            existing_by_key[key] = item

    return list(
        RevisionItem.objects.filter(user=user)
        .select_related("problem", "fingerprint", "concept")
        .order_by("next_due_at", "id")
    )


def apply_review_outcome(item: RevisionItem, outcome: str) -> RevisionItem:
    """
    Apply an SM-2-inspired spaced repetition review update to `item`.
    Explicitly rejects unsupported outcome strings rather than silently treating them as failures.
    """
    valid_outcomes = {
        RevisionItem.ReviewOutcome.CLEAN,
        RevisionItem.ReviewOutcome.HINT,
        RevisionItem.ReviewOutcome.FAILED,
    }
    if outcome not in valid_outcomes:
        raise ValueError(
            f"Unsupported review outcome {outcome!r}. Expected one of {sorted(valid_outcomes)}."
        )

    now = timezone.now()
    ease = float(item.ease_factor or DEFAULT_EASE)
    interval = max(1, int(item.interval_days or 1))
    reps = int(item.repetition_count or 0)

    if outcome == RevisionItem.ReviewOutcome.CLEAN:
        if reps < len(INITIAL_INTERVALS):
            next_interval = INITIAL_INTERVALS[reps]
        else:
            next_interval = max(interval + 1, round(interval * ease))
        reps += 1
        ease = min(MAX_EASE, round(ease + 0.1, 2))
        next_status = (
            RevisionItem.Status.MASTERED
            if next_interval >= MASTERED_INTERVAL_DAYS and reps >= len(INITIAL_INTERVALS)
            else RevisionItem.Status.SCHEDULED
        )
    elif outcome == RevisionItem.ReviewOutcome.HINT:
        next_interval = max(1, round(interval * 1.2))
        next_status = RevisionItem.Status.SCHEDULED
    else:
        # Repeated same mistake / failed -> reset interval to 1 day & lower ease
        next_interval = 1
        ease = max(MIN_EASE, round(ease - 0.2, 2))
        reps = 0
        next_status = RevisionItem.Status.DUE
        if item.fingerprint_id:
            fp = item.fingerprint
            if fp and fp.lifecycle_status in {
                MistakeFingerprint.LifecycleStatus.RESOLVED,
                MistakeFingerprint.LifecycleStatus.IMPROVING,
            }:
                fp.manual_revision_marked = True
                fp.save(update_fields=["manual_revision_marked", "updated_at"])
                recompute_fingerprint_lifecycle(fp, now=now)

    item.interval_days = next_interval
    item.ease_factor = ease
    item.repetition_count = reps
    item.last_reviewed_at = now
    item.last_outcome = outcome
    item.next_due_at = (
        now
        if outcome == RevisionItem.ReviewOutcome.FAILED
        else now + timedelta(days=next_interval)
    )
    item.status = next_status
    item.save(
        update_fields=[
            "interval_days",
            "ease_factor",
            "repetition_count",
            "last_reviewed_at",
            "last_outcome",
            "next_due_at",
            "status",
            "updated_at",
        ]
    )
    return item


def snooze_revision_item(item: RevisionItem, days: int = 2) -> RevisionItem:
    """Defer a revision item by `days` (1..14) without altering its ease factor."""
    clamped = max(1, min(14, int(days)))
    item.status = RevisionItem.Status.SNOOZED
    item.next_due_at = timezone.now() + timedelta(days=clamped)
    item.save(update_fields=["status", "next_due_at", "updated_at"])
    return item
