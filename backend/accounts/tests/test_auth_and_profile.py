"""Automated tests for Phase 2 JWT auth, onboarding, profiles, and tenant isolation."""

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

User = get_user_model()


def _register(client: APIClient, username: str, email: str, password: str = "StrongPass!2026"):
    return client.post(
        "/api/auth/register/",
        {"username": username, "email": email, "password": password},
        format="json",
    )


@pytest.mark.django_db
def test_register_creates_user_profile_and_tokens():
    client = APIClient()
    res = _register(client, "rashij", "Rashij@Example.com")

    assert res.status_code == 201
    body = res.json()
    assert body["user"]["username"] == "rashij"
    assert body["user"]["email"] == "rashij@example.com"
    assert body["user"]["onboarding_completed"] is False
    assert body["profile"]["preferred_languages"] == ["cpp"]
    assert "access" in body["tokens"]
    assert "refresh" in body["tokens"]


@pytest.mark.django_db
def test_register_rejects_weak_password_and_duplicates():
    client = APIClient()
    weak = _register(client, "user_one", "u1@example.com", password="password")
    assert weak.status_code == 400

    ok = _register(client, "user_one", "u1@example.com")
    assert ok.status_code == 201

    dup_email = _register(client, "user_two", "U1@example.com")
    assert dup_email.status_code == 400


@pytest.mark.django_db
def test_login_supports_username_or_email_and_rejects_bad_password():
    client = APIClient()
    _register(client, "alice", "alice@example.com")

    by_username = client.post(
        "/api/auth/login/",
        {"identifier": "alice", "password": "StrongPass!2026"},
        format="json",
    )
    assert by_username.status_code == 200

    by_email = client.post(
        "/api/auth/login/",
        {"identifier": "ALICE@example.com", "password": "StrongPass!2026"},
        format="json",
    )
    assert by_email.status_code == 200

    bad = client.post(
        "/api/auth/login/",
        {"identifier": "alice", "password": "WrongPassword!"},
        format="json",
    )
    assert bad.status_code == 401


@pytest.mark.django_db
def test_refresh_rotation_and_logout_blacklisting():
    client = APIClient()
    reg = _register(client, "bob", "bob@example.com").json()
    access = reg["tokens"]["access"]
    refresh = reg["tokens"]["refresh"]

    rotated = client.post("/api/auth/refresh/", {"refresh": refresh}, format="json")
    assert rotated.status_code == 200
    new_refresh = rotated.json()["refresh"]
    assert new_refresh != refresh

    # Old rotated refresh token should now be blacklisted
    reused_old = client.post("/api/auth/refresh/", {"refresh": refresh}, format="json")
    assert reused_old.status_code == 401

    # Logout blacklists the active refresh token
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
    logout_res = client.post("/api/auth/logout/", {"refresh": new_refresh}, format="json")
    assert logout_res.status_code == 200

    after_logout = client.post("/api/auth/refresh/", {"refresh": new_refresh}, format="json")
    assert after_logout.status_code == 401


@pytest.mark.django_db
def test_onboarding_and_profile_updates():
    client = APIClient()
    reg = _register(client, "dev_user", "dev@example.com").json()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {reg['tokens']['access']}")

    onboard = client.post(
        "/api/profile/onboarding/",
        {
            "preferred_languages": ["cpp", "python"],
            "experience_level": "intermediate",
            "learning_goal": "competitive_programming",
            "interview_goal": "internship",
            "daily_practice_target_minutes": 90,
            "daily_problem_target": 3,
        },
        format="json",
    )
    assert onboard.status_code == 200
    assert onboard.json()["user"]["onboarding_completed"] is True
    assert onboard.json()["profile"]["experience_level"] == "intermediate"
    assert onboard.json()["profile"]["daily_practice_target_minutes"] == 90

    patch_res = client.patch(
        "/api/profile/",
        {
            "allow_ml_training_consent": True,
            "ranking_weights": {"mistake_match": 0.4},
        },
        format="json",
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["allow_ml_training_consent"] is True
    assert patch_res.json()["ranking_weights"]["mistake_match"] == 0.4

    bad_lang = client.patch(
        "/api/profile/",
        {"preferred_languages": ["brainfuck"]},
        format="json",
    )
    assert bad_lang.status_code == 400


@pytest.mark.django_db
def test_tenant_isolation_blocks_unauthenticated_and_cross_user_access():
    anon = APIClient()
    assert anon.get("/api/auth/me/").status_code == 401
    assert anon.get("/api/profile/").status_code == 401

    client_a = APIClient()
    user_a = _register(client_a, "user_a", "a@example.com").json()
    profile_a_id = user_a["profile"]["id"]

    client_b = APIClient()
    user_b = _register(client_b, "user_b", "b@example.com").json()
    client_b.credentials(HTTP_AUTHORIZATION=f"Bearer {user_b['tokens']['access']}")

    cross_read = client_b.get(f"/api/profiles/{profile_a_id}/")
    assert cross_read.status_code == 403

    own_read = client_b.get(f"/api/profiles/{user_b['profile']['id']}/")
    assert own_read.status_code == 200
