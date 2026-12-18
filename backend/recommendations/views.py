"""API views for zero-LLM personalized problem recommendations."""

from django.http import Http404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from .engine import _load_ranking_weights, generate_user_recommendations
from .models import RecommendationItem
from .serializers import RecommendationFeedbackSerializer, RecommendationItemSerializer

ACTION_TO_STATUS = {
    "accept": RecommendationItem.Status.ACCEPTED,
    "dismiss": RecommendationItem.Status.DISMISSED,
    "complete": RecommendationItem.Status.COMPLETED,
    "reset": RecommendationItem.Status.PENDING,
}


def _serialize_recommendation_list(user, items: list[RecommendationItem]) -> dict:
    summary = {
        code: sum(1 for item in items if item.status == code)
        for code, _ in RecommendationItem.Status.choices
    }
    return {
        "count": len(items),
        "formula": (
            "w1*MistakeMatch + w2*WeaknessUrgency + w3*DifficultyFit "
            "+ w4*ContentSim + w5*RevisionPriority - w6*RecencyPenalty"
        ),
        "ranking_weights": _load_ranking_weights(user),
        "summary": summary,
        "results": RecommendationItemSerializer(items, many=True).data,
    }


class RecommendationListView(APIView):
    """List owner-scoped ranked recommendations (auto-generated on cold start)."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        status_filter = request.query_params.get("status", "").strip()
        concept_filter = request.query_params.get("concept", "").strip()
        raw_limit = request.query_params.get("limit", "12").strip()
        try:
            limit = max(1, min(30, int(raw_limit)))
        except ValueError:
            limit = 12

        qs = RecommendationItem.objects.filter(user=request.user).select_related("problem")
        if not qs.exists():
            generate_user_recommendations(request.user, limit=limit)
            qs = RecommendationItem.objects.filter(user=request.user).select_related("problem")

        all_items = list(qs.order_by("-score", "id"))
        filtered = all_items
        if status_filter:
            filtered = [item for item in filtered if item.status == status_filter]
        if concept_filter:
            filtered = [item for item in filtered if concept_filter in (item.target_concepts or [])]

        payload = _serialize_recommendation_list(request.user, all_items)
        payload["count"] = len(filtered[:limit])
        payload["results"] = RecommendationItemSerializer(filtered[:limit], many=True).data
        return Response(payload, status=status.HTTP_200_OK)


class RecommendationRefreshView(APIView):
    """Recompute fresh ranked recommendations using current mistakes, mastery, and weights."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        raw_limit = request.data.get("limit", 12) if isinstance(request.data, dict) else 12
        try:
            limit = max(1, min(30, int(raw_limit)))
        except (TypeError, ValueError):
            limit = 12

        items = generate_user_recommendations(request.user, limit=limit)
        return Response(
            _serialize_recommendation_list(request.user, items),
            status=status.HTTP_200_OK,
        )


class RecommendationFeedbackView(APIView):
    """Record explicit learner feedback on a recommendation (accept/dismiss/complete/reset)."""

    permission_classes = [IsAuthenticated]

    def patch(self, request: Request, pk: int) -> Response:
        rec = (
            RecommendationItem.objects.filter(user=request.user, pk=pk)
            .select_related("problem")
            .first()
        )
        if rec is None:
            raise Http404("Recommendation not found.")

        serializer = RecommendationFeedbackSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        action = serializer.validated_data["action"]
        rec.status = ACTION_TO_STATUS[action]
        rec.save(update_fields=["status", "generated_at"])

        return Response(
            RecommendationItemSerializer(rec).data,
            status=status.HTTP_200_OK,
        )
