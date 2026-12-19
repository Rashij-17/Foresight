"""API views for normalized submissions and authorized fallback imports."""

import csv
import json

from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOwner
from analysis.fingerprinting import update_memory_for_submission
from analysis.serializers import SubmissionAnalysisSerializer, SubmissionMistakeSerializer
from knowledge.estimator import recompute_user_knowledge_map
from analysis.services import analyze_submission
from platforms.url_parser import parse_problem_url

from .analytics import compute_user_submission_analytics
from .evolution import compute_submission_evolution
from .models import MAX_SOURCE_CODE_BYTES, Submission, compute_source_sha256
from .serializers import (
    AttachSourceCodeSerializer,
    ManualSubmissionSerializer,
    SubmissionDetailSerializer,
    SubmissionListSerializer,
    SyncCaptureSerializer,
)
from .services import (
    _parse_difficulty_numeric,
    ingest_structured_rows,
    ingest_submission,
    parse_csv_to_rows,
    upsert_problem,
    validate_source_code_size,
)


class SubmissionListView(APIView):
    """List authenticated user's submissions with filtering."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        qs = Submission.objects.filter(user=request.user).select_related("problem")

        platform = request.query_params.get("platform", "").strip().lower()
        verdict = request.query_params.get("verdict", "").strip().upper()
        language = request.query_params.get("language", "").strip().lower()
        has_source = request.query_params.get("has_source", "").strip().lower()
        search = request.query_params.get("search", "").strip()

        if platform:
            qs = qs.filter(platform=platform)
        if verdict:
            qs = qs.filter(verdict=verdict)
        if language:
            qs = qs.filter(language=language)
        if has_source == "true":
            qs = qs.exclude(source_code__isnull=True).exclude(source_code="")
        elif has_source == "false":
            qs = qs.filter(Q(source_code__isnull=True) | Q(source_code=""))
        if search:
            qs = qs.filter(
                Q(problem__title__icontains=search) | Q(problem__external_id__icontains=search)
            )

        total_count = qs.count()
        items = qs[:200]
        return Response(
            {
                "count": total_count,
                "results": SubmissionListSerializer(items, many=True).data,
            }
        )


class SubmissionDetailView(APIView):
    """Retrieve a single submission owned by the authenticated user."""

    permission_classes = [IsAuthenticated, IsOwner]

    def get(self, request: Request, pk: int) -> Response:
        submission = get_object_or_404(
            Submission.objects.select_related("problem"),
            pk=pk,
        )
        self.check_object_permissions(request, submission)
        return Response(SubmissionDetailSerializer(submission).data)


class ManualSubmissionCreateView(APIView):
    """Create a submission via manual form, URL metadata, or uploaded source file."""

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def post(self, request: Request) -> Response:
        data = request.data.copy()
        uploaded = request.FILES.get("source_file")
        import_source = Submission.ImportSource.MANUAL_ENTRY

        if uploaded is not None:
            if uploaded.size > MAX_SOURCE_CODE_BYTES:
                return Response(
                    {"detail": f"Uploaded file exceeds {MAX_SOURCE_CODE_BYTES // 1024} KB limit."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                data["source_code"] = uploaded.read().decode("utf-8")
            except UnicodeDecodeError:
                return Response(
                    {"detail": "Uploaded source file must be valid UTF-8 text."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            import_source = Submission.ImportSource.FILE_UPLOAD
        elif data.get("problem_url") and not data.get("external_id"):
            import_source = Submission.ImportSource.URL_IMPORT

        # Handle tags passed as comma-separated string in multipart forms
        if isinstance(data.get("tags"), str):
            raw_tags_str = data.get("tags", "")
            if hasattr(data, "setlist"):
                data.setlist(
                    "tags",
                    [t.strip() for t in raw_tags_str.split(",") if t.strip()],
                )

        serializer = ManualSubmissionSerializer(data=data)
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data

        parsed = parse_problem_url(v.get("problem_url", "")) if v.get("problem_url") else None
        platform = v.get("platform") or (parsed.platform if parsed else "other")
        ext_id = v.get("external_id") or (parsed.external_id if parsed else "")
        title = v.get("title") or (parsed.title_hint if parsed else "") or ext_id
        diff_label, diff_num = _parse_difficulty_numeric(v.get("difficulty"))

        problem = upsert_problem(
            platform=platform,
            external_id=ext_id,
            title=title,
            canonical_url=parsed.canonical_url if parsed else v.get("problem_url", ""),
            difficulty_label=diff_label,
            difficulty_numeric=diff_num,
            constraints_summary=v.get("constraints_summary", ""),
            raw_tags=v.get("tags", []),
        )

        res = ingest_submission(
            user=request.user,
            problem=problem,
            platform=platform,
            import_source=import_source,
            language=v["language"],
            verdict=v["verdict"],
            submitted_at=v["submitted_at"],
            external_submission_id=v.get("external_submission_id", ""),
            passed_test_count=v.get("passed_test_count"),
            runtime_ms=v.get("runtime_ms"),
            memory_kb=v.get("memory_kb"),
            source_code=v.get("source_code"),
            is_contest_submission=v.get("is_contest_submission", False),
        )

        http_status = status.HTTP_201_CREATED if res.created else status.HTTP_200_OK
        return Response(
            {
                "created": res.created,
                "duplicate": res.duplicate,
                "submission": SubmissionDetailSerializer(res.submission).data,
            },
            status=http_status,
        )


class AttachSourceCodeView(APIView):
    """Attach source code onto an existing synced submission owned by the user."""

    permission_classes = [IsAuthenticated, IsOwner]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def patch(self, request: Request, pk: int) -> Response:
        submission = get_object_or_404(Submission.objects.select_related("problem"), pk=pk)
        self.check_object_permissions(request, submission)

        code_text = request.data.get("source_code")
        uploaded = request.FILES.get("source_file")
        if uploaded is not None:
            if uploaded.size > MAX_SOURCE_CODE_BYTES:
                return Response(
                    {"detail": f"Uploaded file exceeds {MAX_SOURCE_CODE_BYTES // 1024} KB limit."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                code_text = uploaded.read().decode("utf-8")
            except UnicodeDecodeError:
                return Response(
                    {"detail": "Uploaded source file must be valid UTF-8 text."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        serializer = AttachSourceCodeSerializer(data={"source_code": code_text or ""})
        serializer.is_valid(raise_exception=True)

        clean_code = validate_source_code_size(serializer.validated_data["source_code"])
        submission.source_code = clean_code
        submission.source_code_sha256 = compute_source_sha256(clean_code)
        submission.analysis_status = Submission.AnalysisStatus.PENDING
        submission.save(update_fields=["source_code", "source_code_sha256", "analysis_status"])

        return Response(SubmissionDetailSerializer(submission).data, status=status.HTTP_200_OK)


MAX_CSV_IMPORT_BYTES = 1024 * 1024  # 1 MB
MAX_IMPORT_ROWS = 500
MAX_JSON_IMPORT_BYTES = 5 * 1024 * 1024  # 5 MB


class CsvImportView(APIView):
    """Bulk import submissions from a CSV upload or csv_text payload."""

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def post(self, request: Request) -> Response:
        csv_text = request.data.get("csv_text", "")
        uploaded = request.FILES.get("file")
        if uploaded is not None:
            if uploaded.size > MAX_CSV_IMPORT_BYTES:
                return Response(
                    {"detail": "CSV file exceeds 1 MB limit."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                csv_text = uploaded.read().decode("utf-8")
            except UnicodeDecodeError:
                return Response(
                    {"detail": "CSV file must be valid UTF-8."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        if not isinstance(csv_text, str):
            return Response(
                {"detail": "csv_text must be a UTF-8 string."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if len(csv_text.encode("utf-8")) > MAX_CSV_IMPORT_BYTES:
            return Response(
                {"detail": "CSV payload exceeds 1 MB limit."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not csv_text.strip():
            return Response(
                {"detail": "Provide a CSV file or non-empty csv_text."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            rows = parse_csv_to_rows(csv_text)
        except (ValueError, csv.Error) as exc:
            return Response({"detail": str(exc) or "Malformed CSV payload."}, status=status.HTTP_400_BAD_REQUEST)

        if len(rows) > MAX_IMPORT_ROWS:
            return Response(
                {"detail": f"Maximum {MAX_IMPORT_ROWS} rows per CSV import batch."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        summary = ingest_structured_rows(
            user=request.user,
            rows=rows,
            import_source=Submission.ImportSource.CSV_IMPORT,
        )
        return Response(summary, status=status.HTTP_200_OK)


class JsonImportView(APIView):
    """Bulk import user-authorized JSON submission records."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        rows = request.data.get("submissions")
        if not isinstance(rows, list) or not rows:
            return Response(
                {"detail": "Provide a non-empty 'submissions' list."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(rows) > MAX_IMPORT_ROWS:
            return Response(
                {"detail": f"Maximum {MAX_IMPORT_ROWS} submissions per JSON import batch."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if any(not isinstance(row, dict) for row in rows):
            return Response(
                {"detail": "Each item in 'submissions' must be a JSON object."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            serialized_bytes = len(json.dumps(rows, default=str).encode("utf-8"))
        except (TypeError, ValueError):
            return Response(
                {"detail": "Invalid JSON submissions payload."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if serialized_bytes > MAX_JSON_IMPORT_BYTES:
            return Response(
                {"detail": "JSON import payload exceeds 5 MB limit."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        summary = ingest_structured_rows(
            user=request.user,
            rows=rows,
            import_source=Submission.ImportSource.JSON_IMPORT,
        )
        return Response(summary, status=status.HTTP_200_OK)


class SubmissionAnalyticsView(APIView):
    """Return owner-scoped submission, verdict, telemetry, and rating analytics."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        raw_days = request.query_params.get("days", "").strip()
        days = int(raw_days) if raw_days.isdigit() and int(raw_days) > 0 else None
        platform = request.query_params.get("platform", "").strip().lower()

        data = compute_user_submission_analytics(
            user=request.user,
            days=days,
            platform=platform,
        )
        return Response(data, status=status.HTTP_200_OK)


class SyncCaptureView(APIView):
    """
    Idempotent capture endpoint for Foresight Sync (MV3 extension),
    Foresight Practice Workspace, and VS Code Companion.

    Automatically triggers C++ static analysis & 6-layer classification upon ingestion,
    while disabling coding assistance when is_contest_submission=True.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        serializer = SyncCaptureSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data

        parsed = parse_problem_url(v.get("problem_url", "")) if v.get("problem_url") else None
        platform = v.get("platform") or (parsed.platform if parsed else "other")
        ext_id = v.get("external_id") or (parsed.external_id if parsed else "")
        title = v.get("title") or (parsed.title_hint if parsed else "") or ext_id
        diff_label, diff_num = _parse_difficulty_numeric(v.get("difficulty"))

        problem = upsert_problem(
            platform=platform,
            external_id=ext_id,
            title=title,
            canonical_url=parsed.canonical_url if parsed else v.get("problem_url", ""),
            difficulty_label=diff_label,
            difficulty_numeric=diff_num,
            constraints_summary=v.get("constraints_summary", ""),
            raw_tags=v.get("tags", []),
        )

        res = ingest_submission(
            user=request.user,
            problem=problem,
            platform=platform,
            import_source=v["import_source"],
            language=v["language"],
            verdict=v["verdict"],
            submitted_at=v["submitted_at"],
            external_submission_id=v.get("external_submission_id", ""),
            client_submission_uuid=v["client_submission_uuid"],
            passed_test_count=v.get("passed_test_count"),
            runtime_ms=v.get("runtime_ms"),
            memory_kb=v.get("memory_kb"),
            source_code=v.get("source_code"),
            is_contest_submission=v.get("is_contest_submission", False),
        )

        sub = res.submission
        is_contest = bool(sub and sub.is_contest_submission)
        analysis_payload = None
        findings_payload: list = []

        if sub and not is_contest and v.get("auto_analyze", True):
            analysis_obj, mistakes = analyze_submission(sub)
            analysis_payload = SubmissionAnalysisSerializer(analysis_obj).data
            findings_payload = SubmissionMistakeSerializer(mistakes, many=True).data
        elif sub and not is_contest and sub.verdict == Submission.Verdict.AC:
            update_memory_for_submission(sub)
            recompute_user_knowledge_map(sub.user)

        http_status = status.HTTP_201_CREATED if res.created else status.HTTP_200_OK
        return Response(
            {
                "created": res.created,
                "duplicate": res.duplicate,
                "coding_assistance_enabled": not is_contest,
                "contest_lockout_active": is_contest,
                "submission": SubmissionDetailSerializer(sub).data,
                "analysis": analysis_payload,
                "findings": findings_payload,
            },
            status=http_status,
        )


class SyncStatusView(APIView):
    """Return automated capture counts and recent synced submissions for the user."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        sources = [
            Submission.ImportSource.BROWSER_EXTENSION,
            Submission.ImportSource.WORKSPACE,
            Submission.ImportSource.VSCODE_COMPANION,
        ]
        qs = (
            Submission.objects.filter(user=request.user, import_source__in=sources)
            .select_related("problem")
            .order_by("-created_at", "-id")
        )
        return Response(
            {
                "total_automated_captures": qs.count(),
                "recent": SubmissionListSerializer(qs[:10], many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class SubmissionEvolutionView(APIView):
    """Compare a submission with an earlier attempt on the same problem."""

    permission_classes = [IsAuthenticated, IsOwner]

    def get(self, request: Request, pk: int) -> Response:
        current = get_object_or_404(Submission.objects.select_related("problem"), pk=pk)
        self.check_object_permissions(request, current)

        compare_to = request.query_params.get("compare_to", "").strip()
        previous = None
        if compare_to.isdigit():
            previous = get_object_or_404(
                Submission.objects.select_related("problem"),
                pk=int(compare_to),
                user=request.user,
                problem=current.problem,
            )

        data = compute_submission_evolution(current, previous=previous)
        return Response(data, status=status.HTTP_200_OK)
