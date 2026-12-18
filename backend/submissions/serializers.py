"""Serializers for normalized submission tracking and authorized fallback imports."""

from datetime import datetime, timezone

from rest_framework import serializers

from platforms.models import PlatformChoice
from platforms.serializers import ProblemSerializer

from .models import MAX_SOURCE_CODE_BYTES, Submission


class SubmissionListSerializer(serializers.ModelSerializer):
    """Lightweight submission row serializer for tables and feeds."""

    problem = ProblemSerializer(read_only=True)
    has_source_code = serializers.SerializerMethodField()

    class Meta:
        model = Submission
        fields = (
            "id",
            "platform",
            "external_submission_id",
            "client_submission_uuid",
            "import_source",
            "problem",
            "raw_language",
            "language",
            "raw_verdict",
            "verdict",
            "passed_test_count",
            "runtime_ms",
            "memory_kb",
            "attempt_sequence",
            "is_contest_submission",
            "has_source_code",
            "analysis_status",
            "submitted_at",
            "created_at",
        )

    def get_has_source_code(self, obj: Submission) -> bool:
        return bool(obj.source_code)


class SubmissionDetailSerializer(SubmissionListSerializer):
    """Full submission serializer including untrusted source_code text."""

    class Meta(SubmissionListSerializer.Meta):
        fields = SubmissionListSerializer.Meta.fields + (
            "source_code",
            "source_code_sha256",
        )


class ManualSubmissionSerializer(serializers.Serializer):
    """Validates manual entry, URL-assisted entry, or uploaded source file ingestion."""

    platform = serializers.ChoiceField(choices=PlatformChoice.choices, required=False)
    problem_url = serializers.URLField(max_length=500, required=False, allow_blank=True)
    external_id = serializers.CharField(max_length=128, required=False, allow_blank=True)
    title = serializers.CharField(max_length=255, required=False, allow_blank=True)
    difficulty = serializers.CharField(max_length=64, required=False, allow_blank=True)
    constraints_summary = serializers.CharField(max_length=500, required=False, allow_blank=True)
    tags = serializers.ListField(
        child=serializers.CharField(max_length=64),
        required=False,
        default=list,
    )
    language = serializers.ChoiceField(choices=Submission.Language.choices, default="cpp")
    verdict = serializers.ChoiceField(choices=Submission.Verdict.choices, default="WA")
    passed_test_count = serializers.IntegerField(min_value=0, required=False, allow_null=True)
    runtime_ms = serializers.IntegerField(min_value=0, required=False, allow_null=True)
    memory_kb = serializers.IntegerField(min_value=0, required=False, allow_null=True)
    submitted_at = serializers.DateTimeField(required=False)
    external_submission_id = serializers.CharField(max_length=64, required=False, allow_blank=True)
    is_contest_submission = serializers.BooleanField(default=False)
    source_code = serializers.CharField(required=False, allow_blank=True, allow_null=True)

    def validate_source_code(self, value: str | None) -> str | None:
        if value and len(value.encode("utf-8")) > MAX_SOURCE_CODE_BYTES:
            raise serializers.ValidationError(
                f"Source code exceeds {MAX_SOURCE_CODE_BYTES // 1024} KB limit."
            )
        return value

    def validate(self, attrs: dict) -> dict:
        if not attrs.get("title") and not attrs.get("external_id") and not attrs.get("problem_url"):
            raise serializers.ValidationError(
                "Provide at least a problem title, problem ID, or problem URL."
            )
        if "submitted_at" not in attrs:
            attrs["submitted_at"] = datetime.now(tz=timezone.utc)
        return attrs


class AttachSourceCodeSerializer(serializers.Serializer):
    """Attach source code onto an existing synced submission."""

    source_code = serializers.CharField(required=True, allow_blank=False)

    def validate_source_code(self, value: str) -> str:
        if len(value.encode("utf-8")) > MAX_SOURCE_CODE_BYTES:
            raise serializers.ValidationError(
                f"Source code exceeds {MAX_SOURCE_CODE_BYTES // 1024} KB limit."
            )
        if not value.strip():
            raise serializers.ValidationError("Source code cannot be empty.")
        return value


class SyncCaptureSerializer(ManualSubmissionSerializer):
    """Idempotent payload from Foresight Sync MV3 extension, Workspace, or VS Code companion."""

    client_submission_uuid = serializers.CharField(max_length=64, required=True)
    import_source = serializers.ChoiceField(
        choices=(
            Submission.ImportSource.BROWSER_EXTENSION,
            Submission.ImportSource.WORKSPACE,
            Submission.ImportSource.VSCODE_COMPANION,
        ),
        default=Submission.ImportSource.BROWSER_EXTENSION,
    )
    auto_analyze = serializers.BooleanField(default=True)

