"""URL routes for authentication, onboarding, and user profile management."""

from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from .views import (
    LoginView,
    LogoutView,
    MeView,
    OnboardingView,
    ProfileDetailView,
    ProfileView,
    RegisterView,
)

urlpatterns = [
    path("auth/register/", RegisterView.as_view(), name="auth-register"),
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/refresh/", TokenRefreshView.as_view(), name="auth-refresh"),
    path("auth/logout/", LogoutView.as_view(), name="auth-logout"),
    path("auth/me/", MeView.as_view(), name="auth-me"),
    path("profile/", ProfileView.as_view(), name="user-profile"),
    path("profile/onboarding/", OnboardingView.as_view(), name="user-onboarding"),
    path("profiles/<int:pk>/", ProfileDetailView.as_view(), name="user-profile-detail"),
]
