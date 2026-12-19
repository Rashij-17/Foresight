"""DRF serializers for Phase 13 Predictive Mistake Prevention."""

from rest_framework import serializers


class PreSubmitCheckSerializer(serializers.Serializer):
    source_code = serializers.CharField(allow_blank=True, max_length=120_000, default="")
    language = serializers.ChoiceField(
        choices=["cpp", "python", "java", "javascript", "other"],
        default="cpp",
    )
    tags = serializers.ListField(
        child=serializers.CharField(max_length=64),
        required=False,
        default=list,
    )
    is_contest_active = serializers.BooleanField(required=False, default=False)
