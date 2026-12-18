"""DRF serializers for Phase 9 spaced repetition revision queue."""

from rest_framework import serializers

from platforms.serializers import ProblemSerializer

from .models import RevisionItem


class RevisionItemSerializer(serializers.ModelSerializer):
    problem = ProblemSerializer(read_only=True)
    concept_slug = serializers.CharField(source="concept.slug", read_only=True, default=None)
    concept_name = serializers.CharField(source="concept.name", read_only=True, default=None)
    is_overdue = serializers.SerializerMethodField()

    class Meta:
        model = RevisionItem
        fields = [
            "id",
            "trigger_type",
            "item_key",
            "title",
            "reason",
            "problem",
            "fingerprint_id",
            "concept_slug",
            "concept_name",
            "status",
            "interval_days",
            "ease_factor",
            "repetition_count",
            "next_due_at",
            "last_reviewed_at",
            "last_outcome",
            "fsrs_stability",
            "fsrs_difficulty",
            "is_overdue",
            "created_at",
            "updated_at",
        ]

    def get_is_overdue(self, obj: RevisionItem) -> bool:
        from django.utils import timezone

        return obj.status == RevisionItem.Status.DUE and obj.next_due_at <= timezone.now()


class RevisionReviewSerializer(serializers.Serializer):
    outcome = serializers.ChoiceField(choices=["clean", "hint", "failed"])


class RevisionSnoozeSerializer(serializers.Serializer):
    days = serializers.IntegerField(min_value=1, max_value=14, default=2)
