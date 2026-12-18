"""Models for canonical DSA concepts, prerequisites, problem mapping, and user mastery."""

from django.conf import settings
from django.db import models

from submissions.models import Problem


class Concept(models.Model):
    """Canonical programming/DSA concept node in Foresight's knowledge graph."""

    slug = models.SlugField(max_length=64, unique=True)
    name = models.CharField(max_length=100)
    group_name = models.CharField(max_length=64)
    difficulty_tier = models.PositiveSmallIntegerField(default=1)
    description = models.TextField(blank=True, default="")

    class Meta:
        db_table = "knowledge_concept"
        ordering = ["difficulty_tier", "id"]

    def __str__(self) -> str:
        return f"{self.name} (Tier {self.difficulty_tier})"


class ConceptPrerequisite(models.Model):
    """Directed prerequisite edge: `prerequisite` supports learning `concept`."""

    concept = models.ForeignKey(
        Concept,
        on_delete=models.CASCADE,
        related_name="prerequisite_links",
    )
    prerequisite = models.ForeignKey(
        Concept,
        on_delete=models.CASCADE,
        related_name="unlocks_links",
    )
    weight = models.FloatField(default=1.0)

    class Meta:
        db_table = "knowledge_concept_prerequisite"
        constraints = [
            models.UniqueConstraint(
                fields=["concept", "prerequisite"],
                name="uniq_concept_prerequisite",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.prerequisite.slug} -> {self.concept.slug}"


class ProblemConcept(models.Model):
    """Normalized bridge between platform Problem tags and canonical Concepts."""

    problem = models.ForeignKey(
        Problem,
        on_delete=models.CASCADE,
        related_name="concept_links",
    )
    concept = models.ForeignKey(
        Concept,
        on_delete=models.CASCADE,
        related_name="problem_links",
    )

    class Meta:
        db_table = "knowledge_problem_concept"
        constraints = [
            models.UniqueConstraint(
                fields=["problem", "concept"],
                name="uniq_problem_concept",
            ),
        ]


class UserConceptMastery(models.Model):
    """
    Documented Bayesian-smoothed topic proficiency & diagnostic weakness classification
    for a single (user, concept) pair.
    """

    class DiagnosticStatus(models.TextChoices):
        INSUFFICIENT_DATA = "INSUFFICIENT_DATA", "Insufficient Data"
        LIMITED_PRACTICE = "LIMITED_PRACTICE", "Limited Practice"
        CONCEPTUAL_WEAKNESS = "CONCEPTUAL_WEAKNESS", "Conceptual Weakness"
        IMPLEMENTATION_WEAKNESS = "IMPLEMENTATION_WEAKNESS", "Implementation Weakness"
        PROFICIENT = "PROFICIENT", "Proficient"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="concept_masteries",
    )
    concept = models.ForeignKey(
        Concept,
        on_delete=models.CASCADE,
        related_name="user_masteries",
    )
    proficiency_score = models.FloatField(default=35.0)
    evidence_confidence = models.FloatField(default=0.0)
    diagnostic_status = models.CharField(
        max_length=32,
        choices=DiagnosticStatus.choices,
        default=DiagnosticStatus.INSUFFICIENT_DATA,
    )
    attempts_count = models.PositiveIntegerField(default=0)
    distinct_problems_count = models.PositiveIntegerField(default=0)
    accepted_count = models.PositiveIntegerField(default=0)
    mistake_count = models.PositiveIntegerField(default=0)
    recurring_fingerprint_count = models.PositiveIntegerField(default=0)
    score_breakdown = models.JSONField(default=dict, blank=True)
    last_practiced_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "knowledge_user_concept_mastery"
        ordering = ["concept__difficulty_tier", "concept__id"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "concept"],
                name="uniq_user_concept_mastery",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "diagnostic_status"]),
        ]

    def __str__(self) -> str:
        return f"{self.user_id} :: {self.concept.slug} ({self.proficiency_score:.1f}%, {self.diagnostic_status})"
