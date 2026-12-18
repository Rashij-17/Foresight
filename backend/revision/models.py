"""Models for deterministic SM-2-inspired spaced repetition (FSRS-ready schema)."""

from django.conf import settings
from django.db import models
from django.utils import timezone

from analysis.models import MistakeFingerprint
from knowledge.models import Concept
from platforms.models import Problem


class RevisionItem(models.Model):
    """
    A spaced repetition review item triggered by failed submissions,
    recurring mistake fingerprints, or decaying weak concepts.

    Reserves nullable `fsrs_stability` and `fsrs_difficulty` columns for
    seamless future upgrade to py-fsrs without schema breaking changes.
    """

    class TriggerType(models.TextChoices):
        FAILED_PROBLEM = "failed_problem", "Failed / Multi-Attempt Problem"
        RECURRING_MISTAKE = "recurring_mistake", "Recurring Mistake Fingerprint"
        DECAYING_CONCEPT = "decaying_concept", "Decaying Weak Concept"

    class Status(models.TextChoices):
        DUE = "due", "Due"
        SCHEDULED = "scheduled", "Scheduled"
        MASTERED = "mastered", "Mastered"
        SNOOZED = "snoozed", "Snoozed"

    class ReviewOutcome(models.TextChoices):
        CLEAN = "clean", "Clean Independent Solve"
        HINT = "hint", "Solved with Hint / Minor Bug"
        FAILED = "failed", "Repeated Mistake / Failed"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="revision_items",
    )
    trigger_type = models.CharField(
        max_length=24,
        choices=TriggerType.choices,
        default=TriggerType.FAILED_PROBLEM,
    )
    item_key = models.CharField(max_length=128)
    title = models.CharField(max_length=255)
    reason = models.TextField(blank=True, default="")
    problem = models.ForeignKey(
        Problem,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="revision_items",
    )
    fingerprint = models.ForeignKey(
        MistakeFingerprint,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="revision_items",
    )
    concept = models.ForeignKey(
        Concept,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="revision_items",
    )
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.DUE,
    )
    interval_days = models.PositiveIntegerField(default=1)
    ease_factor = models.FloatField(default=2.5)
    repetition_count = models.PositiveIntegerField(default=0)
    next_due_at = models.DateTimeField(default=timezone.now)
    last_reviewed_at = models.DateTimeField(null=True, blank=True)
    last_outcome = models.CharField(
        max_length=16,
        choices=ReviewOutcome.choices,
        blank=True,
        default="",
    )
    # Reserved for post-MVP py-fsrs upgrade (nullable, non-breaking)
    fsrs_stability = models.FloatField(null=True, blank=True)
    fsrs_difficulty = models.FloatField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "revision_item"
        ordering = ["next_due_at", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "item_key"],
                name="uniq_user_revision_item_key",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "status", "next_due_at"]),
        ]

    def __str__(self) -> str:
        return f"RevisionItem({self.user_id}:{self.item_key}, due={self.next_due_at.date()}, {self.status})"
