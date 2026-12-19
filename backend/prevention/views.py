"""API views for Phase 13 contest-gated pre-submit mistake prevention."""

from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import PreSubmitCheckSerializer
from .service import ContestLockoutError, check_pre_submit_risk


class PreSubmitCheckView(APIView):
    """Analyze draft code against active personal mistake fingerprints (contest-gated)."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        serializer = PreSubmitCheckSerializer(data=request.data or {})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            result = check_pre_submit_risk(
                request.user,
                source_code=data["source_code"],
                tags=data.get("tags", []),
                language=data.get("language", "cpp"),
                is_contest_active=bool(data.get("is_contest_active", False)),
            )
        except ContestLockoutError as exc:
            return Response(
                {"detail": str(exc), "contest_lockout_active": True},
                status=status.HTTP_403_FORBIDDEN,
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(result, status=status.HTTP_200_OK)
