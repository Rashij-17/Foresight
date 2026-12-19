"""URL routes for Phase 11 Local AI Mentor."""

from django.urls import path

from .views import MentorAskView, MentorSessionListView, MentorStatusView

urlpatterns = [
    path("mentor/status/", MentorStatusView.as_view(), name="mentor-status"),
    path("mentor/ask/", MentorAskView.as_view(), name="mentor-ask"),
    path("mentor/sessions/", MentorSessionListView.as_view(), name="mentor-sessions"),
]
