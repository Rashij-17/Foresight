"""API views for inspecting and running Foresight's deterministic Intelligence Agent."""

from django.http import Http404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from submissions.models import Submission

from .models import AgentRun
from .orchestrator import run_foresight_agent
from .serializers import AgentRunSerializer, AgentTriggerSerializer


class AgentRunListView(APIView):
    """List owner-scoped AgentRun history (latest 20 runs)."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        runs = list(AgentRun.objects.filter(user=request.user)[:20])
        return Response(
            {
                "count": len(runs),
                "latest": AgentRunSerializer(runs[0]).data if runs else None,
                "results": AgentRunSerializer(runs, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class AgentTriggerView(APIView):
    """Execute Foresight's deterministic 10-step intelligence agent pipeline."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        serializer = AgentTriggerSerializer(data=request.data or {})
        serializer.is_valid(raise_exception=True)
        trigger_type = serializer.validated_data["trigger_type"]
        submission_id = serializer.validated_data.get("submission_id")

        submission = None
        if submission_id is not None:
            submission = Submission.objects.filter(
                user=request.user, pk=submission_id
            ).first()
            if submission is None:
                raise Http404("Submission not found.")

        run = run_foresight_agent(
            request.user,
            trigger_type=trigger_type,
            submission=submission,
        )
        return Response(AgentRunSerializer(run).data, status=status.HTTP_201_CREATED)


class AgentRunDetailView(APIView):
    """Inspect a single owner-scoped AgentRun decision trace."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, pk: int) -> Response:
        run = AgentRun.objects.filter(user=request.user, pk=pk).first()
        if run is None:
            raise Http404("Agent run not found.")
        return Response(AgentRunSerializer(run).data, status=status.HTTP_200_OK)
