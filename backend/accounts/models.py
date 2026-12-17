"""Custom User and personalized UserProfile models for Foresight."""

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

SUPPORTED_LANGUAGES = ("cpp", "python", "java", "javascript")

DEFAULT_RANKING_WEIGHTS = {
    "mistake_match": 0.30,
    "weakness_urgency": 0.25,
    "difficulty_fit": 0.20,
    "content_sim": 0.15,
    "revision_priority": 0.10,
    "recency_penalty": 0.20,
}


def default_preferred_languages() -> list[str]:
    return ["cpp"]


def default_ranking_weights() -> dict[str, float]:
    return dict(DEFAULT_RANKING_WEIGHTS)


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


class UserProfile(models.Model):
    """
    Personalized learner profile storing preferences, goals, targets,
    recommendation weights, and explicit privacy/AI consent flags.
    """

    class ExperienceLevel(models.TextChoices):
        BEGINNER = "beginner", "Beginner"
        INTERMEDIATE = "intermediate", "Intermediate"
        ADVANCED = "advanced", "Advanced"
        COMPETITIVE = "competitive", "Competitive Programmer"

    class LearningGoal(models.TextChoices):
        DSA_FUNDAMENTALS = "dsa_fundamentals", "DSA Fundamentals"
        COMPETITIVE_PROGRAMMING = "competitive_programming", "Competitive Programming"
        INTERVIEW_PREP = "interview_prep", "Interview Preparation"
        MISTAKE_REDUCTION = "mistake_reduction", "Reduce Recurring Mistakes"

    class InterviewGoal(models.TextChoices):
        NONE = "none", "Not Targeting Interviews Right Now"
        INTERNSHIP = "internship", "Software Engineering Internship"
        NEW_GRAD = "new_grad", "New Grad / Entry-Level SWE"
        EXPERIENCED = "experienced", "Experienced SWE / Senior Roles"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    preferred_languages = models.JSONField(default=default_preferred_languages)
    experience_level = models.CharField(
        max_length=24,
        choices=ExperienceLevel.choices,
        default=ExperienceLevel.BEGINNER,
    )
    learning_goal = models.CharField(
        max_length=32,
        choices=LearningGoal.choices,
        default=LearningGoal.MISTAKE_REDUCTION,
    )
    interview_goal = models.CharField(
        max_length=24,
        choices=InterviewGoal.choices,
        default=InterviewGoal.NONE,
    )
    daily_practice_target_minutes = models.PositiveIntegerField(
        default=45,
        validators=[MinValueValidator(5), MaxValueValidator(600)],
    )
    daily_problem_target = models.PositiveIntegerField(
        default=2,
        validators=[MinValueValidator(1), MaxValueValidator(50)],
    )
    ranking_weights = models.JSONField(default=default_ranking_weights)
    allow_ml_training_consent = models.BooleanField(default=False)
    allow_external_llm_consent = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "accounts_user_profile"

    def __str__(self) -> str:
        return f"Profile({self.user.username})"
