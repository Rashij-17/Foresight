"""Authorized, idempotent LeetCode historical progress import & public recent-AC sync.

Security & privacy guarantees:
- Never collects, accepts, stores, or transmits LeetCode passwords, session cookies,
  or CSRF tokens.
- Never fabricates missing timestamps, attempt counts, verdicts, or difficulty values.
- Uses bulk DB operations and idempotent constraints so 1,000+ problems import quickly
  without creating duplicate rows across repeated imports.
"""

from __future__ import annotations

import csv
import io
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional

import requests
from django.db import transaction
from django.utils.dateparse import parse_date, parse_datetime

from knowledge.estimator import recompute_user_knowledge_map
from knowledge.taxonomy import (
    bulk_sync_problem_concepts,
    ensure_concepts_seeded,
    normalize_tags_to_concept_slugs,
    normalize_tags_to_topic_labels,
)
from submissions.models import HistoricalProblemProgress, Submission
from submissions.services import ingest_submission, recompute_attempt_sequences

from .adapters.base import PlatformAdapterError
from .adapters.codeforces import normalize_language
from .models import PlatformAccount, PlatformChoice, Problem
from .url_parser import parse_problem_url

MAX_HISTORY_IMPORT_ROWS = 5000
MAX_HISTORY_JSON_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_HISTORY_CSV_BYTES = 5 * 1024 * 1024  # 5 MB
LEETCODE_GRAPHQL_URL = "https://leetcode.com/graphql"

_LC_SLUG_RE = re.compile(r"leetcode\.com/problems/([a-z0-9-]+)", re.IGNORECASE)
_SAFE_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,127}$")
_SAFE_HTTP_URL_RE = re.compile(r"^https?://[^\s<>\"']+$", re.IGNORECASE)

_DIFFICULTY_NUMERIC_MAP = {
    "easy": 1000,
    "medium": 1500,
    "hard": 2000,
    "1": 1000,
    "2": 1500,
    "3": 2000,
}

_LC_VERDICT_MAP = {
    "ac": "AC",
    "accepted": "AC",
    "ok": "AC",
    "wa": "WA",
    "wrong answer": "WA",
    "wrong_answer": "WA",
    "tle": "TLE",
    "time limit exceeded": "TLE",
    "time_limit_exceeded": "TLE",
    "mle": "MLE",
    "memory limit exceeded": "MLE",
    "memory_limit_exceeded": "MLE",
    "re": "RE",
    "runtime error": "RE",
    "runtime_error": "RE",
    "ce": "CE",
    "compile error": "CE",
    "compilation error": "CE",
    "compilation_error": "CE",
    "output limit exceeded": "WA",
    "partial": "PARTIAL",
}


@dataclass
class NormalizedHistoryEntry:
    external_id: str
    numeric_id: str
    title: str
    canonical_url: str
    difficulty_label: str
    difficulty_numeric: Optional[int]
    raw_tags: list[str]
    solved: bool
    status: str  # "solved" | "attempted" | "unknown"
    solved_at: Optional[datetime]
    attempt_count: Optional[int]
    language: str
    raw_language: str
    verdict: str  # normalized verdict or ""
    raw_verdict: str
    external_submission_id: str
    runtime_ms: Optional[int]
    memory_kb: Optional[int]
    passed_test_count: Optional[int]
    is_detailed_submission: bool
    metadata: dict[str, Any] = field(default_factory=dict)


def _slug_to_title(slug: str) -> str:
    return " ".join(part.capitalize() for part in slug.split("-") if part)


def _parse_optional_datetime(raw: Any) -> Optional[datetime]:
    """Parse ISO string or Unix timestamp safely. Returns None if missing/absent."""
    if raw is None or raw == "":
        return None
    if isinstance(raw, (int, float)):
        ts = float(raw)
        if ts <= 0:
            return None
        # Handle millisecond epoch timestamps cleanly
        if ts > 1_000_000_000_000:
            ts = ts / 1000.0
        try:
            return datetime.fromtimestamp(ts, tz=timezone.utc)
        except (OSError, OverflowError, ValueError):
            return None

    text = str(raw).strip()
    if not text:
        return None
    if text.isdigit():
        return _parse_optional_datetime(int(text))

    dt = parse_datetime(text)
    if dt is not None:
        return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)

    d = parse_date(text)
    if d is not None:
        return datetime(d.year, d.month, d.day, tzinfo=timezone.utc)

    raise ValueError(f"Invalid date/timestamp '{text}'.")


def _parse_optional_positive_int(raw: Any, *, allow_zero: bool = False) -> Optional[int]:
    if raw is None or raw == "":
        return None
    if isinstance(raw, bool):
        raise ValueError("Expected an integer, got boolean.")
    if isinstance(raw, float) and raw.is_integer():
        val = int(raw)
    else:
        text = str(raw).strip()
        if not text:
            return None
        val = int(float(text)) if "." in text and text.replace(".", "", 1).isdigit() else int(text)
    min_val = 0 if allow_zero else 1
    if val < min_val:
        raise ValueError(f"Value must be >= {min_val}.")
    return val


def _parse_difficulty(raw: Any) -> tuple[str, Optional[int]]:
    if raw is None or raw == "":
        return "", None
    if isinstance(raw, dict):
        raw = raw.get("level") or raw.get("name") or ""
    if isinstance(raw, int):
        if raw in (1, 2, 3):
            label = {1: "Easy", 2: "Medium", 3: "Hard"}[raw]
            return label, _DIFFICULTY_NUMERIC_MAP[str(raw)]
        return str(raw), raw if raw > 0 else None

    clean = str(raw).strip()
    if not clean:
        return "", None
    low = clean.lower()
    if low in _DIFFICULTY_NUMERIC_MAP:
        label = {"1": "Easy", "2": "Medium", "3": "Hard"}.get(low, clean.capitalize())
        return label, _DIFFICULTY_NUMERIC_MAP[low]
    if clean.isdigit():
        num = int(clean)
        return clean, num if num > 0 else None
    return clean, None


def _extract_tags(raw: Any) -> list[str]:
    if not raw:
        return []
    out: list[str] = []
    seen: set[str] = set()
    if isinstance(raw, str):
        parts = re.split(r"[,;|]", raw)
        items = [p.strip() for p in parts if p.strip()]
    elif isinstance(raw, list):
        items = []
        for entry in raw:
            if isinstance(entry, dict):
                val = entry.get("name") or entry.get("slug") or ""
                if val:
                    items.append(str(val).strip())
            elif entry is not None:
                val = str(entry).strip()
                if val:
                    items.append(val)
    else:
        return []

    for tag in items[:30]:
        clean = tag[:64]
        key = clean.lower()
        if clean and key not in seen:
            seen.add(key)
            out.append(clean)
    return out


def _normalize_slug(raw_slug: str, problem_url: str, fallback_id: str) -> str:
    slug = (raw_slug or "").strip().lower().strip("/")
    if slug.startswith("problems/"):
        slug = slug[len("problems/"):].split("/", 1)[0]
    if slug and _SAFE_SLUG_RE.match(slug):
        return slug

    if problem_url:
        m = _LC_SLUG_RE.search(problem_url)
        if m:
            return m.group(1).lower()

    fb = (fallback_id or "").strip().lower()
    if fb and _SAFE_SLUG_RE.match(fb):
        return fb
    return ""


def _parse_solved_status(row: dict[str, Any], norm_verdict: str) -> tuple[bool, str]:
    raw_solved = row.get("solved")
    if isinstance(raw_solved, bool):
        return (True, HistoricalProblemProgress.Status.SOLVED) if raw_solved else (
            False,
            HistoricalProblemProgress.Status.ATTEMPTED,
        )

    raw_status = str(
        row.get("status") or row.get("solved_status") or row.get("question_status") or ""
    ).strip().lower()
    if raw_status in {"ac", "accepted", "solved", "done", "true", "1", "yes"}:
        return True, HistoricalProblemProgress.Status.SOLVED
    if raw_status in {"notac", "not_ac", "attempted", "tried", "wrong", "wa", "failed", "false", "0"}:
        return False, HistoricalProblemProgress.Status.ATTEMPTED
    if norm_verdict == "AC":
        return True, HistoricalProblemProgress.Status.SOLVED
    if norm_verdict and norm_verdict != "UNKNOWN":
        return False, HistoricalProblemProgress.Status.ATTEMPTED
    if raw_status == "":
        # Default for solved-problem export rows that omit explicit status
        return True, HistoricalProblemProgress.Status.SOLVED
    return False, HistoricalProblemProgress.Status.UNKNOWN


def _normalize_history_row(raw_row: Any) -> NormalizedHistoryEntry:
    if not isinstance(raw_row, dict):
        raise ValueError("Each record must be a JSON object or CSV row.")

    # Unwrap LeetCode `/api/problems/all/` `stat_status_pairs` item cleanly.
    if isinstance(raw_row.get("stat"), dict):
        stat = raw_row["stat"]
        row = {
            **raw_row,
            "numeric_id": stat.get("frontend_question_id") or stat.get("question_id") or "",
            "slug": stat.get("question__title_slug") or "",
            "title": stat.get("question__title") or "",
            "difficulty": raw_row.get("difficulty"),
            "status": raw_row.get("status") or "",
            "attempts": stat.get("total_submitted") if raw_row.get("include_attempts") else None,
        }
    else:
        row = raw_row

    problem_url = str(
        row.get("problem_url") or row.get("url") or row.get("canonical_url") or row.get("link") or ""
    ).strip()[:500]
    if problem_url and not _SAFE_HTTP_URL_RE.match(problem_url):
        raise ValueError(f"Invalid problem URL '{problem_url}'.")

    parsed_url = parse_problem_url(problem_url) if problem_url else None
    raw_numeric_id = str(
        row.get("numeric_id")
        or row.get("frontend_id")
        or row.get("questionFrontendId")
        or row.get("frontend_question_id")
        or ""
    ).strip()[:32]
    raw_problem_id = str(row.get("problem_id") or row.get("external_id") or "").strip()[:128]
    raw_slug = str(
        row.get("slug") or row.get("titleSlug") or row.get("title_slug") or ""
    ).strip()

    # If caller put a numeric LeetCode question ID into problem_id alongside a slug, preserve both.
    if raw_problem_id.isdigit() and not raw_numeric_id:
        raw_numeric_id = raw_problem_id

    slug = _normalize_slug(raw_slug, problem_url, raw_problem_id)
    if not slug and not raw_problem_id and not parsed_url:
        raise ValueError("Missing problem identifier (slug, problem_id, or LeetCode problem URL).")

    ext_id = slug or raw_problem_id or (parsed_url.external_id if parsed_url else "")
    title = str(
        row.get("title")
        or row.get("problem_title")
        or row.get("name")
        or (parsed_url.title_hint if parsed_url else "")
        or (_slug_to_title(slug) if slug else ext_id)
    ).strip()[:255]
    if not title:
        raise ValueError("Missing problem title.")

    canonical_url = (
        f"https://leetcode.com/problems/{slug}/"
        if slug
        else (parsed_url.canonical_url if parsed_url and parsed_url.canonical_url else problem_url)
    )

    diff_label, diff_num = _parse_difficulty(row.get("difficulty_numeric") or row.get("difficulty"))
    raw_tags = _extract_tags(
        row.get("topicTags") or row.get("topic_tags") or row.get("tags") or row.get("raw_tags")
    )

    raw_verdict = str(
        row.get("verdict") or row.get("statusDisplay") or row.get("status_display") or ""
    ).strip()[:64]
    norm_verdict = _LC_VERDICT_MAP.get(raw_verdict.lower(), "") if raw_verdict else ""
    if not norm_verdict and raw_verdict.upper() in Submission.Verdict.values:
        norm_verdict = raw_verdict.upper()

    solved, status = _parse_solved_status(row, norm_verdict)
    solved_at = _parse_optional_datetime(
        row.get("submitted_at")
        or row.get("submission_date")
        or row.get("solved_at")
        or row.get("timestamp")
        or row.get("date")
    )
    attempt_count = _parse_optional_positive_int(
        row.get("attempts") or row.get("attempt_count") or row.get("num_attempts"),
        allow_zero=False,
    )
    raw_lang = str(row.get("language") or row.get("lang") or "").strip()[:64]
    lang = normalize_language(raw_lang) if raw_lang else ""

    ext_sub_id = str(
        row.get("external_submission_id") or row.get("submission_id") or row.get("submissionId") or ""
    ).strip()[:64]

    runtime_ms = _parse_optional_positive_int(row.get("runtime_ms"), allow_zero=True)
    memory_kb = _parse_optional_positive_int(row.get("memory_kb"), allow_zero=True)
    passed_test_count = _parse_optional_positive_int(row.get("passed_test_count"), allow_zero=True)

    # A record qualifies as a genuine detailed submission ONLY when we have an explicit
    # verdict AND a real timestamp AND either an external submission id or explicit telemetry.
    # Otherwise it is stored honestly in HistoricalProblemProgress so we never fabricate
    # first-attempt accuracy or dates!
    is_detailed = bool(
        norm_verdict
        and norm_verdict != "UNKNOWN"
        and solved_at is not None
        and (ext_sub_id or runtime_ms is not None or memory_kb is not None or passed_test_count is not None)
    )

    return NormalizedHistoryEntry(
        external_id=ext_id,
        numeric_id=raw_numeric_id,
        title=title,
        canonical_url=canonical_url,
        difficulty_label=diff_label,
        difficulty_numeric=diff_num,
        raw_tags=raw_tags,
        solved=solved,
        status=status,
        solved_at=solved_at,
        attempt_count=attempt_count,
        language=lang or "other",
        raw_language=raw_lang,
        verdict=norm_verdict,
        raw_verdict=raw_verdict,
        external_submission_id=ext_sub_id,
        runtime_ms=runtime_ms,
        memory_kb=memory_kb,
        passed_test_count=passed_test_count,
        is_detailed_submission=is_detailed,
    )


def extract_leetcode_history_rows(payload: Any) -> list[Any]:
    """Accept common authorized LeetCode export JSON shapes."""
    if isinstance(payload, list):
        return payload
    if not isinstance(payload, dict):
        raise ValueError("JSON payload must be an object or array of problem/submission records.")
    if isinstance(payload.get("problems"), list):
        return payload["problems"]
    if isinstance(payload.get("submissions"), list):
        return payload["submissions"]
    if isinstance(payload.get("stat_status_pairs"), list):
        # Legacy LeetCode /api/problems/all/ format: keep only solved/tried rows when status present
        pairs = payload["stat_status_pairs"]
        has_any_status = any(isinstance(p, dict) and p.get("status") for p in pairs)
        if has_any_status:
            return [p for p in pairs if isinstance(p, dict) and p.get("status") in {"ac", "notac"}]
        return pairs
    ql = payload.get("data", {}).get("problemsetQuestionList") if isinstance(payload.get("data"), dict) else None
    if isinstance(ql, dict) and isinstance(ql.get("questions"), list):
        return ql["questions"]
    if isinstance(payload.get("questions"), list):
        return payload["questions"]
    if isinstance(payload.get("recentAcSubmissionList"), list):
        return payload["recentAcSubmissionList"]
    raise ValueError(
        "Unrecognized JSON format. Provide a list under 'problems' or 'submissions', "
        "a JSON array, or a LeetCode 'stat_status_pairs' / 'problemsetQuestionList' export."
    )


def parse_history_csv(csv_text: str) -> list[dict[str, Any]]:
    """Parse UTF-8 CSV content into row dicts for historical LeetCode import."""
    reader = csv.DictReader(io.StringIO(csv_text))
    if not reader.fieldnames:
        raise ValueError("CSV file is empty or missing a header row.")
    return [dict(row) for row in reader]


def _get_or_create_leetcode_account(
    user,
    *,
    handle: str = "",
) -> Optional[PlatformAccount]:
    existing = PlatformAccount.objects.filter(user=user, platform=PlatformChoice.LEETCODE).first()
    if existing:
        return existing
    clean_handle = (handle or "").strip()
    if not clean_handle:
        return None
    account, _ = PlatformAccount.objects.get_or_create(
        user=user,
        platform=PlatformChoice.LEETCODE,
        handle=clean_handle,
        defaults={
            "sync_status": PlatformAccount.SyncStatus.MANUAL_ONLY,
            "sync_metadata": {},
        },
    )
    return account


def import_leetcode_history(
    *,
    user,
    raw_rows: list[Any],
    import_source: str,
    account: Optional[PlatformAccount] = None,
    handle: str = "",
    completeness: str = "partial",
    source_note: str = "",
    recompute_map: bool = True,
) -> dict[str, Any]:
    """
    Idempotently bulk-import LeetCode historical problems and optional detailed
    submissions for `user`. Safe for 1,000+ rows with zero N+1 query overhead.
    """
    if len(raw_rows) > MAX_HISTORY_IMPORT_ROWS:
        raise ValueError(f"Maximum {MAX_HISTORY_IMPORT_ROWS} rows per historical import batch.")

    target_account = account or _get_or_create_leetcode_account(user, handle=handle)

    parsed_entries: list[NormalizedHistoryEntry] = []
    errors: list[dict[str, Any]] = []
    for idx, row in enumerate(raw_rows, start=1):
        try:
            parsed_entries.append(_normalize_history_row(row))
        except Exception as exc:
            errors.append({"row": idx, "error": str(exc)})

    if not parsed_entries:
        if target_account:
            meta = dict(target_account.sync_metadata or {})
            meta["last_import_error"] = errors[0]["error"] if errors else "No valid records found."
            meta["failed_rows_count"] = len(errors)
            target_account.sync_metadata = meta
            target_account.last_error = meta["last_import_error"][:500]
            target_account.sync_status = PlatformAccount.SyncStatus.ERROR
            target_account.save(update_fields=["sync_metadata", "last_error", "sync_status", "updated_at"])
        return {
            "imported_problems_count": 0,
            "created_problems_count": 0,
            "updated_problems_count": 0,
            "skipped_duplicates": 0,
            "detailed_submissions_created": 0,
            "topics_covered_count": 0,
            "concept_nodes_covered_count": 0,
            "untagged_problems_count": 0,
            "missing_dates_count": 0,
            "error_count": len(errors),
            "errors": errors[:50],
            "history_completeness": "none",
            "message": "No valid LeetCode records were imported.",
        }

    # Deduplicate entries by external_id while merging richest metadata for HistoricalProblemProgress
    by_ext_id: dict[str, NormalizedHistoryEntry] = {}
    detailed_entries: list[NormalizedHistoryEntry] = []
    for entry in parsed_entries:
        if entry.is_detailed_submission:
            detailed_entries.append(entry)
        prev = by_ext_id.get(entry.external_id)
        if prev is None:
            by_ext_id[entry.external_id] = entry
        else:
            # Prefer solved over attempted, richer tags/difficulty/numeric_id, latest known solved_at
            merged_tags = prev.raw_tags if len(prev.raw_tags) >= len(entry.raw_tags) else entry.raw_tags
            merged_solved = prev.solved or entry.solved
            merged_status = (
                HistoricalProblemProgress.Status.SOLVED
                if merged_solved
                else HistoricalProblemProgress.Status.ATTEMPTED
            )
            merged_solved_at = prev.solved_at
            if entry.solved_at and (merged_solved_at is None or entry.solved_at > merged_solved_at):
                merged_solved_at = entry.solved_at
            merged_attempts = max(
                [v for v in (prev.attempt_count, entry.attempt_count) if v is not None],
                default=None,
            )
            by_ext_id[entry.external_id] = NormalizedHistoryEntry(
                external_id=entry.external_id,
                numeric_id=prev.numeric_id or entry.numeric_id,
                title=prev.title if len(prev.title) >= len(entry.title) else entry.title,
                canonical_url=prev.canonical_url or entry.canonical_url,
                difficulty_label=prev.difficulty_label or entry.difficulty_label,
                difficulty_numeric=prev.difficulty_numeric or entry.difficulty_numeric,
                raw_tags=merged_tags,
                solved=merged_solved,
                status=merged_status,
                solved_at=merged_solved_at,
                attempt_count=merged_attempts,
                language=prev.language if prev.raw_language else entry.language,
                raw_language=prev.raw_language or entry.raw_language,
                verdict=prev.verdict or entry.verdict,
                raw_verdict=prev.raw_verdict or entry.raw_verdict,
                external_submission_id=prev.external_submission_id or entry.external_submission_id,
                runtime_ms=prev.runtime_ms if prev.runtime_ms is not None else entry.runtime_ms,
                memory_kb=prev.memory_kb if prev.memory_kb is not None else entry.memory_kb,
                passed_test_count=(
                    prev.passed_test_count if prev.passed_test_count is not None else entry.passed_test_count
                ),
                is_detailed_submission=prev.is_detailed_submission or entry.is_detailed_submission,
            )

    ext_ids = list(by_ext_id.keys())
    now = datetime.now(tz=timezone.utc)
    hist_source = (
        import_source
        if import_source in HistoricalProblemProgress.Source.values
        else HistoricalProblemProgress.Source.JSON_IMPORT
    )

    with transaction.atomic():
        # 1. Bulk fetch / create / enrich canonical Problem rows
        existing_problems = {
            p.external_id: p
            for p in Problem.objects.filter(
                platform=PlatformChoice.LEETCODE,
                external_id__in=ext_ids,
            )
        }
        to_create_problems: list[Problem] = []
        to_update_problems: list[Problem] = []
        for ext_id, entry in by_ext_id.items():
            prob = existing_problems.get(ext_id)
            if prob is None:
                to_create_problems.append(
                    Problem(
                        platform=PlatformChoice.LEETCODE,
                        external_id=ext_id,
                        numeric_id=entry.numeric_id,
                        title=entry.title,
                        canonical_url=entry.canonical_url,
                        difficulty_label=entry.difficulty_label,
                        difficulty_numeric=entry.difficulty_numeric,
                        raw_tags=entry.raw_tags,
                    )
                )
            else:
                changed = False
                if entry.numeric_id and not prob.numeric_id:
                    prob.numeric_id = entry.numeric_id
                    changed = True
                if entry.title and (not prob.title or prob.title == prob.external_id):
                    prob.title = entry.title
                    changed = True
                if entry.canonical_url and not prob.canonical_url:
                    prob.canonical_url = entry.canonical_url
                    changed = True
                if entry.difficulty_label and not prob.difficulty_label:
                    prob.difficulty_label = entry.difficulty_label
                    changed = True
                if entry.difficulty_numeric is not None and prob.difficulty_numeric is None:
                    prob.difficulty_numeric = entry.difficulty_numeric
                    changed = True
                if entry.raw_tags and not prob.raw_tags:
                    prob.raw_tags = entry.raw_tags
                    changed = True
                if changed:
                    to_update_problems.append(prob)

        if to_create_problems:
            Problem.objects.bulk_create(to_create_problems, ignore_conflicts=True, batch_size=500)
        if to_update_problems:
            Problem.objects.bulk_update(
                to_update_problems,
                ["numeric_id", "title", "canonical_url", "difficulty_label", "difficulty_numeric", "raw_tags"],
                batch_size=500,
            )

        all_problems = {
            p.external_id: p
            for p in Problem.objects.filter(
                platform=PlatformChoice.LEETCODE,
                external_id__in=ext_ids,
            )
        }

        # 2. Bulk sync ProblemConcept links
        concepts_by_slug = ensure_concepts_seeded()
        bulk_sync_problem_concepts(all_problems.values(), concepts_by_slug)

        # 3. Bulk upsert HistoricalProblemProgress (idempotent on (user, problem))
        problem_ids = [p.id for p in all_problems.values()]
        existing_hist = {
            h.problem_id: h
            for h in HistoricalProblemProgress.objects.filter(user=user, problem_id__in=problem_ids)
        }

        created_hist: list[HistoricalProblemProgress] = []
        updated_hist: list[HistoricalProblemProgress] = []
        skipped_duplicates = 0

        for ext_id, entry in by_ext_id.items():
            prob = all_problems[ext_id]
            prev_h = existing_hist.get(prob.id)
            if prev_h is None:
                created_hist.append(
                    HistoricalProblemProgress(
                        user=user,
                        problem=prob,
                        platform_account=target_account,
                        platform=PlatformChoice.LEETCODE,
                        status=entry.status,
                        solved=entry.solved,
                        solved_at=entry.solved_at,
                        attempt_count=entry.attempt_count,
                        primary_language=entry.raw_language or (entry.language if entry.language != "other" else ""),
                        import_source=hist_source,
                        metadata=entry.metadata,
                    )
                )
            else:
                changed = False
                if entry.solved and not prev_h.solved:
                    prev_h.solved = True
                    prev_h.status = HistoricalProblemProgress.Status.SOLVED
                    changed = True
                if entry.solved_at and (prev_h.solved_at is None or entry.solved_at > prev_h.solved_at):
                    prev_h.solved_at = entry.solved_at
                    changed = True
                if entry.attempt_count is not None and (
                    prev_h.attempt_count is None or entry.attempt_count > prev_h.attempt_count
                ):
                    prev_h.attempt_count = entry.attempt_count
                    changed = True
                if entry.raw_language and not prev_h.primary_language:
                    prev_h.primary_language = entry.raw_language
                    changed = True
                if target_account and not prev_h.platform_account_id:
                    prev_h.platform_account = target_account
                    changed = True
                if changed:
                    updated_hist.append(prev_h)
                else:
                    skipped_duplicates += 1

        if created_hist:
            HistoricalProblemProgress.objects.bulk_create(created_hist, ignore_conflicts=True, batch_size=500)
        if updated_hist:
            HistoricalProblemProgress.objects.bulk_update(
                updated_hist,
                ["solved", "status", "solved_at", "attempt_count", "primary_language", "platform_account", "updated_at"],
                batch_size=500,
            )

        # 4. Ingest genuinely detailed submissions separately (with verdicts + dates + ids)
        detailed_created = 0
        affected_problem_ids: set[int] = set()
        for entry in detailed_entries:
            prob = all_problems.get(entry.external_id)
            if not prob or entry.solved_at is None:
                continue
            res = ingest_submission(
                user=user,
                problem=prob,
                platform=PlatformChoice.LEETCODE,
                import_source=Submission.ImportSource.LEETCODE_HISTORY,
                language=entry.language or "other",
                verdict=entry.verdict,
                submitted_at=entry.solved_at,
                external_submission_id=entry.external_submission_id,
                platform_account=target_account,
                raw_language=entry.raw_language or entry.language,
                raw_verdict=entry.raw_verdict or entry.verdict,
                passed_test_count=entry.passed_test_count,
                runtime_ms=entry.runtime_ms,
                memory_kb=entry.memory_kb,
                recompute_sequence=False,
            )
            if res.created:
                detailed_created += 1
                affected_problem_ids.add(prob.id)
            elif res.duplicate:
                skipped_duplicates += 1

        for pid in affected_problem_ids:
            recompute_attempt_sequences(user.id, pid)

    if recompute_map:
        recompute_user_knowledge_map(user)

    # Compute exact, honest stats across the user's LeetCode historical progress
    user_lc_hist = list(
        HistoricalProblemProgress.objects.filter(user=user, platform=PlatformChoice.LEETCODE).select_related("problem")
    )
    concept_slugs_covered: set[str] = set()
    topic_labels_covered: set[str] = set()
    untagged_count = 0
    missing_dates_count = 0
    solved_total = 0

    for h in user_lc_hist:
        if h.solved:
            solved_total += 1
        if h.solved_at is None:
            missing_dates_count += 1
        tags = h.problem.raw_tags or []
        if not tags:
            untagged_count += 1
        else:
            for slug in normalize_tags_to_concept_slugs(tags):
                concept_slugs_covered.add(slug)
            for label in normalize_tags_to_topic_labels(tags):
                topic_labels_covered.add(label.lower())

    norm_completeness = "complete" if completeness == "complete" and not errors else "partial"

    if target_account:
        meta = dict(target_account.sync_metadata or {})
        meta.update(
            {
                "history_completeness": norm_completeness,
                "imported_problems_count": len(user_lc_hist),
                "imported_solved_count": solved_total,
                "imported_topics_count": len(topic_labels_covered),
                "concept_nodes_covered_count": len(concept_slugs_covered),
                "untagged_problems_count": untagged_count,
                "missing_dates_count": missing_dates_count,
                "last_import_source": hist_source,
                "last_history_import_at": now.isoformat(),
                "failed_rows_count": len(errors),
                "last_import_error": errors[0]["error"][:240] if errors else "",
                "source_note": source_note or (
                    "Full solved problem history imported."
                    if norm_completeness == "complete"
                    else "Partial history imported (missing tags/dates/records or partial source)."
                ),
            }
        )
        target_account.sync_metadata = meta
        target_account.last_synced_at = now
        target_account.sync_status = (
            PlatformAccount.SyncStatus.SYNCED
            if norm_completeness == "complete"
            else PlatformAccount.SyncStatus.PARTIAL
        )
        target_account.last_error = errors[0]["error"][:500] if errors else ""
        target_account.save(
            update_fields=["sync_metadata", "last_synced_at", "sync_status", "last_error", "updated_at"]
        )

    imported_solved_now = sum(1 for e in by_ext_id.values() if e.solved)
    topics_now = len(
        {
            lbl.lower()
            for e in by_ext_id.values()
            for lbl in normalize_tags_to_topic_labels(e.raw_tags)
        }
    )

    msg = (
        f"Successfully imported {imported_solved_now} solved problem"
        f"{'s' if imported_solved_now != 1 else ''} across {topics_now} topic"
        f"{'s' if topics_now != 1 else ''}."
    )
    if norm_completeness == "partial":
        msg += " (Partial history — some older problems, dates, or tags may be unavailable.)"

    return {
        "imported_problems_count": len(by_ext_id),
        "imported_solved_count": imported_solved_now,
        "total_stored_problems_count": len(user_lc_hist),
        "total_stored_solved_count": solved_total,
        "created_problems_count": len(created_hist),
        "updated_problems_count": len(updated_hist),
        "skipped_duplicates": skipped_duplicates,
        "detailed_submissions_created": detailed_created,
        "topics_covered_count": topics_now,
        "total_topics_covered_count": len(topic_labels_covered),
        "concept_nodes_covered_count": len(concept_slugs_covered),
        "untagged_problems_count": untagged_count,
        "missing_dates_count": missing_dates_count,
        "error_count": len(errors),
        "errors": errors[:50],
        "history_completeness": norm_completeness,
        "message": msg,
    }


def fetch_leetcode_public_recent_ac(
    username: str,
    *,
    limit: int = 20,
    session: Optional[requests.Session] = None,
    timeout_seconds: float = 10.0,
) -> dict[str, Any]:
    """
    Fetch public recent accepted submissions (up to 20) and aggregate solved counts
    from LeetCode's unauthenticated GraphQL endpoint.

    NO cookies, NO CSRF tokens, NO passwords, and NO session bypassing.
    Always explicitly classified as PARTIAL history because LeetCode's public
    endpoint does not expose a user's full historical problem list.
    """
    clean_user = (username or "").strip()
    if not clean_user:
        raise PlatformAdapterError("A LeetCode username is required.")

    client = session or requests.Session()
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Referer": f"https://leetcode.com/u/{clean_user}/",
        "User-Agent": "Foresight/1.0 (+public-profile-sync)",
    }

    query = """
    query publicProfileSync($username: String!, $limit: Int!) {
      matchedUser(username: $username) {
        username
        submitStats {
          acSubmissionNum {
            difficulty
            count
          }
        }
      }
      recentAcSubmissionList(username: $username, limit: $limit) {
        id
        title
        titleSlug
        timestamp
        lang
      }
    }
    """

    try:
        resp = client.post(
            LEETCODE_GRAPHQL_URL,
            json={"query": query, "variables": {"username": clean_user, "limit": max(1, min(limit, 20))}},
            headers=headers,
            timeout=timeout_seconds,
        )
    except requests.Timeout as exc:
        raise PlatformAdapterError("LeetCode public sync timed out. Please retry.") from exc
    except requests.RequestException as exc:
        raise PlatformAdapterError("Could not reach LeetCode public endpoint.") from exc

    if resp.status_code == 429:
        raise PlatformAdapterError("LeetCode rate-limited this request. Please wait and retry.")
    if resp.status_code in (401, 403):
        raise PlatformAdapterError(
            "LeetCode blocked public server-side lookup. Use the Chrome extension one-click import or upload a JSON/CSV export."
        )
    if resp.status_code >= 400:
        raise PlatformAdapterError(f"LeetCode returned HTTP {resp.status_code}.")

    try:
        body = resp.json()
    except ValueError as exc:
        raise PlatformAdapterError("Invalid JSON response from LeetCode.") from exc

    if body.get("errors"):
        msg = body["errors"][0].get("message", "Unknown LeetCode error")
        raise PlatformAdapterError(f"LeetCode GraphQL error: {msg}")

    data = body.get("data") or {}
    matched = data.get("matchedUser")
    if not matched:
        raise PlatformAdapterError(f"LeetCode user '{clean_user}' not found or profile is private.")

    ac_stats = {}
    for item in (matched.get("submitStats") or {}).get("acSubmissionNum") or []:
        diff = str(item.get("difficulty") or "").strip().lower()
        cnt = item.get("count")
        if diff and isinstance(cnt, int):
            ac_stats[diff] = cnt

    recent = data.get("recentAcSubmissionList") or []
    return {
        "username": matched.get("username", clean_user),
        "ac_stats": ac_stats,
        "recent_ac": recent,
    }


def sync_leetcode_account_public(
    account: PlatformAccount,
    *,
    session: Optional[requests.Session] = None,
) -> dict[str, Any]:
    """
    Sync public LeetCode solved totals and up to 20 recent accepted submissions.
    Explicitly marks account sync_status=PARTIAL and NEVER claims complete history.
    """
    if account.platform != PlatformChoice.LEETCODE:
        raise PlatformAdapterError("Only LeetCode accounts support LeetCode public sync.")

    fetched = fetch_leetcode_public_recent_ac(account.handle, session=session)
    recent_rows = [
        {
            "slug": item.get("titleSlug", ""),
            "title": item.get("title", ""),
            "external_submission_id": str(item.get("id") or ""),
            "submitted_at": item.get("timestamp"),
            "verdict": "AC",
            "status": "solved",
            "language": item.get("lang") or "",
        }
        for item in fetched["recent_ac"]
        if item.get("titleSlug")
    ]

    # Store aggregate profile counts honestly (for comparison against imported total)
    profile_meta = dict(account.profile_metadata or {})
    if fetched["ac_stats"]:
        profile_meta["leetcode_total_solved"] = fetched["ac_stats"].get("all")
        profile_meta["leetcode_easy_solved"] = fetched["ac_stats"].get("easy")
        profile_meta["leetcode_medium_solved"] = fetched["ac_stats"].get("medium")
        profile_meta["leetcode_hard_solved"] = fetched["ac_stats"].get("hard")
    account.profile_metadata = profile_meta
    account.save(update_fields=["profile_metadata", "updated_at"])

    summary = import_leetcode_history(
        user=account.user,
        raw_rows=recent_rows,
        import_source=HistoricalProblemProgress.Source.PUBLIC_API,
        account=account,
        completeness="partial",
        source_note=(
            "Public sync retrieved up to 20 most recent accepted submissions only. "
            "LeetCode does not offer a public full-history API; use the Foresight Sync "
            "Chrome extension or upload a JSON/CSV export to import all solved problems."
        ),
    )
    summary["profile_totals"] = fetched["ac_stats"]
    return summary
