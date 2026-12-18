"""Serializers for mistake taxonomy, static analysis summaries, and findings."""

from rest_framework import serializers

from .models import (
    MistakeCategory,
    MistakeFingerprint,
    MistakeHistorySnapshot,
    SubmissionAnalysis,
    SubmissionMistake,
)


class MistakeCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = MistakeCategory
        fields = ("id", "code", "name", "default_layer", "is_verdict_category", "description")


class SubmissionAnalysisSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubmissionAnalysis
        fields = (
            "id",
            "analyzer_version",
            "tools_used",
            "tool_warnings",
            "estimated_time_complexity",
            "estimated_space_complexity",
            "complexity_reason",
            "ast_metrics",
            "analyzed_at",
        )


class SubmissionMistakeSerializer(serializers.ModelSerializer):
    category_code = serializers.CharField(source="category.code", read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)
    reclassified_category_code = serializers.CharField(
        source="reclassified_category.code",
        read_only=True,
        default=None,
    )
    problem_title = serializers.CharField(source="submission.problem.title", read_only=True)
    problem_external_id = serializers.CharField(
        source="submission.problem.external_id", read_only=True
    )
    platform = serializers.CharField(source="submission.platform", read_only=True)
    verdict = serializers.CharField(source="submission.verdict", read_only=True)

    class Meta:
        model = SubmissionMistake
        fields = (
            "id",
            "submission_id",
            "problem_title",
            "problem_external_id",
            "platform",
            "verdict",
            "category_code",
            "category_name",
            "epistemic_layer",
            "source_tool",
            "rule_code",
            "confidence",
            "evidence_level",
            "start_line",
            "end_line",
            "evidence_payload",
            "explanation",
            "corrective_action",
            "user_feedback_status",
            "reclassified_category_code",
            "fingerprint_id",
            "algorithmic_pattern",
            "ast_signature",
            "created_at",
        )


class MistakeHistorySnapshotSerializer(serializers.ModelSerializer):
    class Meta:
        model = MistakeHistorySnapshot
        fields = (
            "id",
            "window_date",
            "occurrences_in_window",
            "independent_attempts_in_window",
            "lifecycle_status",
        )


class MistakeFingerprintSerializer(serializers.ModelSerializer):
    category_code = serializers.CharField(source="category.code", read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)

    class Meta:
        model = MistakeFingerprint
        fields = (
            "id",
            "category_code",
            "category_name",
            "canonical_key",
            "fingerprint_hash",
            "title",
            "algorithmic_pattern",
            "related_concepts",
            "verdict_contexts",
            "lifecycle_status",
            "severity",
            "evidence_confidence",
            "occurrence_count",
            "distinct_problem_count",
            "independent_clean_streak",
            "manual_revision_marked",
            "is_dismissed",
            "user_note",
            "first_seen_at",
            "last_seen_at",
            "last_clean_attempt_at",
            "updated_at",
        )


class MistakeFingerprintDetailSerializer(MistakeFingerprintSerializer):
    history_snapshots = MistakeHistorySnapshotSerializer(many=True, read_only=True)
    occurrences = serializers.SerializerMethodField()

    class Meta(MistakeFingerprintSerializer.Meta):
        fields = MistakeFingerprintSerializer.Meta.fields + (
            "feature_vector",
            "normalized_ast_tokens",
            "history_snapshots",
            "occurrences",
        )

    def get_occurrences(self, obj: MistakeFingerprint) -> list[dict]:
        rows = (
            obj.occurrences.select_related(
                "category", "reclassified_category", "submission__problem"
            )
            .exclude(user_feedback_status=SubmissionMistake.FeedbackStatus.DISMISSED)
            .order_by("-submission__submitted_at", "-id")[:50]
        )
        return SubmissionMistakeSerializer(rows, many=True).data


class FingerprintActionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(
        choices=("confirm", "dismiss", "restore", "mark_revision", "update_note")
    )
    user_note = serializers.CharField(required=False, allow_blank=True, default="")


class FindingFeedbackSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=("confirm", "dismiss", "reclassify"))
    category_code = serializers.CharField(required=False, allow_blank=True, default="")

    def validate(self, attrs: dict) -> dict:
        if attrs["action"] == "reclassify" and not attrs.get("category_code", "").strip():
            raise serializers.ValidationError(
                "category_code is required when action is 'reclassify'."
            )
        return attrs
