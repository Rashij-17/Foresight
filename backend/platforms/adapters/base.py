"""Abstract adapter contracts and normalized DTOs for coding platforms."""

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional


class PlatformAdapterError(Exception):
    """Raised when an external platform API returns an error or invalid payload."""


@dataclass(frozen=True)
class AdapterCapabilities:
    platform: str
    supports_auto_sync: bool
    supports_problem_catalog: bool
    supports_authorized_sources: bool
    rate_limit_seconds: float


@dataclass(frozen=True)
class NormalizedProfile:
    platform: str
    handle: str
    rating: Optional[int] = None
    max_rating: Optional[int] = None
    rank: str = ""
    raw_payload: dict = field(default_factory=dict)


@dataclass(frozen=True)
class NormalizedProblem:
    platform: str
    external_id: str
    title: str
    canonical_url: str = ""
    difficulty_label: str = ""
    difficulty_numeric: Optional[int] = None
    raw_tags: list[str] = field(default_factory=list)
    solved_count: Optional[int] = None


@dataclass(frozen=True)
class NormalizedSubmission:
    platform: str
    external_submission_id: str
    problem: NormalizedProblem
    raw_language: str
    language: str
    raw_verdict: str
    verdict: str
    submitted_at: datetime
    runtime_ms: Optional[int] = None
    memory_kb: Optional[int] = None
    passed_test_count: Optional[int] = None
    source_code: Optional[str] = None
    is_contest_submission: bool = False


class BasePlatformAdapter(ABC):
    """Contract that every platform integration adapter must implement."""

    @abstractmethod
    def capabilities(self) -> AdapterCapabilities:
        """Describe what automated capabilities this adapter supports."""

    @abstractmethod
    def fetch_profile(self, handle: str) -> NormalizedProfile:
        """Fetch public profile metadata for a user handle."""

    @abstractmethod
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
        """Fetch normalized submission history for a handle."""

    @abstractmethod
    def fetch_problems(self) -> list[NormalizedProblem]:
        """Fetch problem catalog metadata where supported by official APIs."""
