"""Core health and system diagnostics endpoints."""

from django.db import DatabaseError, connection
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response


@api_view(["GET"])
@permission_classes([AllowAny])
def health_check(request: Request) -> Response:
    """
    Verify API responsiveness and active database connectivity.

    Returns HTTP 200 when Django and the database connection are healthy,
    or HTTP 503 if the database connectivity check fails.
    """
    db_status = "ok"
    http_status = status.HTTP_200_OK

    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1;")
            cursor.fetchone()
    except DatabaseError:
        db_status = "unavailable"
        http_status = status.HTTP_503_SERVICE_UNAVAILABLE

    return Response(
        {
            "status": "ok" if db_status == "ok" else "degraded",
            "service": "foresight-api",
            "database": db_status,
            "phase": 13,
            "ai_mode": "deterministic_core",
        },
        status=http_status,
    )
