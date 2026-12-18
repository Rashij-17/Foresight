"""DRF serializers for Phase 8 personalized recommendations."""

from rest_framework import serializers

from platforms.serializers import ProblemSerializer

from .models import RecommendationItem


class RecommendationItemSerializer(serializers.ModelSerializer):
    problem = ProblemSerializer(read_only=True)

    class Meta:
        model = RecommendationItem
        fields = [
            "id",
            "problem",
            "score",
            "score_breakdown",
            "target_concepts",
            "matched_fingerprint_ids",
            "prerequisite_redirect_from",
            "reason",
            "status",
            "generated_at",
            "created_at",
        ]


class RecommendationFeedbackSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["accept", "dismiss", "complete", "reset"])
