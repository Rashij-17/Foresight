"""Serializers for Knowledge Map concepts, prerequisites, and Bayesian proficiency metrics."""

from rest_framework import serializers

from .models import UserConceptMastery


class UserConceptMasterySerializer(serializers.ModelSerializer):
    slug = serializers.CharField(source="concept.slug", read_only=True)
    name = serializers.CharField(source="concept.name", read_only=True)
    group_name = serializers.CharField(source="concept.group_name", read_only=True)
    difficulty_tier = serializers.IntegerField(source="concept.difficulty_tier", read_only=True)
    description = serializers.CharField(source="concept.description", read_only=True)
    prerequisites = serializers.SerializerMethodField()

    class Meta:
        model = UserConceptMastery
        fields = (
            "id",
            "slug",
            "name",
            "group_name",
            "difficulty_tier",
            "description",
            "proficiency_score",
            "evidence_confidence",
            "diagnostic_status",
            "attempts_count",
            "distinct_problems_count",
            "accepted_count",
            "mistake_count",
            "recurring_fingerprint_count",
            "score_breakdown",
            "last_practiced_at",
            "updated_at",
            "prerequisites",
        )

    def get_prerequisites(self, obj: UserConceptMastery) -> list[str]:
        prereq_map = self.context.get("prereq_map", {})
        return prereq_map.get(obj.concept_id, [])
