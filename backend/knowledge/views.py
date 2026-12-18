"""API views for personalized Knowledge Map, topic proficiency, and weakness diagnostics."""

from collections import defaultdict

from django.http import Http404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from analysis.serializers import MistakeFingerprintSerializer

from .estimator import (
    BASELINE_PROFICIENCY,
    PRIOR_ALPHA_0,
    RECENCY_LAMBDA_PER_DAY,
    build_concept_detail_payload,
    recompute_user_knowledge_map,
)
from .models import Concept, ConceptPrerequisite, UserConceptMastery
from .serializers import UserConceptMasterySerializer
from .taxonomy import ensure_concepts_seeded


def _build_prereq_map() -> dict[int, list[str]]:
    edges = ConceptPrerequisite.objects.select_related("prerequisite").all()
    mapping: dict[int, list[str]] = defaultdict(list)
    for edge in edges:
        mapping[edge.concept_id].append(edge.prerequisite.slug)
    return mapping


def _serialize_map_response(user, masteries: list[UserConceptMastery]) -> dict:
    prereq_map = _build_prereq_map()
    summary = {
        code: sum(1 for m in masteries if m.diagnostic_status == code)
        for code, _ in UserConceptMastery.DiagnosticStatus.choices
    }
    return {
        "concept_count": len(masteries),
        "formula_metadata": {
            "alpha0": PRIOR_ALPHA_0,
            "baseline_percent": round(BASELINE_PROFICIENCY * 100.0, 1),
            "recency_lambda_per_day": RECENCY_LAMBDA_PER_DAY,
            "confidence_rule": "1 - exp(-0.25 * distinct_problems)",
        },
        "summary": summary,
        "concepts": UserConceptMasterySerializer(
            masteries,
            many=True,
            context={"prereq_map": prereq_map},
        ).data,
    }


class KnowledgeMapView(APIView):
    """Return owner-scoped 18-concept Knowledge Map and diagnostic mastery states."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        ensure_concepts_seeded()
        masteries = list(
            UserConceptMastery.objects.filter(user=request.user)
            .select_related("concept")
            .order_by("concept__difficulty_tier", "concept__id")
        )
        if len(masteries) < Concept.objects.count():
            masteries = recompute_user_knowledge_map(request.user)
        return Response(_serialize_map_response(request.user, masteries), status=status.HTTP_200_OK)


class KnowledgeRecomputeView(APIView):
    """Recompute all 18 canonical concept scores for the authenticated learner."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        masteries = recompute_user_knowledge_map(request.user)
        return Response(_serialize_map_response(request.user, masteries), status=status.HTTP_200_OK)


class ConceptDetailView(APIView):
    """Inspect a single canonical concept's proficiency formula breakdown, prerequisites, and fingerprints."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, slug: str) -> Response:
        try:
            mastery, prerequisites, related_fps = build_concept_detail_payload(
                request.user, slug
            )
        except Concept.DoesNotExist as exc:
            raise Http404(str(exc)) from exc

        prereq_map = _build_prereq_map()
        data = UserConceptMasterySerializer(
            mastery,
            context={"prereq_map": prereq_map},
        ).data
        data["prerequisite_details"] = prerequisites
        data["related_fingerprints"] = MistakeFingerprintSerializer(related_fps, many=True).data
        return Response(data, status=status.HTTP_200_OK)
