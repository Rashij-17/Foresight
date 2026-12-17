"""Platform synchronization orchestration services."""

from datetime import datetime, timezone
from typing import Optional

from django.db import transaction

from submissions.services import ingest_submission, recompute_attempt_sequences, upsert_problem

from .adapters.base import PlatformAdapterError
from .adapters.codeforces import CodeforcesAdapter
from .crypto import decrypt_secret
from .models import PlatformAccount, Problem


def sync_codeforces_account(
    account: PlatformAccount,
    *,
    count: int = 100,
    include_sources: bool = False,
    adapter: Optional[CodeforcesAdapter] = None,
) -> dict:
    """
    Sync user.info, user.rating, and user.status for a Codeforces PlatformAccount.

    Only uses includeSources=true when explicitly requested AND the user has
    stored encrypted API credentials with include_sources_consent=True.
    """
    if account.platform != "codeforces":
        raise PlatformAdapterError("Only Codeforces accounts support automated API sync.")

    cf = adapter or CodeforcesAdapter()
    account.sync_status = PlatformAccount.SyncStatus.SYNCING
    account.last_error = ""
    account.save(update_fields=["sync_status", "last_error", "updated_at"])

    use_sources = bool(
        include_sources and account.include_sources_consent and account.has_api_credentials
    )
    api_key = decrypt_secret(account.encrypted_api_key) if use_sources else ""
    api_secret = decrypt_secret(account.encrypted_api_secret) if use_sources else ""

    try:
        profile = cf.fetch_profile(account.handle)
        rating_history = cf.fetch_rating_history(account.handle)
        submissions = cf.fetch_submissions(
            account.handle,
            start=1,
            count=count,
            include_sources=use_sources,
            api_key=api_key,
            api_secret=api_secret,
        )
    except Exception as exc:
        account.sync_status = PlatformAccount.SyncStatus.ERROR
        account.last_error = str(exc)
        account.save(update_fields=["sync_status", "last_error", "updated_at"])
        raise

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
