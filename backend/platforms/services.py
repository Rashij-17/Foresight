"""Platform synchronization orchestration services."""

import re
from datetime import datetime, timedelta, timezone
from typing import Optional

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.db import transaction
from django.db.models import Q

from submissions.services import ingest_submission, recompute_attempt_sequences, upsert_problem

from .adapters.base import PlatformAdapterError
from .adapters.codeforces import CodeforcesAdapter
from .crypto import decrypt_secret
from .models import PlatformAccount, Problem

_SENSITIVE_QUERY_RE = re.compile(
    r"(apiKey|apiSig|api_key|api_secret|secret|token)=([^&\s]+)",
    re.IGNORECASE,
)


class SyncAlreadyInProgressError(PlatformAdapterError):
    """Raised when a sync is already actively running for the given account."""


def _sanitize_error_message(message: str, secrets: tuple[str, ...] = ()) -> str:
    """Redact any credentials, signatures, or query secrets from persisted error text."""
    clean = _SENSITIVE_QUERY_RE.sub(r"\1=[REDACTED]", message or "")
    for secret in secrets:
        if secret:
            clean = clean.replace(secret, "[REDACTED]")
    return clean[:500]


def sync_codeforces_account(
    account: PlatformAccount,
    *,
    count: int = 100,
    include_sources: bool = False,
    adapter: Optional[CodeforcesAdapter] = None,
) -> dict:
    """
    Sync user.info, user.rating, and user.status for a Codeforces PlatformAccount.

    Protected against duplicate concurrent syncs via an atomic DB lease lock,
    recovers automatically from stale locks left by crashed workers, and bounds
    request count and wall-clock time for free-tier hosting reliability.
    """
    if account.platform != "codeforces":
        raise PlatformAdapterError("Only Codeforces accounts support automated API sync.")

    max_count = int(getattr(settings, "CF_MAX_SYNC_COUNT", 100))
    safe_count = max(1, min(int(count), max_count))
    stale_seconds = int(getattr(settings, "CF_SYNC_LOCK_STALE_SECONDS", 120))
    now = datetime.now(tz=timezone.utc)
    stale_cutoff = now - timedelta(seconds=stale_seconds)

    # Atomic conditional lease claim prevents duplicate concurrent syncs.
    claimed = (
        PlatformAccount.objects.filter(pk=account.pk)
        .filter(
            ~Q(sync_status=PlatformAccount.SyncStatus.SYNCING)
            | Q(updated_at__lt=stale_cutoff)
        )
        .update(
            sync_status=PlatformAccount.SyncStatus.SYNCING,
            last_error="",
            updated_at=now,
        )
    )
    if claimed == 0:
        raise SyncAlreadyInProgressError(
            "A synchronization is already in progress for this Codeforces account. Please wait a moment."
        )
    account.refresh_from_db(fields=["sync_status", "last_error", "updated_at"])

    cf = adapter or CodeforcesAdapter(
        timeout_seconds=float(getattr(settings, "CF_SYNC_TIMEOUT_SECONDS", 10)),
        max_attempts=2,
        budget_seconds=float(getattr(settings, "CF_SYNC_BUDGET_SECONDS", 45)),
    )
    if hasattr(cf, "start_budget"):
        cf.start_budget(float(getattr(settings, "CF_SYNC_BUDGET_SECONDS", 45)))

    use_sources = bool(
        include_sources and account.include_sources_consent and account.has_api_credentials
    )
    api_key = ""
    api_secret = ""

    try:
        if use_sources:
            try:
                api_key = decrypt_secret(account.encrypted_api_key)
                api_secret = decrypt_secret(account.encrypted_api_secret)
            except (ImproperlyConfigured, ValueError) as exc:
                safe_msg = "Stored Codeforces API credentials could not be decrypted. Please re-enter them or check server encryption configuration."
                raise PlatformAdapterError(safe_msg) from exc

        profile = cf.fetch_profile(account.handle)
        rating_history = cf.fetch_rating_history(account.handle)
        submissions = cf.fetch_submissions(
            account.handle,
            start=1,
            count=safe_count,
            include_sources=use_sources,
            api_key=api_key,
            api_secret=api_secret,
        )
    except PlatformAdapterError as exc:
        safe_msg = _sanitize_error_message(str(exc), (api_key, api_secret))
        account.sync_status = PlatformAccount.SyncStatus.ERROR
        account.last_error = safe_msg
        account.save(update_fields=["sync_status", "last_error", "updated_at"])
        raise PlatformAdapterError(safe_msg) from None
    except Exception:
        safe_msg = "Codeforces synchronization failed unexpectedly."
        account.sync_status = PlatformAccount.SyncStatus.ERROR
        account.last_error = safe_msg
        account.save(update_fields=["sync_status", "last_error", "updated_at"])
        raise PlatformAdapterError(safe_msg) from None

    created_count = 0
    skipped_duplicates = 0
    sources_attached = 0
    affected_problems: set[int] = set()
    latest_ext_id = account.last_synced_submission_id

    with transaction.atomic():
        for item in submissions:
            problem = upsert_problem(
                platform="codeforces",
                external_id=item.problem.external_id,
                title=item.problem.title,
                canonical_url=item.problem.canonical_url,
                difficulty_label=item.problem.difficulty_label,
                difficulty_numeric=item.problem.difficulty_numeric,
                raw_tags=item.problem.raw_tags,
            )
            res = ingest_submission(
                user=account.user,
                problem=problem,
                platform="codeforces",
                import_source="codeforces_api",
                language=item.language,
                verdict=item.verdict,
                submitted_at=item.submitted_at,
                external_submission_id=item.external_submission_id,
                platform_account=account,
                raw_language=item.raw_language,
                raw_verdict=item.raw_verdict,
                passed_test_count=item.passed_test_count,
                runtime_ms=item.runtime_ms,
                memory_kb=item.memory_kb,
                source_code=item.source_code,
                is_contest_submission=item.is_contest_submission,
                recompute_sequence=False,
            )
            if res.created:
                created_count += 1
                affected_problems.add(problem.id)
            elif res.duplicate:
                skipped_duplicates += 1
                if res.source_attached:
                    sources_attached += 1

        for prob_id in affected_problems:
            recompute_attempt_sequences(account.user_id, prob_id)

        if submissions and submissions[0].external_submission_id:
            latest_ext_id = submissions[0].external_submission_id

        account.profile_metadata = {
            "rating": profile.rating,
            "max_rating": profile.max_rating,
            "rank": profile.rank,
        }
        account.rating_history = rating_history
        account.last_synced_submission_id = latest_ext_id
        account.last_synced_at = datetime.now(tz=timezone.utc)
        account.sync_status = PlatformAccount.SyncStatus.SYNCED
        account.last_error = ""
        account.save()

    return {
        "handle": account.handle,
        "fetched_count": len(submissions),
        "created_count": created_count,
        "skipped_duplicates": skipped_duplicates,
        "sources_attached": sources_attached,
        "rating_entries": len(rating_history),
        "used_include_sources": use_sources,
    }


def sync_codeforces_problemset(
    *,
    adapter: Optional[CodeforcesAdapter] = None,
    limit: Optional[int] = None,
) -> dict:
    """Sync public problem catalog from Codeforces problemset.problems."""
    cf = adapter or CodeforcesAdapter()
    problems = cf.fetch_problems()
    if limit is not None:
        problems = problems[:limit]

    upserted = 0
    with transaction.atomic():
        for item in problems:
            upsert_problem(
                platform="codeforces",
                external_id=item.external_id,
                title=item.title,
                canonical_url=item.canonical_url,
                difficulty_label=item.difficulty_label,
                difficulty_numeric=item.difficulty_numeric,
                raw_tags=item.raw_tags,
                solved_count=item.solved_count,
            )
            upserted += 1

    return {"catalog_synced_count": upserted, "total_problems": Problem.objects.count()}
