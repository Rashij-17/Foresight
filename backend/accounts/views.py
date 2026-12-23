"""API views for JWT auth, onboarding, and owner-isolated user profiles."""

from urllib.parse import urlsplit

from django.conf import settings
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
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


AUTH_TRANSPORT_HEADER = "X-Foresight-Auth-Transport"


def _wants_cookie_transport(request: Request) -> bool:
    """Return True when the browser SPA requests HttpOnly refresh cookie transport."""
    return request.headers.get(AUTH_TRANSPORT_HEADER, "").strip().lower() == "cookie"


def _is_trusted_cookie_origin(request: Request) -> bool:
    """Defense-in-depth Origin/Referer check for cookie-authenticated refresh calls."""
    origin = request.headers.get("Origin", "").strip()
    if not origin:
        referer = request.headers.get("Referer", "").strip()
        if referer:
            parsed = urlsplit(referer)
            if parsed.scheme and parsed.netloc:
                origin = f"{parsed.scheme}://{parsed.netloc}"
    if not origin:
        # Same-origin proxy / test client calls may omit Origin; custom header still required.
        return True
    allowed = set(getattr(settings, "CORS_ALLOWED_ORIGINS", []))
    allowed.update(getattr(settings, "CSRF_TRUSTED_ORIGINS", []))
    if origin in allowed:
        return True
    parsed_origin = urlsplit(origin)
    return parsed_origin.netloc == request.get_host()


def _set_refresh_cookie(response: Response, refresh_token: str) -> None:
    response.set_cookie(
        key=settings.AUTH_REFRESH_COOKIE_NAME,
        value=refresh_token,
        max_age=settings.AUTH_REFRESH_COOKIE_MAX_AGE,
        path=settings.AUTH_REFRESH_COOKIE_PATH,
        secure=settings.AUTH_REFRESH_COOKIE_SECURE,
        httponly=True,
        samesite=settings.AUTH_REFRESH_COOKIE_SAMESITE,
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.AUTH_REFRESH_COOKIE_NAME,
        path=settings.AUTH_REFRESH_COOKIE_PATH,
        samesite=settings.AUTH_REFRESH_COOKIE_SAMESITE,
    )


def _auth_payload(user, *, cookie_transport: bool = False) -> tuple[dict, str]:
    """Build consistent serialized user, profile, and JWT token pair response."""
    # Reuse the profile already created by the post_save signal to avoid an extra DB round-trip.
    try:
        profile = user.profile
    except UserProfile.DoesNotExist:
        profile, _ = UserProfile.objects.get_or_create(user=user)
    refresh = RefreshToken.for_user(user)
    refresh_str = str(refresh)
    tokens: dict[str, str] = {"access": str(refresh.access_token)}
    if not cookie_transport:
        tokens["refresh"] = refresh_str
    payload = {
        "user": UserSerializer(user).data,
        "profile": UserProfileSerializer(profile).data,
        "tokens": tokens,
    }
    return payload, refresh_str


class RegisterView(APIView):
    """Register a new user account and issue initial JWT tokens."""

    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request: Request) -> Response:
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        cookie_mode = _wants_cookie_transport(request)
        payload, refresh_str = _auth_payload(user, cookie_transport=cookie_mode)
        response = Response(payload, status=status.HTTP_201_CREATED)
        if cookie_mode:
            _set_refresh_cookie(response, refresh_str)
        return response


class LoginView(APIView):
    """Authenticate an existing user via username or email and return JWT tokens."""

    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request: Request) -> Response:
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        cookie_mode = _wants_cookie_transport(request)
        payload, refresh_str = _auth_payload(user, cookie_transport=cookie_mode)
        response = Response(payload, status=status.HTTP_200_OK)
        if cookie_mode:
            _set_refresh_cookie(response, refresh_str)
        return response


class CookieAwareTokenRefreshView(APIView):
    """Rotate refresh token from JSON body (extensions/API) or HttpOnly cookie (web SPA)."""

    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request: Request) -> Response:
        body_refresh = ""
        if isinstance(request.data, dict):
            raw = request.data.get("refresh")
            if isinstance(raw, str):
                body_refresh = raw.strip()

        using_cookie = False
        refresh_str = body_refresh
        if not refresh_str:
            cookie_val = request.COOKIES.get(settings.AUTH_REFRESH_COOKIE_NAME, "").strip()
            if cookie_val:
                if not _wants_cookie_transport(request) or not _is_trusted_cookie_origin(request):
                    return Response(
                        {"detail": "Invalid auth transport or origin for cookie refresh."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
                refresh_str = cookie_val
                using_cookie = True

        if not refresh_str:
            return Response(
                {"detail": "Refresh token is required."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        serializer = TokenRefreshSerializer(data={"refresh": refresh_str})
        try:
            serializer.is_valid(raise_exception=True)
        except (TokenError, InvalidToken):
            resp = Response(
                {"detail": "Token is invalid or expired."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
            if using_cookie:
                _clear_refresh_cookie(resp)
            return resp

        data = dict(serializer.validated_data)
        new_refresh = data.get("refresh")
        if using_cookie or _wants_cookie_transport(request):
            data.pop("refresh", None)
            resp = Response(data, status=status.HTTP_200_OK)
            if isinstance(new_refresh, str) and new_refresh:
                _set_refresh_cookie(resp, new_refresh)
            return resp
        return Response(data, status=status.HTTP_200_OK)


class LogoutView(APIView):
    """Blacklist the supplied refresh token (body or cookie) belonging to request.user."""

    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        raw_refresh = (serializer.validated_data.get("refresh") or "").strip()
        using_cookie = False
        if not raw_refresh:
            raw_refresh = request.COOKIES.get(settings.AUTH_REFRESH_COOKIE_NAME, "").strip()
            using_cookie = bool(raw_refresh)

        if using_cookie and (
            not _wants_cookie_transport(request) or not _is_trusted_cookie_origin(request)
        ):
            return Response(
                {"detail": "Invalid auth transport or origin for cookie logout."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not raw_refresh:
            resp = Response(
                {"detail": "Refresh token is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
            _clear_refresh_cookie(resp)
            return resp

        try:
            token = RefreshToken(raw_refresh)
            token_user_id = token.get("user_id")
            if str(token_user_id) != str(request.user.id):
                return Response(
                    {"detail": "Refresh token does not belong to the authenticated user."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            token.blacklist()
        except TokenError:
            resp = Response(
                {"detail": "Invalid or expired refresh token."},
                status=status.HTTP_400_BAD_REQUEST,
            )
            _clear_refresh_cookie(resp)
            return resp

        resp = Response({"detail": "Logged out successfully."}, status=status.HTTP_200_OK)
        _clear_refresh_cookie(resp)
        return resp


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
        prev_ml_consent = bool(profile.allow_ml_training_consent)
        serializer = UserProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        if prev_ml_consent and not updated.allow_ml_training_consent:
            from ml_classifier.trainer import purge_user_ml_artifacts

            purge_user_ml_artifacts(request.user)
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
