"""DRF serializers for Phase 10 deterministic Intelligence Agent runs."""

from rest_framework import serializers

from .models import AgentRun


class AgentRunSerializer(serializers.ModelSerializer):
    class Meta:
        model = AgentRun
        fields = [
            "id",
            "submission_id",
            "trigger_type",
            "status",
            "current_step",
            "step_outputs",
            "tool_invocations",
            "summary",
            "error_message",
            "started_at",
            "completed_at",
        ]


class AgentTriggerSerializer(serializers.Serializer):
    trigger_type = serializers.ChoiceField(
        choices=[
            AgentRun.TriggerType.MANUAL_RERUN,
            AgentRun.TriggerType.SUBMISSION_INGESTED,
            AgentRun.TriggerType.FEEDBACK_RECONCILE,
        ],
        default=AgentRun.TriggerType.MANUAL_RERUN,
    )
    submission_id = serializers.IntegerField(required=False, allow_null=True)
