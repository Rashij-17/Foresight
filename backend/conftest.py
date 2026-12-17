"""Shared pytest fixtures for backend test isolation."""

import base64
import hashlib

import pytest
from django.core.cache import cache


@pytest.fixture(autouse=True)
def clear_django_cache():
    """Reset in-memory throttle/cache state between tests."""
    cache.clear()
    yield
    cache.clear()


@pytest.fixture(autouse=True)
def test_field_encryption_key(monkeypatch):
    """Provide a valid Fernet key during automated tests where Django sets DEBUG=False."""
    if not monkeypatch:
        return
    test_key = base64.urlsafe_b64encode(hashlib.sha256(b"foresight-pytest-key").digest()).decode(
        "ascii"
    )
    monkeypatch.setenv("FIELD_ENCRYPTION_KEY", test_key)

