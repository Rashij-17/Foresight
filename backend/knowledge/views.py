"""API views for personalized Knowledge Map, topic proficiency, and weakness diagnostics."""

from django.http import Http404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from analysis.serializers import MistakeFingerprintSerializer

from .estimator import (
    build_concept_detail_payload,
    build_knowledge_map_payload,
    recompute_user_knowledge_map,
)
from .models import Concept


class KnowledgeMapView(APIView):
    """Return owner-scoped 18-concept Knowledge Map with optional platform filter."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        platform = request.query_params.get("platform", "all")
        payload = build_knowledge_map_payload(request.user, platform=platform)
        return Response(payload, status=status.HTTP_200_OK)


class KnowledgeRecomputeView(APIView):
    """Recompute all 18 canonical concept scores for the authenticated learner."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        platform = request.query_params.get("platform", "all")
        recompute_user_knowledge_map(request.user)
        payload = build_knowledge_map_payload(request.user, platform=platform)
        return Response(payload, status=status.HTTP_200_OK)


class ConceptDetailView(APIView):
    """Inspect a single canonical concept's breakdown, questions, prerequisites, mistakes, and recommendations."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, slug: str) -> Response:
        platform = request.query_params.get("platform", "all")
        try:
            data = build_concept_detail_payload(request.user, slug, platform=platform)
        except Concept.DoesNotExist as exc:
            raise Http404(str(exc)) from exc

        related_fps = data.pop("related_fingerprints_qs", [])
        data["related_fingerprints"] = MistakeFingerprintSerializer(related_fps, many=True).data
        return Response(data, status=status.HTTP_200_OK)
