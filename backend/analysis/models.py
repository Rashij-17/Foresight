"""Models for 6-layer mistake taxonomy, static analysis summaries, findings, and persistent mistake memory."""

from django.conf import settings
from django.db import models

from submissions.models import Submission


class EpistemicLayer(models.TextChoices):
    CONFIRMED_VERDICT = "CONFIRMED_VERDICT", "Confirmed Platform Verdict"
    STATIC_FINDING = "STATIC_FINDING", "Static Analysis Finding"
    INFERRED_ROOT_CAUSE = "INFERRED_ROOT_CAUSE", "Inferred Root Cause"
    USER_CONFIRMED = "USER_CONFIRMED", "User-Confirmed Mistake"
    CONCEPTUAL_GAP = "CONCEPTUAL_GAP", "Conceptual Knowledge Gap"
    OPTIMIZATION_OPPORTUNITY = "OPTIMIZATION_OPPORTUNITY", "Optimization Opportunity"


class MistakeCategory(models.Model):
    """Structured mistake taxonomy category."""

    code = models.CharField(max_length=48, unique=True)
    name = models.CharField(max_length=100)
    default_layer = models.CharField(
        max_length=32,
        choices=EpistemicLayer.choices,
        default=EpistemicLayer.INFERRED_ROOT_CAUSE,
    )
    is_verdict_category = models.BooleanField(default=False)
    description = models.TextField(blank=True, default="")

    class Meta:
        db_table = "analysis_mistake_category"
        ordering = ["is_verdict_category", "code"]

    def __str__(self) -> str:
        return f"{self.code} ({self.name})"


class SubmissionAnalysis(models.Model):
    """Stores static analysis metadata, tool diagnostics, and conservative complexity estimates."""

    submission = models.OneToOneField(
        Submission,
        on_delete=models.CASCADE,
        related_name="analysis_record",
    )
    analyzer_version = models.CharField(max_length=32, default="cpp-v1.0")
    tools_used = models.JSONField(default=list, blank=True)
    tool_warnings = models.JSONField(default=list, blank=True)
    estimated_time_complexity = models.CharField(max_length=64, default="INSUFFICIENT_EVIDENCE")
    estimated_space_complexity = models.CharField(max_length=64, default="INSUFFICIENT_EVIDENCE")
    complexity_reason = models.TextField(blank=True, default="")
    ast_metrics = models.JSONField(default=dict, blank=True)
    analyzed_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "analysis_submission_analysis"

    def __str__(self) -> str:
        return f"Analysis(sub={self.submission_id}, time={self.estimated_time_complexity})"


class SubmissionMistake(models.Model):
    """Individual verdict, static finding, inferred root cause, or optimization finding."""

    class SourceTool(models.TextChoices):
        PLATFORM_API = "platform_api", "Platform Verdict"
        TREE_SITTER = "tree_sitter", "Tree-sitter AST"
        CPPCHECK = "cppcheck", "Cppcheck"
        CLANG_SA = "clang_sa", "Clang Static Analyzer"
        DSA_RULE_ENGINE = "dsa_rule_engine", "Custom DSA Rules"
        USER_INPUT = "user_input", "User Feedback"

    class EvidenceLevel(models.TextChoices):
        CONFIRMED = "confirmed", "Confirmed"
        HIGH = "high", "High"
        MEDIUM = "medium", "Medium"
        LOW = "low", "Low"
        INSUFFICIENT = "insufficient", "Insufficient Evidence"

    class FeedbackStatus(models.TextChoices):
        PENDING = "pending", "Pending Review"
        CONFIRMED = "confirmed", "Confirmed by User"
        DISMISSED = "dismissed", "Dismissed by User"
        RECLASSIFIED = "reclassified", "Reclassified by User"

    submission = models.ForeignKey(
        Submission,
        on_delete=models.CASCADE,
        related_name="mistakes",
    )
    category = models.ForeignKey(
        MistakeCategory,
        on_delete=models.PROTECT,
        related_name="findings",
    )
    epistemic_layer = models.CharField(
        max_length=32,
        choices=EpistemicLayer.choices,
    )
    source_tool = models.CharField(
        max_length=24,
        choices=SourceTool.choices,
    )
    rule_code = models.CharField(max_length=64)
    confidence = models.FloatField(default=0.5)
    evidence_level = models.CharField(
        max_length=16,
        choices=EvidenceLevel.choices,
        default=EvidenceLevel.MEDIUM,
    )
    start_line = models.PositiveIntegerField(null=True, blank=True)
    end_line = models.PositiveIntegerField(null=True, blank=True)
    evidence_payload = models.JSONField(default=dict, blank=True)
    explanation = models.TextField()
    corrective_action = models.TextField(blank=True, default="")
    user_feedback_status = models.CharField(
        max_length=16,
        choices=FeedbackStatus.choices,
        default=FeedbackStatus.PENDING,
    )
    reclassified_category = models.ForeignKey(
        MistakeCategory,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reclassified_findings",
    )
    fingerprint = models.ForeignKey(
        "MistakeFingerprint",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="occurrences",
    )
    algorithmic_pattern = models.CharField(max_length=64, blank=True, default="")
    ast_signature = models.CharField(max_length=64, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "analysis_submission_mistake"
        ordering = ["-created_at", "start_line", "id"]
        indexes = [
            models.Index(fields=["submission", "epistemic_layer"]),
            models.Index(fields=["category", "user_feedback_status"]),
            models.Index(fields=["fingerprint", "created_at"]),
        ]

    def __str__(self) -> str:
        return f"[{self.epistemic_layer}] {self.category.code} ({self.rule_code})"


class MistakeFingerprint(models.Model):
    """
    Cross-platform longitudinal pattern linking structurally similar mistakes
    across different problems and attempts for a single learner.
    """

    class LifecycleStatus(models.TextChoices):
        NEWLY_DETECTED = "newly_detected", "Newly Detected"
        RECURRING = "recurring", "Recurring"
        UNDER_REVISION = "under_revision", "Under Revision"
        IMPROVING = "improving", "Improving"
        RESOLVED = "resolved", "Resolved"
        INSUFFICIENT_EVIDENCE = "insufficient_evidence", "Insufficient Evidence"

    class Severity(models.TextChoices):
        LOW = "low", "Low"
        MEDIUM = "medium", "Medium"
        HIGH = "high", "High"
        CRITICAL = "critical", "Critical"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="mistake_fingerprints",
    )
    category = models.ForeignKey(
        MistakeCategory,
        on_delete=models.PROTECT,
        related_name="fingerprints",
    )
    canonical_key = models.CharField(max_length=128)
    fingerprint_hash = models.CharField(max_length=64)
    title = models.CharField(max_length=160)
    algorithmic_pattern = models.CharField(max_length=64, blank=True, default="")
    feature_vector = models.JSONField(default=dict, blank=True)
    normalized_ast_tokens = models.JSONField(default=list, blank=True)
    related_concepts = models.JSONField(default=list, blank=True)
    verdict_contexts = models.JSONField(default=list, blank=True)
    lifecycle_status = models.CharField(
        max_length=32,
        choices=LifecycleStatus.choices,
        default=LifecycleStatus.NEWLY_DETECTED,
    )
    severity = models.CharField(
        max_length=16,
        choices=Severity.choices,
        default=Severity.MEDIUM,
    )
    evidence_confidence = models.FloatField(default=0.5)
    occurrence_count = models.PositiveIntegerField(default=1)
    distinct_problem_count = models.PositiveIntegerField(default=1)
    independent_clean_streak = models.PositiveIntegerField(default=0)
    manual_revision_marked = models.BooleanField(default=False)
    is_dismissed = models.BooleanField(default=False)
    user_note = models.TextField(blank=True, default="")
    first_seen_at = models.DateTimeField()
    last_seen_at = models.DateTimeField()
    last_clean_attempt_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "analysis_mistake_fingerprint"
        ordering = ["-occurrence_count", "-last_seen_at", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "fingerprint_hash"],
                name="uniq_user_fingerprint_hash",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "lifecycle_status"]),
            models.Index(fields=["user", "canonical_key"]),
            models.Index(fields=["user", "category"]),
        ]

    def __str__(self) -> str:
        return f"{self.title} [{self.lifecycle_status}] (x{self.occurrence_count})"


class MistakeHistorySnapshot(models.Model):
    """Windowed daily snapshot recording recurrence and improvement history for a fingerprint."""

    fingerprint = models.ForeignKey(
        MistakeFingerprint,
        on_delete=models.CASCADE,
        related_name="history_snapshots",
    )
    window_date = models.DateField()
    occurrences_in_window = models.PositiveIntegerField(default=0)
    independent_attempts_in_window = models.PositiveIntegerField(default=0)
    lifecycle_status = models.CharField(
        max_length=32,
        choices=MistakeFingerprint.LifecycleStatus.choices,
        default=MistakeFingerprint.LifecycleStatus.NEWLY_DETECTED,
    )

    class Meta:
        db_table = "analysis_mistake_history_snapshot"
        ordering = ["window_date", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["fingerprint", "window_date"],
                name="uniq_fingerprint_window_date",
            ),
        ]

    def __str__(self) -> str:
        return f"Snapshot(fp={self.fingerprint_id}, {self.window_date}, occ={self.occurrences_in_window})"
