"""API views for C++ static analysis execution, inspection, and user feedback."""

from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOwner
from submissions.models import Submission

from .fingerprinting import rebuild_user_memory, recompute_fingerprint_lifecycle
from .models import (
    EpistemicLayer,
    MistakeCategory,
    MistakeFingerprint,
    SubmissionAnalysis,
    SubmissionMistake,
)
from .serializers import (
    FindingFeedbackSerializer,
    FingerprintActionSerializer,
    MistakeCategorySerializer,
    MistakeFingerprintDetailSerializer,
    MistakeFingerprintSerializer,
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


class MistakeFingerprintListView(APIView):
    """List persistent personal mistake memory fingerprints with lifecycle summary counts."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        include_dismissed = request.query_params.get("include_dismissed", "").lower() == "true"
        lifecycle_filter = request.query_params.get("lifecycle_status", "").strip().lower()
        category_filter = request.query_params.get("category", "").strip().upper()
        search = request.query_params.get("search", "").strip()

        base_qs = MistakeFingerprint.objects.filter(user=request.user).select_related("category")
        if not include_dismissed:
            base_qs = base_qs.filter(is_dismissed=False)

        summary = {
            code: base_qs.filter(lifecycle_status=code).count()
            for code, _ in MistakeFingerprint.LifecycleStatus.choices
        }

        filtered_qs = base_qs
        if lifecycle_filter:
            filtered_qs = filtered_qs.filter(lifecycle_status=lifecycle_filter)
        if category_filter:
            filtered_qs = filtered_qs.filter(category__code=category_filter)
        if search:
            filtered_qs = filtered_qs.filter(title__icontains=search)

        total = filtered_qs.count()
        items = filtered_qs[:100]
        return Response(
            {
                "count": total,
                "summary": summary,
                "results": MistakeFingerprintSerializer(items, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class MistakeFingerprintDetailView(APIView):
    """Inspect a MistakeFingerprint's occurrences/timeline or apply user memory controls."""

    permission_classes = [IsAuthenticated, IsOwner]

    def _get_fp(self, request: Request, pk: int) -> MistakeFingerprint:
        fp = get_object_or_404(
            MistakeFingerprint.objects.select_related("category").prefetch_related(
                "history_snapshots"
            ),
            pk=pk,
        )
        self.check_object_permissions(request, fp)
        return fp

    def get(self, request: Request, pk: int) -> Response:
        fp = self._get_fp(request, pk)
        return Response(MistakeFingerprintDetailSerializer(fp).data, status=status.HTTP_200_OK)

    def patch(self, request: Request, pk: int) -> Response:
        fp = self._get_fp(request, pk)
        serializer = FingerprintActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        action = serializer.validated_data["action"]
        note = serializer.validated_data["user_note"]

        if action == "dismiss":
            fp.is_dismissed = True
            fp.save(update_fields=["is_dismissed", "updated_at"])
        elif action == "restore":
            fp.is_dismissed = False
            fp.save(update_fields=["is_dismissed", "updated_at"])
            fp = recompute_fingerprint_lifecycle(fp)
        elif action == "mark_revision":
            fp.manual_revision_marked = True
            fp.save(update_fields=["manual_revision_marked", "updated_at"])
            fp = recompute_fingerprint_lifecycle(fp)
        elif action == "confirm":
            fp.evidence_confidence = 1.0
            fp.save(update_fields=["evidence_confidence", "updated_at"])
            SubmissionMistake.objects.filter(fingerprint=fp).update(
                user_feedback_status=SubmissionMistake.FeedbackStatus.CONFIRMED,
                epistemic_layer=EpistemicLayer.USER_CONFIRMED,
                confidence=1.0,
            )
            fp = recompute_fingerprint_lifecycle(fp)
        elif action == "update_note":
            fp.user_note = note
            fp.save(update_fields=["user_note", "updated_at"])

        return Response(MistakeFingerprintDetailSerializer(fp).data, status=status.HTTP_200_OK)


class MistakeFingerprintRebuildView(APIView):
    """Deterministically rebuild mistake fingerprints and history snapshots for the current user."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        rebuilt = rebuild_user_memory(request.user)
        return Response(
            {
                "rebuilt_count": len(rebuilt),
                "results": MistakeFingerprintSerializer(rebuilt, many=True).data,
            },
            status=status.HTTP_200_OK,
        )
