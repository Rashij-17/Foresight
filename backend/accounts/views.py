"""API views for JWT auth, onboarding, and owner-isolated user profiles."""

from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .models import UserProfile
from .permissions import IsOwner
from .serializers import (
    LoginSerializer,
    LogoutSerializer,
    OnboardingSerializer,
    RegisterSerializer,
    UserProfileSerializer,
    UserSerializer,
)
from .throttles import AuthRateThrottle


def _auth_payload(user) -> dict:
    """Build consistent serialized user, profile, and JWT token pair response."""
    profile, _ = UserProfile.objects.get_or_create(user=user)
    refresh = RefreshToken.for_user(user)
    return {
        "user": UserSerializer(user).data,
        "profile": UserProfileSerializer(profile).data,
        "tokens": {
            "access": str(refresh.access_token),
            "refresh": str(refresh),
        },
    }


class RegisterView(APIView):
    """Register a new user account and issue initial JWT tokens."""

    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request: Request) -> Response:
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(_auth_payload(user), status=status.HTTP_201_CREATED)


class LoginView(APIView):
    """Authenticate an existing user via username or email and return JWT tokens."""

    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request: Request) -> Response:
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        return Response(_auth_payload(user), status=status.HTTP_200_OK)


class LogoutView(APIView):
    """Blacklist the supplied refresh token so it can no longer be rotated."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            token = RefreshToken(serializer.validated_data["refresh"])
            token.blacklist()
        except TokenError:
            return Response(
                {"detail": "Invalid or expired refresh token."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response({"detail": "Logged out successfully."}, status=status.HTTP_200_OK)


class MeView(APIView):
    """Return the authenticated user's account and personalized profile."""

    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        return Response(
            {
                "user": UserSerializer(request.user).data,
                "profile": UserProfileSerializer(profile).data,
            },
            status=status.HTTP_200_OK,
        )


class ProfileView(APIView):
    """Read or update the authenticated user's own profile settings."""

    permission_classes = [IsAuthenticated, IsOwner]

    def _get_profile(self, request: Request) -> UserProfile:
        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        self.check_object_permissions(request, profile)
        return profile

    def get(self, request: Request) -> Response:
        profile = self._get_profile(request)
        return Response(UserProfileSerializer(profile).data, status=status.HTTP_200_OK)

    def patch(self, request: Request) -> Response:
        profile = self._get_profile(request)
        serializer = UserProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)


class ProfileDetailView(APIView):
    """Object-level lookup enforcing strict IsOwner isolation by profile ID."""

    permission_classes = [IsAuthenticated, IsOwner]

    def get(self, request: Request, pk: int) -> Response:
        profile = get_object_or_404(UserProfile, pk=pk)
        self.check_object_permissions(request, profile)
        return Response(UserProfileSerializer(profile).data, status=status.HTTP_200_OK)


class OnboardingView(APIView):
    """Complete initial onboarding and mark the user's onboarding flag."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        serializer = OnboardingSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile = serializer.save(user=request.user)
        return Response(
            {
                "user": UserSerializer(request.user).data,
                "profile": UserProfileSerializer(profile).data,
            },
            status=status.HTTP_200_OK,
        )
