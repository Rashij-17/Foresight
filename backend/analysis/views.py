"""API views for C++ static analysis execution, inspection, and user feedback."""

from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOwner
from submissions.models import Submission

from .models import EpistemicLayer, MistakeCategory, SubmissionAnalysis, SubmissionMistake
from .serializers import (
    FindingFeedbackSerializer,
    MistakeCategorySerializer,
    SubmissionAnalysisSerializer,
    SubmissionMistakeSerializer,
)
from .services import analyze_submission, apply_finding_feedback
from .taxonomy import ensure_mistake_categories_seeded


class TaxonomyListView(APIView):
    """Return seeded mistake categories and 6 epistemic layer definitions."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        ensure_mistake_categories_seeded()
        categories = MistakeCategory.objects.all()
        layers = [{"code": code, "label": label} for code, label in EpistemicLayer.choices]
        return Response(
            {
                "epistemic_layers": layers,
                "categories": MistakeCategorySerializer(categories, many=True).data,
            }
        )


class SubmissionAnalyzeView(APIView):
    """Trigger or fetch C++ static analysis and 6-layer findings for a submission."""

    permission_classes = [IsAuthenticated, IsOwner]

    def _get_submission(self, request: Request, pk: int) -> Submission:
        sub = get_object_or_404(Submission.objects.select_related("problem"), pk=pk)
        self.check_object_permissions(request, sub)
        return sub

    def get(self, request: Request, pk: int) -> Response:
        sub = self._get_submission(request, pk)
        analysis = SubmissionAnalysis.objects.filter(submission=sub).first()
        findings = SubmissionMistake.objects.filter(submission=sub).select_related(
            "category", "reclassified_category", "submission__problem"
        )
        return Response(
            {
                "submission_id": sub.id,
                "analysis_status": sub.analysis_status,
                "analysis": SubmissionAnalysisSerializer(analysis).data if analysis else None,
                "findings": SubmissionMistakeSerializer(findings, many=True).data,
            }
        )

    def post(self, request: Request, pk: int) -> Response:
        sub = self._get_submission(request, pk)
        analysis, findings = analyze_submission(sub)
        return Response(
            {
                "submission_id": sub.id,
                "analysis_status": sub.analysis_status,
                "analysis": SubmissionAnalysisSerializer(analysis).data,
                "findings": SubmissionMistakeSerializer(findings, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class MistakeFindingsListView(APIView):
    """List owner-scoped mistake findings across all analyzed submissions."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        qs = (
            SubmissionMistake.objects.filter(submission__user=request.user)
            .select_related("category", "reclassified_category", "submission__problem")
        )

        layer = request.query_params.get("epistemic_layer", "").strip().upper()
        category = request.query_params.get("category", "").strip().upper()
        feedback = request.query_params.get("feedback_status", "").strip().lower()

        if layer:
            qs = qs.filter(epistemic_layer=layer)
        if category:
            qs = qs.filter(category__code=category)
        if feedback:
            qs = qs.filter(user_feedback_status=feedback)

        total = qs.count()
        items = qs[:200]
        return Response(
            {
                "count": total,
                "results": SubmissionMistakeSerializer(items, many=True).data,
            }
        )


class FindingFeedbackView(APIView):
    """Allow owner to confirm, dismiss, or reclassify a specific finding."""

    permission_classes = [IsAuthenticated]

    def patch(self, request: Request, pk: int) -> Response:
        finding = get_object_or_404(
            SubmissionMistake.objects.select_related(
                "submission", "category", "reclassified_category", "submission__problem"
            ),
            pk=pk,
        )
        if finding.submission.user_id != request.user.id:
            return Response(
                {"detail": "You do not have permission to perform this action."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = FindingFeedbackSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            updated = apply_finding_feedback(
                finding,
                action=serializer.validated_data["action"],
                reclassified_category_code=serializer.validated_data["category_code"]
                .strip()
                .upper(),
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(SubmissionMistakeSerializer(updated).data, status=status.HTTP_200_OK)
