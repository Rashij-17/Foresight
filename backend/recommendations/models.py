"""Models for deterministic, explainable problem recommendations."""

from django.conf import settings
from django.db import models

from platforms.models import Problem


class RecommendationItem(models.Model):
    """
    A persisted, ranked problem recommendation owned by a single user.

    Stores the exact weighted score breakdown and deterministic explanation
    generated without an LLM so every recommendation is transparent and auditable.
    """

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        COMPLETED = "completed", "Completed"
        DISMISSED = "dismissed", "Dismissed"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="recommendations",
    )
    problem = models.ForeignKey(
        Problem,
        on_delete=models.CASCADE,
        related_name="recommendations",
    )
    score = models.FloatField(default=0.0)
    score_breakdown = models.JSONField(default=dict, blank=True)
    target_concepts = models.JSONField(default=list, blank=True)
    matched_fingerprint_ids = models.JSONField(default=list, blank=True)
    prerequisite_redirect_from = models.CharField(max_length=64, blank=True, default="")
    reason = models.TextField(blank=True, default="")
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.PENDING,
    )
    generated_at = models.DateTimeField(auto_now=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "recommendations_item"
        ordering = ["-score", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "problem"],
                name="uniq_user_recommendation_problem",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "status", "-score"]),
        ]

    def __str__(self) -> str:
        return f"Rec(user={self.user_id}, problem={self.problem_id}, score={self.score:.3f}, {self.status})"
