"""Tests for the core /api/health/ endpoint."""

import pytest
from django.db import DatabaseError
from rest_framework.test import APIClient


@pytest.mark.django_db
def test_health_endpoint_returns_ok():
    """Health endpoint returns 200 and database=ok when DB is reachable."""
    client = APIClient()
    response = client.get("/api/health/")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "foresight-api",
        "database": "ok",
        "phase": 10,
        "ai_mode": "deterministic_core",
    }


@pytest.mark.django_db
def test_health_endpoint_returns_503_when_db_fails(monkeypatch):
    """Health endpoint degrades gracefully with 503 if DB query raises DatabaseError."""

    def broken_cursor(*args, **kwargs):
        raise DatabaseError("simulated failure")

    from django.db import connection

    monkeypatch.setattr(connection, "cursor", broken_cursor)

    client = APIClient()
    response = client.get("/api/health/")

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"
    assert response.json()["database"] == "unavailable"
