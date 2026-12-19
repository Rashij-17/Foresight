"""DRF serializers for Phase 11 Local AI Mentor."""

from rest_framework import serializers

from .models import MentorSession


class MentorSessionSerializer(serializers.ModelSerializer):
    problem_title = serializers.CharField(
        source="submission.problem.title", read_only=True, default=None
    )

    class Meta:
        model = MentorSession
        fields = [
            "id",
            "submission_id",
            "problem_title",
            "fingerprint_id",
            "hint_level",
            "provider",
            "model_name",
            "is_fallback",
            "user_question",
            "guidance_text",
            "evidence_used",
            "created_at",
        ]


class MentorAskSerializer(serializers.Serializer):
    submission_id = serializers.IntegerField(required=False, allow_null=True)
    fingerprint_id = serializers.IntegerField(required=False, allow_null=True)
    hint_level = serializers.IntegerField(min_value=1, max_value=3, default=1)
    question = serializers.CharField(required=False, allow_blank=True, max_length=1000, default="")
    prefer_template = serializers.BooleanField(required=False, default=False)
