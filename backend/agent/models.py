"""Persistent state and audit trace model for Foresight's deterministic agent."""

from django.conf import settings
from django.db import models

from submissions.models import Submission


class AgentRun(models.Model):
    """
    Persists a single execution of Foresight's 10-step deterministic agent workflow.

    Stores step-by-step outputs, tool invocation timings, degradation warnings,
    and improvement evaluation metrics so every decision is transparent and auditable.
    """

    class TriggerType(models.TextChoices):
        SUBMISSION_INGESTED = "SUBMISSION_INGESTED", "Submission Ingested"
        FEEDBACK_RECONCILE = "FEEDBACK_RECONCILE", "Feedback Reconcile"
        MANUAL_RERUN = "MANUAL_RERUN", "Manual Re-run"

    class Status(models.TextChoices):
        RUNNING = "running", "Running"
        COMPLETED = "completed", "Completed"
        PARTIAL_FAILURE = "partial_failure", "Partial Failure"
        FAILED = "failed", "Failed"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="agent_runs",
    )
    submission = models.ForeignKey(
        Submission,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="agent_runs",
    )
    trigger_type = models.CharField(
        max_length=32,
        choices=TriggerType.choices,
        default=TriggerType.MANUAL_RERUN,
    )
    status = models.CharField(
        max_length=24,
        choices=Status.choices,
        default=Status.RUNNING,
    )
    current_step = models.CharField(max_length=48, default="observe")
    step_outputs = models.JSONField(default=list, blank=True)
    tool_invocations = models.JSONField(default=list, blank=True)
    summary = models.JSONField(default=dict, blank=True)
    error_message = models.TextField(blank=True, default="")
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "agent_run"
        ordering = ["-started_at", "-id"]
        indexes = [
            models.Index(fields=["user", "-started_at"]),
            models.Index(fields=["user", "status"]),
        ]

    def __str__(self) -> str:
        return f"AgentRun({self.id}, user={self.user_id}, {self.trigger_type}, {self.status})"
