"""API views for Phase 12 consent-gated local ML mistake classifier."""

from django.http import Http404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from submissions.models import Submission

from .models import MLModelRun
from .serializers import MLModelRunSerializer, MLPredictSerializer, MLTrainSerializer
from .trainer import (
    MIN_DISTINCT_PROBLEMS,
    MIN_SAMPLES,
    ConsentRequiredError,
    InsufficientTrainingDataError,
    collect_labeled_dataset,
    has_ml_consent,
    is_sklearn_available,
    predict_submission_category,
    train_user_classifier,
)


class MLStatusView(APIView):
    """Report consent flag, eligible labeled sample counts, and latest promoted run."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        consent = has_ml_consent(request.user)
        X, y, groups = collect_labeled_dataset(request.user) if consent else ([], [], [])
        latest = MLModelRun.objects.filter(user=request.user).first()
        return Response(
            {
                "sklearn_available": is_sklearn_available(),
                "consent_enabled": consent,
                "eligible_samples": len(X),
                "distinct_problems": len(set(groups)),
                "distinct_classes": len(set(y)),
                "min_required_samples": MIN_SAMPLES,
                "min_required_problems": MIN_DISTINCT_PROBLEMS,
                "latest_run": MLModelRunSerializer(latest).data if latest else None,
            },
            status=status.HTTP_200_OK,
        )


class MLTrainView(APIView):
    """Train and group-validate a local scikit-learn classifier (consent required)."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        serializer = MLTrainSerializer(data=request.data or {})
        serializer.is_valid(raise_exception=True)

        try:
            run = train_user_classifier(
                request.user,
                algorithm=serializer.validated_data["algorithm"],
            )
        except ConsentRequiredError as exc:
            return Response({"detail": str(exc), "consent_required": True}, status=status.HTTP_403_FORBIDDEN)
        except InsufficientTrainingDataError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except RuntimeError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        return Response(MLModelRunSerializer(run).data, status=status.HTTP_201_CREATED)


class MLPredictView(APIView):
    """Return an advisory ML prediction for an owner-scoped submission."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        serializer = MLPredictSerializer(data=request.data or {})
        serializer.is_valid(raise_exception=True)

        sub = Submission.objects.filter(
            user=request.user, pk=serializer.validated_data["submission_id"]
        ).first()
        if sub is None:
            raise Http404("Submission not found.")

        try:
            prediction = predict_submission_category(request.user, sub)
        except ConsentRequiredError as exc:
            return Response(
                {"available": False, "consent_required": True, "detail": str(exc)},
                status=status.HTTP_403_FORBIDDEN,
            )
        if prediction is None:
            return Response(
                {"available": False, "detail": "No promoted ML model trained yet."},
                status=status.HTTP_200_OK,
            )
        return Response({"available": True, **prediction}, status=status.HTTP_200_OK)
