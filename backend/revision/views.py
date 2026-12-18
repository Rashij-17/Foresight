"""API views for Phase 9 Intelligent Revision Scheduler."""

from django.http import Http404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import RevisionItem
from .scheduler import apply_review_outcome, snooze_revision_item, sync_user_revision_queue
from .serializers import (
    RevisionItemSerializer,
    RevisionReviewSerializer,
    RevisionSnoozeSerializer,
)


def _serialize_queue(items: list[RevisionItem]) -> dict:
    summary = {
        code: sum(1 for item in items if item.status == code)
        for code, _ in RevisionItem.Status.choices
    }
    return {
        "count": len(items),
        "scheduler": "sm2_mvp_fsrs_ready",
        "initial_intervals_days": [1, 3, 7, 14, 30],
        "summary": summary,
        "results": RevisionItemSerializer(items, many=True).data,
    }


class RevisionQueueView(APIView):
    """Return owner-scoped spaced repetition queue (syncs triggers automatically)."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        status_filter = request.query_params.get("status", "").strip()
        all_items = sync_user_revision_queue(request.user)
        filtered = (
            [item for item in all_items if item.status == status_filter]
            if status_filter
            else all_items
        )
        payload = _serialize_queue(all_items)
        payload["count"] = len(filtered)
        payload["results"] = RevisionItemSerializer(filtered, many=True).data
        return Response(payload, status=status.HTTP_200_OK)


class RevisionSyncView(APIView):
    """Manually trigger synchronization of failed problems, recurring mistakes, and decaying concepts."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        items = sync_user_revision_queue(request.user)
        return Response(_serialize_queue(items), status=status.HTTP_200_OK)


class RevisionReviewView(APIView):
    """Record a spaced repetition review outcome (clean / hint / failed)."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request, pk: int) -> Response:
        item = (
            RevisionItem.objects.filter(user=request.user, pk=pk)
            .select_related("problem", "fingerprint", "concept")
            .first()
        )
        if item is None:
            raise Http404("Revision item not found.")

        serializer = RevisionReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated = apply_review_outcome(item, serializer.validated_data["outcome"])
        return Response(RevisionItemSerializer(updated).data, status=status.HTTP_200_OK)


class RevisionSnoozeView(APIView):
    """Temporarily snooze a revision item by 1..14 days."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request, pk: int) -> Response:
        item = (
            RevisionItem.objects.filter(user=request.user, pk=pk)
            .select_related("problem", "fingerprint", "concept")
            .first()
        )
        if item is None:
            raise Http404("Revision item not found.")

        serializer = RevisionSnoozeSerializer(data=request.data or {})
        serializer.is_valid(raise_exception=True)
        updated = snooze_revision_item(item, serializer.validated_data["days"])
        return Response(RevisionItemSerializer(updated).data, status=status.HTTP_200_OK)
