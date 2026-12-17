"""Models for 6-layer mistake taxonomy, static analysis summaries, and findings."""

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
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "analysis_submission_mistake"
        ordering = ["-created_at", "start_line", "id"]
        indexes = [
            models.Index(fields=["submission", "epistemic_layer"]),
            models.Index(fields=["category", "user_feedback_status"]),
        ]

    def __str__(self) -> str:
        return f"[{self.epistemic_layer}] {self.category.code} ({self.rule_code})"
