"""Models for connected coding platform accounts and normalized problem catalog."""

from django.conf import settings
from django.db import models
from django.db.models import Q


class PlatformChoice(models.TextChoices):
    CODEFORCES = "codeforces", "Codeforces"
    LEETCODE = "leetcode", "LeetCode"
    CODECHEF = "codechef", "CodeChef"
    GEEKSFORGEEKS = "geeksforgeeks", "GeeksforGeeks"
    HACKERRANK = "hackerrank", "HackerRank"
    ATCODER = "atcoder", "AtCoder"
    OTHER = "other", "Other"


class PlatformAccount(models.Model):
    """Links a Foresight user to an external coding platform handle."""

    class SyncStatus(models.TextChoices):
        IDLE = "idle", "Idle"
        SYNCING = "syncing", "Syncing"
        SYNCED = "synced", "Synced"
        PARTIAL = "partial", "Partial History"
        ERROR = "error", "Error"
        MANUAL_ONLY = "manual_only", "Manual Import Only"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="platform_accounts",
    )
    platform = models.CharField(max_length=24, choices=PlatformChoice.choices)
    handle = models.CharField(max_length=120)
    encrypted_api_key = models.TextField(blank=True, default="")
    encrypted_api_secret = models.TextField(blank=True, default="")
    include_sources_consent = models.BooleanField(default=False)
    sync_status = models.CharField(
        max_length=20,
        choices=SyncStatus.choices,
        default=SyncStatus.IDLE,
    )
    last_error = models.TextField(blank=True, default="")
    last_synced_submission_id = models.CharField(max_length=64, blank=True, default="")
    last_synced_at = models.DateTimeField(null=True, blank=True)
    profile_metadata = models.JSONField(default=dict, blank=True)
    sync_metadata = models.JSONField(default=dict, blank=True)
    rating_history = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "platforms_account"
        ordering = ["platform", "handle"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "platform", "handle"],
                name="uniq_user_platform_handle",
            )
        ]

    @property
    def has_api_credentials(self) -> bool:
        return bool(self.encrypted_api_key and self.encrypted_api_secret)

    def __str__(self) -> str:
        return f"{self.user.username}:{self.platform}:{self.handle}"


class Problem(models.Model):
    """Unified problem catalog shared across official APIs and manual imports."""

    platform = models.CharField(max_length=24, choices=PlatformChoice.choices)
    external_id = models.CharField(max_length=128, blank=True, default="")
    numeric_id = models.CharField(max_length=32, blank=True, default="")
    title = models.CharField(max_length=255)
    canonical_url = models.URLField(max_length=500, blank=True, default="")
    difficulty_label = models.CharField(max_length=64, blank=True, default="")
    difficulty_numeric = models.PositiveIntegerField(null=True, blank=True)
    constraints_summary = models.CharField(max_length=500, blank=True, default="")
    raw_tags = models.JSONField(default=list, blank=True)
    solved_count = models.PositiveIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "platforms_problem"
        ordering = ["platform", "external_id", "title"]
        constraints = [
            models.UniqueConstraint(
                fields=["platform", "external_id"],
                condition=Q(external_id__gt=""),
                name="uniq_platform_external_problem_id",
            )
        ]

    def __str__(self) -> str:
        ident = self.external_id or self.title
        return f"[{self.platform}] {ident}"
