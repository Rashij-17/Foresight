"""Shared pytest fixtures for backend test isolation."""

import pytest
from django.core.cache import cache


@pytest.fixture(autouse=True)
def clear_django_cache():
    """Reset in-memory throttle/cache state between tests."""
    cache.clear()
    yield
    cache.clear()
