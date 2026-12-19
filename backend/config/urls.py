"""Root URL configuration for Foresight API."""

from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("core.urls")),
    path("api/", include("accounts.urls")),
    path("api/", include("platforms.urls")),
    path("api/", include("submissions.urls")),
    path("api/", include("analysis.urls")),
    path("api/", include("knowledge.urls")),
    path("api/", include("recommendations.urls")),
    path("api/", include("revision.urls")),
    path("api/", include("agent.urls")),
    path("api/", include("mentor.urls")),
    path("api/", include("ml_classifier.urls")),
    path("api/", include("prevention.urls")),
]
