"""URL routes for Phase 10 deterministic Intelligence Agent."""

from django.urls import path

from .views import AgentRunDetailView, AgentRunListView, AgentTriggerView

urlpatterns = [
    path("agent/runs/", AgentRunListView.as_view(), name="agent-run-list"),
    path("agent/run/", AgentTriggerView.as_view(), name="agent-run-trigger"),
    path("agent/runs/<int:pk>/", AgentRunDetailView.as_view(), name="agent-run-detail"),
]
