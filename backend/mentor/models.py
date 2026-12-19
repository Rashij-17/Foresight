"""Persistent owner-scoped sessions for Foresight's Socratic AI Mentor."""

from django.conf import settings
from django.db import models

from analysis.models import MistakeFingerprint
from submissions.models import Submission


class MentorSession(models.Model):
    """Records a grounded mentor hint exchange (local Ollama or template fallback)."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="mentor_sessions",
    )
    submission = models.ForeignKey(
        Submission,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="mentor_sessions",
    )
    fingerprint = models.ForeignKey(
        MistakeFingerprint,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="mentor_sessions",
    )
    hint_level = models.PositiveSmallIntegerField(default=1)
    provider = models.CharField(max_length=32, default="template_fallback")
    model_name = models.CharField(max_length=64, blank=True, default="deterministic-template-v1")
    is_fallback = models.BooleanField(default=True)
    user_question = models.TextField(blank=True, default="")
    guidance_text = models.TextField()
    evidence_used = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "mentor_session"
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["user", "-created_at"]),
        ]

    def __str__(self) -> str:
        return f"MentorSession({self.id}, user={self.user_id}, level={self.hint_level}, {self.provider})"
