"""API views for Phase 11 Optional Local AI Mentor (Ollama + Template Fallback)."""

from django.http import Http404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from .context_builder import ContestLockoutError, build_grounded_context
from .models import MentorSession
from .providers import (
    DEFAULT_OLLAMA_MODEL,
    RECOMMENDED_MODELS,
    OllamaMentorProvider,
    TemplateFallbackProvider,
    resolve_mentor_provider,
)
from .serializers import MentorAskSerializer, MentorSessionSerializer


class MentorStatusView(APIView):
    """Report live local Ollama availability and recommended CPU-calibrated models."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        ollama_ok = OllamaMentorProvider().is_available()
        sessions_count = MentorSession.objects.filter(user=request.user).count()
        return Response(
            {
                "ollama_available": ollama_ok,
                "active_provider": "ollama" if ollama_ok else "template_fallback",
                "default_model": DEFAULT_OLLAMA_MODEL,
                "recommended_models": RECOMMENDED_MODELS,
                "sessions_count": sessions_count,
            },
            status=status.HTTP_200_OK,
        )


class MentorSessionListView(APIView):
    """List owner-scoped mentor hint history (latest 20)."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        sessions = list(
            MentorSession.objects.filter(user=request.user)
            .select_related("submission__problem")[:20]
        )
        return Response(
            {
                "count": len(sessions),
                "results": MentorSessionSerializer(sessions, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class MentorAskView(APIView):
    """Generate progressive, evidence-grounded Socratic guidance with safe fallback."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        serializer = MentorAskSerializer(data=request.data or {})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            ctx, submission, fingerprint = build_grounded_context(
                request.user,
                submission_id=data.get("submission_id"),
                fingerprint_id=data.get("fingerprint_id"),
                hint_level=data.get("hint_level", 1),
                user_question=data.get("question", ""),
            )
        except LookupError as exc:
            raise Http404(str(exc)) from exc
        except ContestLockoutError as exc:
            return Response(
                {"detail": str(exc), "contest_lockout_active": True},
                status=status.HTTP_403_FORBIDDEN,
            )

        provider = resolve_mentor_provider(prefer_template=bool(data.get("prefer_template")))
        try:
            mentor_res = provider.generate_guidance(ctx)
        except Exception:
            mentor_res = TemplateFallbackProvider().generate_guidance(ctx)

        session = MentorSession.objects.create(
            user=request.user,
            submission=submission,
            fingerprint=fingerprint,
            hint_level=mentor_res.hint_level,
            provider=mentor_res.provider,
            model_name=mentor_res.model_name,
            is_fallback=mentor_res.is_fallback,
            user_question=data.get("question", ""),
            guidance_text=mentor_res.guidance_text,
            evidence_used=mentor_res.evidence_used,
        )
        return Response(MentorSessionSerializer(session).data, status=status.HTTP_201_CREATED)
