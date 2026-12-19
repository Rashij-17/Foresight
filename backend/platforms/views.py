"""API views for platform connections, Codeforces syncing, and URL parsing."""

from django.db import IntegrityError
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOwner

from .adapters.base import PlatformAdapterError
from .models import PlatformAccount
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
