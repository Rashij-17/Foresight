"""Registry of available coding platform adapters."""

from .base import BasePlatformAdapter
from .codeforces import CodeforcesAdapter


class UnsupportedPlatformAdapterError(ValueError):
    """Raised when an adapter is requested for a manual-only or unknown platform."""


def get_adapter(platform: str) -> BasePlatformAdapter:
    """Return an adapter instance for platforms with automated official API support."""
    key = (platform or "").strip().lower()
    if key == "codeforces":
        return CodeforcesAdapter()
    raise UnsupportedPlatformAdapterError(
        f"Automated sync is not enabled for '{platform}'. Use authorized manual/file/CSV import."
    )
