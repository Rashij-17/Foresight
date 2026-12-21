"""API views for platform connections, Codeforces syncing, LeetCode history import, and URL parsing."""

import csv
import json

from django.db import IntegrityError
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOwner
from knowledge.estimator import recompute_user_knowledge_map
from submissions.models import HistoricalProblemProgress, Submission

from .adapters.base import PlatformAdapterError
from .leetcode_import import (
    MAX_HISTORY_CSV_BYTES,
    MAX_HISTORY_IMPORT_ROWS,
    MAX_HISTORY_JSON_BYTES,
    extract_leetcode_history_rows,
    import_leetcode_history,
    parse_history_csv,
    sync_leetcode_account_public,
)
from .models import PlatformAccount, PlatformChoice
from .serializers import (
    CodeforcesSyncRequestSerializer,
    ParseUrlSerializer,
    PlatformAccountSerializer,
)
from .services import (
    SyncAlreadyInProgressError,
    sync_codeforces_account,
    sync_codeforces_problemset,
)
from .url_parser import parse_problem_url


class PlatformAccountListCreateView(APIView):
    """List connected platform accounts or link a new handle for the current user."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        accounts = PlatformAccount.objects.filter(user=request.user)
        return Response(PlatformAccountSerializer(accounts, many=True).data)

    def post(self, request: Request) -> Response:
        serializer = PlatformAccountSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            account = serializer.save(user=request.user)
        except IntegrityError:
            return Response(
                {"detail": "This platform handle is already connected to your account."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(PlatformAccountSerializer(account).data, status=status.HTTP_201_CREATED)


class PlatformAccountDetailView(APIView):
    """Update credentials/consent or disconnect a connected platform account."""

    permission_classes = [IsAuthenticated, IsOwner]

    def _get_account(self, request: Request, pk: int) -> PlatformAccount:
        account = get_object_or_404(PlatformAccount, pk=pk)
        self.check_object_permissions(request, account)
        return account

    def patch(self, request: Request, pk: int) -> Response:
        account = self._get_account(request, pk)
        serializer = PlatformAccountSerializer(account, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        return Response(PlatformAccountSerializer(updated).data)

    def delete(self, request: Request, pk: int) -> Response:
        account = self._get_account(request, pk)
        purge = request.query_params.get("purge_history", "").strip().lower() == "true"
        if purge and account.platform == PlatformChoice.LEETCODE:
            HistoricalProblemProgress.objects.filter(
                user=request.user,
                platform=PlatformChoice.LEETCODE,
            ).delete()
            recompute_user_knowledge_map(request.user)
        account.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PlatformAccountSyncView(APIView):
    """Trigger Codeforces official API sync for a connected PlatformAccount."""

    permission_classes = [IsAuthenticated, IsOwner]

    def post(self, request: Request, pk: int) -> Response:
        account = get_object_or_404(PlatformAccount, pk=pk)
        self.check_object_permissions(request, account)

        req_ser = CodeforcesSyncRequestSerializer(data=request.data)
        req_ser.is_valid(raise_exception=True)

        try:
            summary = sync_codeforces_account(
                account,
                count=req_ser.validated_data["count"],
                include_sources=req_ser.validated_data["include_sources"],
            )
        except SyncAlreadyInProgressError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
        except PlatformAdapterError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

        account.refresh_from_db()
        return Response(
            {
                "summary": summary,
                "account": PlatformAccountSerializer(account).data,
            },
            status=status.HTTP_200_OK,
        )


class CodeforcesProblemsetSyncView(APIView):
    """Sync Codeforces public problemset catalog into local Problem table (admin only)."""

    permission_classes = [IsAuthenticated, IsAdminUser]

    def post(self, request: Request) -> Response:
        raw_limit = request.data.get("limit") if isinstance(request.data, dict) else None
        if raw_limit in (None, ""):
            limit = 500
        elif isinstance(raw_limit, bool):
            return Response(
                {"detail": "limit must be an integer between 1 and 5000."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        else:
            try:
                limit = int(raw_limit)
            except (TypeError, ValueError):
                return Response(
                    {"detail": "limit must be an integer between 1 and 5000."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        if limit < 1 or limit > 5000:
            return Response(
                {"detail": "limit must be between 1 and 5000."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            result = sync_codeforces_problemset(limit=limit)
        except PlatformAdapterError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        return Response(result, status=status.HTTP_200_OK)


class ParseProblemUrlView(APIView):
    """Extract canonical platform and problem ID metadata from a pasted URL."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        serializer = ParseUrlSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        parsed = parse_problem_url(serializer.validated_data["url"])
        return Response(
            {
                "platform": parsed.platform,
                "external_id": parsed.external_id,
                "title_hint": parsed.title_hint,
                "canonical_url": parsed.canonical_url,
            },
            status=status.HTTP_200_OK,
        )


class LeetCodeHistoryImportView(APIView):
    """
    Bulk idempotent import of historical LeetCode progress via JSON, CSV,
    or Chrome extension one-click export (never accepts cookies or passwords).
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def post(self, request: Request) -> Response:
        uploaded = request.FILES.get("file")
        csv_text = request.data.get("csv_text") if hasattr(request.data, "get") else None
        raw_handle = (
            str(request.data.get("handle") or "").strip()[:120]
            if hasattr(request.data, "get")
            else ""
        )
        raw_completeness = (
            str(request.data.get("completeness") or "partial").strip().lower()
            if hasattr(request.data, "get")
            else "partial"
        )
        completeness = "complete" if raw_completeness == "complete" else "partial"
        source_note = (
            str(request.data.get("source_note") or "").strip()[:400]
            if hasattr(request.data, "get")
            else ""
        )
        requested_source = (
            str(request.data.get("import_source") or "").strip().lower()
            if hasattr(request.data, "get")
            else ""
        )
        recompute_flag = True
        if hasattr(request.data, "get") and request.data.get("recompute_map") is not None:
            raw_recompute = request.data.get("recompute_map")
            if isinstance(raw_recompute, bool):
                recompute_flag = raw_recompute
            else:
                recompute_flag = str(raw_recompute).strip().lower() not in {"false", "0", "no"}

        # Reject any unexpected credential/cookie keys defensively.
        if isinstance(request.data, dict):
            forbidden = {"cookie", "cookies", "leetcode_session", "csrftoken", "password"}
            if forbidden.intersection({str(k).lower() for k in request.data.keys()}):
                return Response(
                    {"detail": "Foresight never accepts LeetCode passwords or session cookies."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        rows: list = []
        import_source = HistoricalProblemProgress.Source.JSON_IMPORT

        if uploaded is not None:
            filename = (uploaded.name or "").lower()
            if filename.endswith(".csv") or (uploaded.content_type or "").startswith("text/csv"):
                if uploaded.size > MAX_HISTORY_CSV_BYTES:
                    return Response(
                        {"detail": "CSV file exceeds 5 MB limit."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                try:
                    text = uploaded.read().decode("utf-8-sig")
                    rows = parse_history_csv(text)
                except (UnicodeDecodeError, ValueError, csv.Error) as exc:
                    return Response(
                        {"detail": f"Invalid CSV file: {exc}"},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                import_source = HistoricalProblemProgress.Source.CSV_IMPORT
            else:
                if uploaded.size > MAX_HISTORY_JSON_BYTES:
                    return Response(
                        {"detail": "JSON file exceeds 10 MB limit."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                try:
                    parsed_json = json.loads(uploaded.read().decode("utf-8-sig"))
                    rows = extract_leetcode_history_rows(parsed_json)
                except (UnicodeDecodeError, ValueError) as exc:
                    return Response(
                        {"detail": f"Invalid JSON file: {exc}"},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                import_source = HistoricalProblemProgress.Source.JSON_IMPORT
        elif isinstance(csv_text, str) and csv_text.strip():
            if len(csv_text.encode("utf-8")) > MAX_HISTORY_CSV_BYTES:
                return Response(
                    {"detail": "CSV payload exceeds 5 MB limit."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                rows = parse_history_csv(csv_text)
            except (ValueError, csv.Error) as exc:
                return Response(
                    {"detail": f"Malformed CSV payload: {exc}"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            import_source = HistoricalProblemProgress.Source.CSV_IMPORT
        else:
            try:
                rows = extract_leetcode_history_rows(request.data)
            except ValueError as exc:
                return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
            try:
                encoded_len = len(json.dumps(rows, default=str).encode("utf-8"))
            except (TypeError, ValueError):
                return Response(
                    {"detail": "Invalid JSON payload."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if encoded_len > MAX_HISTORY_JSON_BYTES:
                return Response(
                    {"detail": "JSON import payload exceeds 10 MB limit."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            import_source = (
                HistoricalProblemProgress.Source.EXTENSION_HISTORY
                if requested_source == HistoricalProblemProgress.Source.EXTENSION_HISTORY
                else HistoricalProblemProgress.Source.JSON_IMPORT
            )

        if not rows:
            return Response(
                {"detail": "No problem records found in the import payload."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(rows) > MAX_HISTORY_IMPORT_ROWS:
            return Response(
                {"detail": f"Maximum {MAX_HISTORY_IMPORT_ROWS} rows per import batch."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        summary = import_leetcode_history(
            user=request.user,
            raw_rows=rows,
            import_source=import_source,
            handle=raw_handle,
            completeness=completeness,
            source_note=source_note,
            recompute_map=recompute_flag,
        )

        lc_account = PlatformAccount.objects.filter(
            user=request.user,
            platform=PlatformChoice.LEETCODE,
        ).first()
        return Response(
            {
                "summary": summary,
                "account": PlatformAccountSerializer(lc_account).data if lc_account else None,
            },
            status=status.HTTP_200_OK,
        )


class LeetCodeHistoryStatusView(APIView):
    """Return owner-scoped LeetCode historical import status and coverage metrics."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        account = PlatformAccount.objects.filter(
            user=request.user,
            platform=PlatformChoice.LEETCODE,
        ).first()
        hist_qs = HistoricalProblemProgress.objects.filter(
            user=request.user,
            platform=PlatformChoice.LEETCODE,
        )
        sub_problem_ids = set(
            Submission.objects.filter(
                user=request.user,
                platform=PlatformChoice.LEETCODE,
            ).values_list("problem_id", flat=True)
        )
        hist_problem_ids = set(hist_qs.values_list("problem_id", flat=True))
        hist_solved_count = hist_qs.filter(solved=True).count()
        reconciled_count = len(sub_problem_ids.intersection(hist_problem_ids))

        meta = dict(account.sync_metadata or {}) if account else {}
        return Response(
            {
                "connected": account is not None,
                "account": PlatformAccountSerializer(account).data if account else None,
                "imported_problems_count": len(hist_problem_ids),
                "imported_solved_count": hist_solved_count,
                "detailed_problems_count": len(sub_problem_ids),
                "unique_total_problems_count": len(hist_problem_ids.union(sub_problem_ids)),
                "reconciled_count": reconciled_count,
                "imported_topics_count": meta.get("imported_topics_count", 0),
                "concept_nodes_covered_count": meta.get("concept_nodes_covered_count", 0),
                "untagged_problems_count": meta.get("untagged_problems_count", 0),
                "missing_dates_count": meta.get("missing_dates_count", 0),
                "history_completeness": meta.get(
                    "history_completeness",
                    "none" if not hist_problem_ids else "partial",
                ),
                "last_import_source": meta.get("last_import_source", ""),
                "last_synced_at": account.last_synced_at.isoformat()
                if account and account.last_synced_at
                else None,
                "failed_rows_count": meta.get("failed_rows_count", 0),
                "last_import_error": meta.get("last_import_error", ""),
                "source_note": meta.get("source_note", ""),
            },
            status=status.HTTP_200_OK,
        )


class LeetCodePublicSyncView(APIView):
    """
    Sync up to 20 most recent public accepted submissions for a connected LeetCode
    account (no cookies, no passwords). Always explicitly labeled as partial history.
    """

    permission_classes = [IsAuthenticated, IsOwner]

    def post(self, request: Request, pk: int) -> Response:
        account = get_object_or_404(PlatformAccount, pk=pk)
        self.check_object_permissions(request, account)

        if account.platform != PlatformChoice.LEETCODE:
            return Response(
                {"detail": "This endpoint is only for LeetCode accounts."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            summary = sync_leetcode_account_public(account)
        except PlatformAdapterError as exc:
            account.last_error = str(exc)[:500]
            account.save(update_fields=["last_error", "updated_at"])
            return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

        account.refresh_from_db()
        return Response(
            {
                "summary": summary,
                "account": PlatformAccountSerializer(account).data,
            },
            status=status.HTTP_200_OK,
        )
