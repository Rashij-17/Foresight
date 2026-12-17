"""Custom User model for Foresight configured before initial migrations."""

from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """
    Custom user entity extending AbstractUser.

    Email is required and unique so authentication and cross-platform
    account ownership remain unambiguous from Phase 1 onward.
    """

    email = models.EmailField(unique=True)
    onboarding_completed = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    REQUIRED_FIELDS = ["email"]

    class Meta:
        db_table = "accounts_user"
        ordering = ["-date_joined"]

    def __str__(self) -> str:
        return f"{self.username} <{self.email}>"
