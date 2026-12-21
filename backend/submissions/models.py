"""Normalized submission tracking model preserving NULL vs zero telemetry."""

import hashlib

from django.conf import settings
from django.db import models
from django.db.models import Q

from platforms.models import PlatformAccount, PlatformChoice, Problem

MAX_SOURCE_CODE_BYTES = 100 * 1024  # 100 KB untrusted text cap


def compute_source_sha256(source_code: str | None) -> str:
    """Compute SHA-256 hex digest of normalized source text for deduplication."""
    if not source_code:
        return ""
    normalized = source_code.replace("\r\n", "\n").strip()
    if not normalized:
        return ""
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


class Submission(models.Model):
    """
    Normalized coding submission record owned by a single user.

    Unavailable telemetry fields (passed_test_count, runtime_ms, memory_kb)
    remain SQL NULL rather than 0 so missing data is never misrepresented.
    """

    class Language(models.TextChoices):
        CPP = "cpp", "C++"
        PYTHON = "python", "Python"
        JAVA = "java", "Java"
        JAVASCRIPT = "javascript", "JavaScript"
        OTHER = "other", "Other"

    class Verdict(models.TextChoices):
        AC = "AC", "Accepted"
        WA = "WA", "Wrong Answer"
        TLE = "TLE", "Time Limit Exceeded"
        MLE = "MLE", "Memory Limit Exceeded"
        RE = "RE", "Runtime Error"
        CE = "CE", "Compilation Error"
        PARTIAL = "PARTIAL", "Partial"
        UNKNOWN = "UNKNOWN", "Unknown"

    class ImportSource(models.TextChoices):
        CODEFORCES_API = "codeforces_api", "Codeforces Official API"
        MANUAL_ENTRY = "manual_entry", "Manual Entry"
        FILE_UPLOAD = "file_upload", "Source File Upload"
        CSV_IMPORT = "csv_import", "CSV Import"
        JSON_IMPORT = "json_import", "Authorized JSON Import"
        URL_IMPORT = "url_import", "Problem URL Import"
        BROWSER_EXTENSION = "browser_extension", "Foresight Sync Extension"
        LEETCODE_HISTORY = "leetcode_history", "LeetCode History Import"
        WORKSPACE = "workspace", "Foresight Practice Workspace"
        VSCODE_COMPANION = "vscode_companion", "VS Code Companion"

    class AnalysisStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        METADATA_ONLY = "metadata_only", "Metadata Only (No Source)"
        ANALYZED = "analyzed", "Analyzed"
        FAILED = "failed", "Failed"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="submissions",
    )
    problem = models.ForeignKey(
        Problem,
        on_delete=models.CASCADE,
        related_name="submissions",
    )
    platform_account = models.ForeignKey(
        PlatformAccount,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="submissions",
    )
    platform = models.CharField(max_length=24, choices=PlatformChoice.choices)
    external_submission_id = models.CharField(max_length=64, blank=True, default="")
    client_submission_uuid = models.CharField(max_length=64, blank=True, default="")
    import_source = models.CharField(max_length=24, choices=ImportSource.choices)
    raw_language = models.CharField(max_length=64, blank=True, default="")
    language = models.CharField(max_length=16, choices=Language.choices, default=Language.CPP)
    raw_verdict = models.CharField(max_length=64, blank=True, default="")
    verdict = models.CharField(max_length=16, choices=Verdict.choices, default=Verdict.UNKNOWN)

    # Nullable telemetry: None means unavailable; 0 means measured zero.
    passed_test_count = models.IntegerField(null=True, blank=True)
    runtime_ms = models.IntegerField(null=True, blank=True)
    memory_kb = models.IntegerField(null=True, blank=True)

    attempt_sequence = models.PositiveIntegerField(default=1)
    is_contest_submission = models.BooleanField(default=False)
    source_code = models.TextField(null=True, blank=True)
    source_code_sha256 = models.CharField(max_length=64, blank=True, default="")
    analysis_status = models.CharField(
        max_length=20,
        choices=AnalysisStatus.choices,
        default=AnalysisStatus.METADATA_ONLY,
    )
    submitted_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "submissions_submission"
        ordering = ["-submitted_at", "-id"]
        indexes = [
            models.Index(fields=["user", "-submitted_at"]),
            models.Index(fields=["user", "verdict"]),
            models.Index(fields=["user", "problem"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "platform", "external_submission_id"],
                condition=Q(external_submission_id__gt=""),
                name="uniq_user_platform_external_submission",
            ),
            models.UniqueConstraint(
                fields=["user", "client_submission_uuid"],
                condition=Q(client_submission_uuid__gt=""),
                name="uniq_user_client_submission_uuid",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.user.username} {self.problem} [{self.verdict}] #{self.attempt_sequence}"


class HistoricalProblemProgress(models.Model):
    """
    Historical solved/attempted problem coverage record decoupled from detailed
    Submission attempts so missing timestamps, attempt counts, and verdicts are
    NEVER fabricated or allowed to distort accuracy / first-attempt metrics.
    """

    class Status(models.TextChoices):
        SOLVED = "solved", "Solved"
        ATTEMPTED = "attempted", "Attempted"
        UNKNOWN = "unknown", "Unknown"

    class Source(models.TextChoices):
        EXTENSION_HISTORY = "extension_history", "Chrome Extension History Import"
        JSON_IMPORT = "json_import", "Bulk JSON Import"
        CSV_IMPORT = "csv_import", "Bulk CSV Import"
        PUBLIC_API = "public_api", "Public Recent AC API"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="historical_progress",
    )
    problem = models.ForeignKey(
        Problem,
        on_delete=models.CASCADE,
        related_name="historical_progress",
    )
    platform_account = models.ForeignKey(
        PlatformAccount,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="historical_progress",
    )
    platform = models.CharField(max_length=24, choices=PlatformChoice.choices)
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.SOLVED,
    )
    solved = models.BooleanField(default=True)
    # Nullable honesty: SQL NULL means unknown/unavailable (never fabricated).
    solved_at = models.DateTimeField(null=True, blank=True)
    attempt_count = models.PositiveIntegerField(null=True, blank=True)
    primary_language = models.CharField(max_length=32, blank=True, default="")
    import_source = models.CharField(
        max_length=24,
        choices=Source.choices,
        default=Source.JSON_IMPORT,
    )
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "submissions_historical_progress"
        ordering = ["-updated_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "problem"],
                name="uniq_user_historical_problem_progress",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "platform"]),
            models.Index(fields=["user", "solved"]),
        ]

    def __str__(self) -> str:
        return f"{self.user_id}::{self.platform}:{self.problem.external_id} [{self.status}]"
