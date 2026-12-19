"""Official Codeforces REST API adapter with rate limiting and optional apiSig auth."""

import base64
import hashlib
import secrets
import string
import time
from datetime import datetime, timezone
from typing import Callable, Optional

import requests

from .base import (
    AdapterCapabilities,
    BasePlatformAdapter,
    NormalizedProblem,
    NormalizedProfile,
    NormalizedSubmission,
    PlatformAdapterError,
)

CF_API_BASE = "https://codeforces.com/api"

VERDICT_MAP = {
    "OK": "AC",
    "WRONG_ANSWER": "WA",
    "TIME_LIMIT_EXCEEDED": "TLE",
    "MEMORY_LIMIT_EXCEEDED": "MLE",
    "RUNTIME_ERROR": "RE",
    "COMPILATION_ERROR": "CE",
    "PARTIAL": "PARTIAL",
    "CHALLENGED": "WA",
    "IDLENESS_LIMIT_EXCEEDED": "TLE",
    "PRESENTATION_ERROR": "WA",
}


def normalize_language(raw_lang: str) -> str:
    """Map platform language string to canonical Foresight language identifier."""
    low = (raw_lang or "").lower()
    if "c++" in low or "g++" in low or "clang++" in low:
        return "cpp"
    if "python" in low or "pypy" in low:
        return "python"
    if "java" in low and "javascript" not in low:
        return "java"
    if "javascript" in low or "node" in low or "typescript" in low:
        return "javascript"
    return "other"


def normalize_verdict(raw_verdict: Optional[str]) -> str:
    """Map Codeforces verdict enum to normalized verdict."""
    if not raw_verdict:
        return "UNKNOWN"
    return VERDICT_MAP.get(raw_verdict.upper(), "UNKNOWN")


def decode_cf_source(item: dict) -> Optional[str]:
    """Decode sourceCode or sourceBase64 from an authorized Codeforces submission."""
    if item.get("sourceBase64"):
        try:
            raw_bytes = base64.b64decode(item["sourceBase64"])
            return raw_bytes.decode("utf-8", errors="replace")
        except Exception:
            return None
    if isinstance(item.get("sourceCode"), str) and item["sourceCode"]:
        return item["sourceCode"]
    return None


def build_api_sig(
    method_name: str,
    params: dict[str, str],
    api_key: str,
    api_secret: str,
    *,
    rand_prefix: Optional[str] = None,
    timestamp: Optional[int] = None,
) -> dict[str, str]:
    """
    Sign a Codeforces API request per official apiHelp specification:
    apiSig = <6-char rand> + sha512(<rand>/<method>?<sorted params>#<apiSecret>).
    """
    rand = rand_prefix or "".join(
        secrets.choice(string.ascii_lowercase + string.digits) for _ in range(6)
    )
    signed_params = {
        **params,
        "apiKey": api_key,
        "time": str(timestamp if timestamp is not None else int(time.time())),
    }
    query = "&".join(f"{k}={signed_params[k]}" for k in sorted(signed_params.keys()))
    payload = f"{rand}/{method_name}?{query}#{api_secret}"
    digest = hashlib.sha512(payload.encode("utf-8")).hexdigest()
    signed_params["apiSig"] = f"{rand}{digest}"
    return signed_params


class CodeforcesAdapter(BasePlatformAdapter):
    """Adapter for the official Codeforces REST API (`codeforces.com/api`)."""

    def __init__(
        self,
        *,
        session: Optional[requests.Session] = None,
        min_interval_seconds: float = 2.1,
        timeout_seconds: float = 10.0,
        max_attempts: int = 2,
        budget_seconds: float = 45.0,
        sleep_fn: Callable[[float], None] = time.sleep,
        monotonic_fn: Callable[[], float] = time.monotonic,
    ) -> None:
        self._session = session or requests.Session()
        self._min_interval = min_interval_seconds
        self._timeout = timeout_seconds
        self._max_attempts = max(1, min(max_attempts, 3))
        self._budget_seconds = max(5.0, budget_seconds)
        self._sleep = sleep_fn
        self._monotonic = monotonic_fn
        self._last_request_at: Optional[float] = None
        self._deadline: Optional[float] = None

    def start_budget(self, budget_seconds: Optional[float] = None) -> None:
        """Start a wall-clock budget for a single sync invocation."""
        limit = self._budget_seconds if budget_seconds is None else budget_seconds
        self._deadline = self._monotonic() + max(5.0, limit)

    def capabilities(self) -> AdapterCapabilities:
        return AdapterCapabilities(
            platform="codeforces",
            supports_auto_sync=True,
            supports_problem_catalog=True,
            supports_authorized_sources=True,
            rate_limit_seconds=self._min_interval,
        )

    def _pace_request(self) -> None:
        if self._last_request_at is not None:
            elapsed = self._monotonic() - self._last_request_at
            if elapsed < self._min_interval:
                self._sleep(self._min_interval - elapsed)
        self._last_request_at = self._monotonic()

    def _get(self, method_name: str, params: dict[str, str]) -> dict | list:
        url = f"{CF_API_BASE}/{method_name}"
        attempts = self._max_attempts
        for attempt in range(attempts):
            if self._deadline is not None and self._monotonic() >= self._deadline:
                raise PlatformAdapterError(
                    f"Codeforces sync exceeded time budget before {method_name}. Please retry."
                )
            self._pace_request()
            try:
                resp = self._session.get(url, params=params, timeout=self._timeout)
            except requests.Timeout:
                if attempt == attempts - 1:
                    raise PlatformAdapterError(
                        f"Codeforces request timed out for {method_name}."
                    ) from None
                self._sleep(1.5 * (attempt + 1))
                continue
            except requests.ConnectionError:
                if attempt == attempts - 1:
                    raise PlatformAdapterError(
                        f"Codeforces connection failed for {method_name}."
                    ) from None
                self._sleep(1.5 * (attempt + 1))
                continue
            except requests.RequestException:
                if attempt == attempts - 1:
                    # Never include raw exception text here; requests errors may echo signed URLs.
                    raise PlatformAdapterError(
                        f"Codeforces network error while calling {method_name}."
                    ) from None
                self._sleep(1.5 * (attempt + 1))
                continue

            if resp.status_code in {429, 500, 502, 503, 504}:
                if attempt == attempts - 1:
                    raise PlatformAdapterError(
                        f"Codeforces API returned HTTP {resp.status_code}."
                    )
                self._sleep(2.0 * (attempt + 1))
                continue

            try:
                payload = resp.json()
            except ValueError as exc:
                raise PlatformAdapterError("Invalid JSON response from Codeforces API.") from exc

            if payload.get("status") != "OK":
                comment = payload.get("comment", "Unknown Codeforces API error")
                if "limit exceeded" in comment.lower() and attempt < attempts - 1:
                    self._sleep(3.0 * (attempt + 1))
                    continue
                raise PlatformAdapterError(f"Codeforces API error: {comment}")

            return payload.get("result", [])

        raise PlatformAdapterError("Codeforces API request failed after retries.")

    def fetch_profile(self, handle: str) -> NormalizedProfile:
        result = self._get("user.info", {"handles": handle.strip()})
        if not result:
            raise PlatformAdapterError(f"Codeforces handle '{handle}' not found.")
        info = result[0]
        return NormalizedProfile(
            platform="codeforces",
            handle=info.get("handle", handle),
            rating=info.get("rating"),
            max_rating=info.get("maxRating"),
            rank=info.get("rank", ""),
            raw_payload=info,
        )

    def fetch_rating_history(self, handle: str) -> list[dict]:
        """Fetch official contest rating progression via user.rating."""
        result = self._get("user.rating", {"handle": handle.strip()})
        if not isinstance(result, list):
            return []
        return [
            {
                "contest_id": item.get("contestId"),
                "contest_name": item.get("contestName", ""),
                "rank": item.get("rank"),
                "old_rating": item.get("oldRating"),
                "new_rating": item.get("newRating"),
                "updated_at": item.get("ratingUpdateTimeSeconds"),
            }
            for item in result
        ]

    def fetch_problems(self) -> list[NormalizedProblem]:
        result = self._get("problemset.problems", {})
        if not isinstance(result, dict):
            return []
        problems = result.get("problems", [])
        stats = {
            (s.get("contestId"), s.get("index")): s.get("solvedCount")
            for s in result.get("problemStatistics", [])
        }
        normalized: list[NormalizedProblem] = []
        for prob in problems:
            contest_id = prob.get("contestId")
            index = prob.get("index", "")
            if contest_id is None or not index:
                continue
            ext_id = f"{contest_id}{index}"
            rating = prob.get("rating")
            normalized.append(
                NormalizedProblem(
                    platform="codeforces",
                    external_id=ext_id,
                    title=prob.get("name", ext_id),
                    canonical_url=f"https://codeforces.com/problemset/problem/{contest_id}/{index}",
                    difficulty_label=str(rating) if rating is not None else "",
                    difficulty_numeric=rating,
                    raw_tags=list(prob.get("tags", [])),
                    solved_count=stats.get((contest_id, index)),
                )
            )
        return normalized

    def fetch_submissions(
        self,
        handle: str,
        *,
        start: int = 1,
        count: int = 100,
        include_sources: bool = False,
        api_key: str = "",
        api_secret: str = "",
    ) -> list[NormalizedSubmission]:
        params = {
            "handle": handle.strip(),
            "from": str(max(1, start)),
            "count": str(max(1, min(count, 1000))),
        }
        if include_sources:
            if not api_key or not api_secret:
                raise PlatformAdapterError(
                    "Codeforces API key and secret are required when includeSources=true."
                )
            params["includeSources"] = "true"
            params = build_api_sig("user.status", params, api_key, api_secret)

        result = self._get("user.status", params)
        if not isinstance(result, list):
            return []

        submissions: list[NormalizedSubmission] = []
        for item in result:
            prob = item.get("problem", {})
            contest_id = prob.get("contestId") or item.get("contestId")
            index = prob.get("index", "")
            ext_prob_id = f"{contest_id}{index}" if contest_id and index else prob.get("name", "unknown")
            rating = prob.get("rating")
            canonical_url = (
                f"https://codeforces.com/contest/{contest_id}/problem/{index}"
                if contest_id and index
                else ""
            )

            # Preserve unavailable (None) vs. zero-valued metrics strictly.
            raw_time = item.get("timeConsumedMillis")
            raw_mem = item.get("memoryConsumedBytes")
            raw_passed = item.get("passedTestCount")

            runtime_ms = int(raw_time) if raw_time is not None else None
            memory_kb = int(raw_mem) // 1024 if raw_mem is not None else None
            passed_count = int(raw_passed) if raw_passed is not None else None

            raw_lang = item.get("programmingLanguage", "")
            raw_verdict = item.get("verdict") or "UNKNOWN"
            created_ts = item.get("creationTimeSeconds")
            submitted_at = (
                datetime.fromtimestamp(int(created_ts), tz=timezone.utc)
                if created_ts is not None
                else datetime.now(tz=timezone.utc)
            )
            author = item.get("author", {})
            is_contest = author.get("participantType") == "CONTESTANT"

            submissions.append(
                NormalizedSubmission(
                    platform="codeforces",
                    external_submission_id=str(item.get("id", "")),
                    problem=NormalizedProblem(
                        platform="codeforces",
                        external_id=ext_prob_id,
                        title=prob.get("name", ext_prob_id),
                        canonical_url=canonical_url,
                        difficulty_label=str(rating) if rating is not None else "",
                        difficulty_numeric=rating,
                        raw_tags=list(prob.get("tags", [])),
                    ),
                    raw_language=raw_lang,
                    language=normalize_language(raw_lang),
                    raw_verdict=raw_verdict,
                    verdict=normalize_verdict(raw_verdict),
                    submitted_at=submitted_at,
                    runtime_ms=runtime_ms,
                    memory_kb=memory_kb,
                    passed_test_count=passed_count,
                    source_code=decode_cf_source(item) if include_sources else None,
                    is_contest_submission=is_contest,
                )
            )
        return submissions
