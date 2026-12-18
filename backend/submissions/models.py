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
