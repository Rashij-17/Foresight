"""Tests verifying Foresight's custom User model configuration."""

import pytest
from django.contrib.auth import get_user_model
from django.db import IntegrityError

User = get_user_model()


@pytest.mark.django_db
def test_custom_user_model_is_active():
    """Confirm AUTH_USER_MODEL resolves to accounts.User with custom fields."""
    user = User.objects.create_user(
        username="ada_lovelace",
        email="ada@example.com",
        password="StrongPassword123!",
    )
    assert user._meta.label == "accounts.User"
    assert user.onboarding_completed is False
    assert user.check_password("StrongPassword123!")


@pytest.mark.django_db
def test_user_email_uniqueness_enforced():
    """Confirm duplicate emails cannot be created."""
    User.objects.create_user(
        username="coder_one",
        email="same@example.com",
        password="StrongPassword123!",
    )
    with pytest.raises(IntegrityError):
        User.objects.create_user(
            username="coder_two",
            email="same@example.com",
            password="StrongPassword123!",
        )
