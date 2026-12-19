"""Persistent training and evaluation audit log for local ML classifiers."""

from django.conf import settings
from django.db import models


class MLModelRun(models.Model):
    """Records one consent-gated, group-validated scikit-learn training run."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="ml_model_runs",
    )
    algorithm = models.CharField(max_length=48)
    sample_count = models.PositiveIntegerField(default=0)
    distinct_problems_count = models.PositiveIntegerField(default=0)
    class_count = models.PositiveIntegerField(default=0)
    consented_only = models.BooleanField(default=True)
    cv_scheme = models.CharField(max_length=32, default="GroupKFold")
    macro_f1 = models.FloatField(null=True, blank=True)
    accuracy = models.FloatField(null=True, blank=True)
    baseline_macro_f1 = models.FloatField(null=True, blank=True)
    promoted = models.BooleanField(default=False)
    metrics_json = models.JSONField(default=dict, blank=True)
    artifact_path = models.CharField(max_length=255, blank=True, default="")
    # Persistent DB binary storage for ephemeral/serverless hosts (zero external cost).
    artifact_blob = models.BinaryField(null=True, blank=True)
    artifact_sha256 = models.CharField(max_length=64, blank=True, default="")
    artifact_hmac = models.CharField(max_length=64, blank=True, default="")
    artifact_size_bytes = models.PositiveIntegerField(default=0)
    feature_schema_version = models.CharField(max_length=32, blank=True, default="v1")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "ml_model_run"
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"MLModelRun({self.id}, {self.algorithm}, f1={self.macro_f1}, promoted={self.promoted})"
