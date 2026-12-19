"""Shared ingestion, deduplication, and attempt-sequence tracking services."""

import csv
import io
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

from django.db import transaction
from django.utils.dateparse import parse_datetime

from platforms.adapters.codeforces import normalize_language, normalize_verdict
from platforms.models import PlatformAccount, Problem
from platforms.url_parser import parse_problem_url

from .models import MAX_SOURCE_CODE_BYTES, Submission, compute_source_sha256


@dataclass(frozen=True)
class IngestResult:
    submission: Optional[Submission]
    created: bool
    duplicate: bool
    source_attached: bool = False


def validate_source_code_size(source_code: Optional[str]) -> Optional[str]:
    """Validate untrusted source text size without executing or compiling."""
    if source_code is None:
        return None
    if not isinstance(source_code, str):
        raise ValueError("Source code must be UTF-8 text.")
    encoded = source_code.encode("utf-8")
    if len(encoded) > MAX_SOURCE_CODE_BYTES:
        raise ValueError(
            f"Source code exceeds maximum allowed size of {MAX_SOURCE_CODE_BYTES // 1024} KB."
        )
    return source_code if source_code.strip() else None


def upsert_problem(
    *,
    platform: str,
    external_id: str,
    title: str,
    canonical_url: str = "",
    difficulty_label: str = "",
    difficulty_numeric: Optional[int] = None,
    constraints_summary: str = "",
    raw_tags: Optional[list[str]] = None,
    solved_count: Optional[int] = None,
) -> Problem:
    """Create or enrich a canonical Problem record."""
    clean_ext = (external_id or "").strip()
    clean_title = (title or clean_ext or "Untitled Problem").strip()
    tags = [str(t).strip() for t in (raw_tags or []) if str(t).strip()]

    if clean_ext:
        problem, created = Problem.objects.get_or_create(
            platform=platform,
            external_id=clean_ext,
            defaults={
                "title": clean_title,
                "canonical_url": canonical_url,
                "difficulty_label": difficulty_label,
                "difficulty_numeric": difficulty_numeric,
                "constraints_summary": constraints_summary,
                "raw_tags": tags,
                "solved_count": solved_count,
            },
        )
        if not created:
            changed = False
            if clean_title and problem.title != clean_title and problem.title.startswith("Codeforces "):
                problem.title = clean_title
                changed = True
            if canonical_url and not problem.canonical_url:
                problem.canonical_url = canonical_url
                changed = True
            if difficulty_label and not problem.difficulty_label:
                problem.difficulty_label = difficulty_label
                changed = True
            if difficulty_numeric is not None and problem.difficulty_numeric is None:
                problem.difficulty_numeric = difficulty_numeric
                changed = True
            if constraints_summary and not problem.constraints_summary:
                problem.constraints_summary = constraints_summary
                changed = True
            if tags and not problem.raw_tags:
                problem.raw_tags = tags
                changed = True
            if solved_count is not None and problem.solved_count != solved_count:
                problem.solved_count = solved_count
                changed = True
            if changed:
                problem.save()
        return problem

    problem = Problem.objects.filter(platform=platform, title__iexact=clean_title).first()
    if problem:
        return problem
    return Problem.objects.create(
        platform=platform,
        external_id="",
        title=clean_title,
        canonical_url=canonical_url,
        difficulty_label=difficulty_label,
        difficulty_numeric=difficulty_numeric,
        constraints_summary=constraints_summary,
        raw_tags=tags,
        solved_count=solved_count,
    )


def recompute_attempt_sequences(user_id: int, problem_id: int) -> None:
    """Assign 1-based chronological attempt_sequence for a user's attempts on one problem."""
    qs = list(
        Submission.objects.filter(user_id=user_id, problem_id=problem_id)
        .order_by("submitted_at", "id")
        .only("id", "attempt_sequence")
    )
    to_update: list[Submission] = []
    for idx, sub in enumerate(qs, start=1):
        if sub.attempt_sequence != idx:
            sub.attempt_sequence = idx
            to_update.append(sub)
    if to_update:
        Submission.objects.bulk_update(to_update, ["attempt_sequence"])


def _normalize_optional_int(value) -> Optional[int]:
    if value is None or value == "":
        return None
    return int(value)


def _normalize_verdict_choice(raw_verdict: str) -> str:
    clean = (raw_verdict or "").strip().upper()
    if clean in Submission.Verdict.values:
        return clean
    return normalize_verdict(clean)


def _normalize_language_choice(raw_language: str) -> str:
    clean = (raw_language or "").strip().lower()
    if clean in Submission.Language.values:
        return clean
    return normalize_language(clean)


def ingest_submission(
    *,
    user,
    problem: Problem,
    platform: str,
    import_source: str,
    language: str,
    verdict: str,
    submitted_at: datetime,
    external_submission_id: str = "",
    client_submission_uuid: str = "",
    platform_account: Optional[PlatformAccount] = None,
    raw_language: str = "",
    raw_verdict: str = "",
    passed_test_count: Optional[int] = None,
    runtime_ms: Optional[int] = None,
    memory_kb: Optional[int] = None,
    source_code: Optional[str] = None,
    is_contest_submission: bool = False,
    recompute_sequence: bool = True,
) -> IngestResult:
    """
    Persist a normalized submission safely with deduplication and NULL-vs-0 fidelity.
    """
    clean_ext_sub = (external_submission_id or "").strip()
    clean_client_uuid = (client_submission_uuid or "").strip()
    clean_code = validate_source_code_size(source_code)
    code_hash = compute_source_sha256(clean_code)
    norm_lang = _normalize_language_choice(language)
    norm_verdict = _normalize_verdict_choice(verdict)

    if submitted_at.tzinfo is None:
        submitted_at = submitted_at.replace(tzinfo=timezone.utc)

    with transaction.atomic():
        if clean_client_uuid:
            existing_uuid = Submission.objects.filter(
                user=user,
                client_submission_uuid=clean_client_uuid,
            ).first()
            if existing_uuid:
                return IngestResult(submission=existing_uuid, created=False, duplicate=True)

        if clean_ext_sub:
            existing = Submission.objects.filter(
                user=user,
                platform=platform,
                external_submission_id=clean_ext_sub,
            ).first()
            if existing:
                if clean_code and not existing.source_code:
                    existing.source_code = clean_code
                    existing.source_code_sha256 = code_hash
                    existing.analysis_status = Submission.AnalysisStatus.PENDING
                    existing.save(
                        update_fields=["source_code", "source_code_sha256", "analysis_status"]
                    )
                    return IngestResult(
                        submission=existing,
                        created=False,
                        duplicate=True,
                        source_attached=True,
                    )
                return IngestResult(submission=existing, created=False, duplicate=True)
        elif code_hash:
            existing_hash = Submission.objects.filter(
                user=user,
                problem=problem,
                verdict=norm_verdict,
                source_code_sha256=code_hash,
                submitted_at=submitted_at,
            ).first()
            if existing_hash:
                return IngestResult(submission=existing_hash, created=False, duplicate=True)
        else:
            existing_meta = Submission.objects.filter(
                user=user,
                problem=problem,
                verdict=norm_verdict,
                language=norm_lang,
                submitted_at=submitted_at,
                source_code_sha256="",
            ).first()
            if existing_meta:
                return IngestResult(submission=existing_meta, created=False, duplicate=True)

        submission = Submission.objects.create(
            user=user,
            problem=problem,
            platform_account=platform_account,
            platform=platform,
            external_submission_id=clean_ext_sub,
            client_submission_uuid=clean_client_uuid,
            import_source=import_source,
            raw_language=raw_language or language,
            language=norm_lang,
            raw_verdict=raw_verdict or verdict,
            verdict=norm_verdict,
            passed_test_count=passed_test_count,
            runtime_ms=runtime_ms,
            memory_kb=memory_kb,
            is_contest_submission=is_contest_submission,
            source_code=clean_code,
            source_code_sha256=code_hash,
            analysis_status=(
                Submission.AnalysisStatus.PENDING
                if clean_code
                else Submission.AnalysisStatus.METADATA_ONLY
            ),
            submitted_at=submitted_at,
        )

        if recompute_sequence:
            recompute_attempt_sequences(user.id, problem.id)
            submission.refresh_from_db(fields=["attempt_sequence"])

    return IngestResult(submission=submission, created=True, duplicate=False)


def _parse_datetime_safe(raw: Optional[str]) -> datetime:
    if not raw or not str(raw).strip():
        return datetime.now(tz=timezone.utc)
    dt = parse_datetime(str(raw).strip())
    if dt is None:
        raise ValueError(f"Invalid ISO datetime '{raw}'.")
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _parse_difficulty_numeric(raw_diff: str | int | None) -> tuple[str, Optional[int]]:
    if raw_diff is None or raw_diff == "":
        return "", None
    if isinstance(raw_diff, int):
        return str(raw_diff), raw_diff
    clean = str(raw_diff).strip()
    if clean.isdigit():
        return clean, int(clean)
    low = clean.lower()
    band_map = {"easy": 1000, "medium": 1500, "hard": 2000}
    return clean, band_map.get(low)


def ingest_structured_rows(
    *,
    user,
    rows: list[dict],
    import_source: str,
) -> dict:
    """Ingest a list of normalized/semi-structured submission dicts (CSV or JSON)."""
    created_ids: list[int] = []
    skipped_duplicates = 0
    errors: list[dict] = []
    affected_problems: set[int] = set()

    for idx, row in enumerate(rows, start=1):
        try:
            if not isinstance(row, dict):
                raise ValueError("Row must be an object.")
            problem_url = str(row.get("problem_url") or row.get("canonical_url") or "").strip()[:500]
            parsed = parse_problem_url(problem_url) if problem_url else None

            platform = (
                str(row.get("platform") or (parsed.platform if parsed else "other")).strip().lower()
            )
            if platform not in dict(Problem._meta.get_field("platform").choices):
                platform = "other"

            ext_prob_id = str(
                row.get("problem_id")
                or row.get("external_id")
                or (parsed.external_id if parsed else "")
            ).strip()[:128]
            title = str(
                row.get("problem_title")
                or row.get("title")
                or (parsed.title_hint if parsed else "")
                or ext_prob_id
                or "Untitled Problem"
            ).strip()[:255]
            raw_tags_val = row.get("tags") or row.get("raw_tags") or []
            if isinstance(raw_tags_val, str):
                tags = [t.strip()[:64] for t in raw_tags_val.replace(";", ",").split(",") if t.strip()][:30]
            elif isinstance(raw_tags_val, list):
                tags = [str(t).strip()[:64] for t in raw_tags_val if str(t).strip()][:30]
            else:
                tags = []

            passed_tests = _normalize_optional_int(row.get("passed_test_count"))
            runtime_ms = _normalize_optional_int(row.get("runtime_ms"))
            memory_kb = _normalize_optional_int(row.get("memory_kb"))
            for field_name, val in (
                ("passed_test_count", passed_tests),
                ("runtime_ms", runtime_ms),
                ("memory_kb", memory_kb),
            ):
                if val is not None and val < 0:
                    raise ValueError(f"{field_name} must be non-negative.")

            source_code_val = row.get("source_code")
            if source_code_val is not None and not isinstance(source_code_val, str):
                raise ValueError("source_code must be a string.")

            ext_sub_id = str(row.get("external_submission_id") or "").strip()[:128]

            diff_label, diff_num = _parse_difficulty_numeric(
                row.get("difficulty_numeric") or row.get("difficulty")
            )
            problem = upsert_problem(
                platform=platform,
                external_id=ext_prob_id,
                title=title,
                canonical_url=parsed.canonical_url if parsed else problem_url,
                difficulty_label=diff_label,
                difficulty_numeric=diff_num,
                raw_tags=tags,
            )

            res = ingest_submission(
                user=user,
                problem=problem,
                platform=platform,
                import_source=import_source,
                language=str(row.get("language") or "cpp")[:64],
                verdict=str(row.get("verdict") or "UNKNOWN")[:64],
                submitted_at=_parse_datetime_safe(row.get("submitted_at")),
                external_submission_id=ext_sub_id,
                passed_test_count=passed_tests,
                runtime_ms=runtime_ms,
                memory_kb=memory_kb,
                source_code=source_code_val,
                is_contest_submission=str(row.get("is_contest_submission", "")).lower()
                in {"1", "true", "yes"},
                recompute_sequence=False,
            )
            if res.created and res.submission:
                created_ids.append(res.submission.id)
                affected_problems.add(problem.id)
            elif res.duplicate:
                skipped_duplicates += 1
        except Exception as exc:
            errors.append({"row": idx, "error": str(exc)})

    for prob_id in affected_problems:
        recompute_attempt_sequences(user.id, prob_id)

    return {
        "created_count": len(created_ids),
        "skipped_duplicates": skipped_duplicates,
        "error_count": len(errors),
        "errors": errors,
        "created_submission_ids": created_ids,
    }


def parse_csv_to_rows(csv_text: str) -> list[dict]:
    """Parse UTF-8 CSV content into row dicts for batch ingestion."""
    reader = csv.DictReader(io.StringIO(csv_text))
    if not reader.fieldnames:
        raise ValueError("CSV file is empty or missing a header row.")
    return [dict(row) for row in reader]
