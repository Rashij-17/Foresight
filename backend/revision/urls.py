"""URL routes for Phase 9 Intelligent Revision Scheduler."""

from django.urls import path

from .views import (
    RevisionQueueView,
    RevisionReviewView,
    RevisionSnoozeView,
    RevisionSyncView,
)

urlpatterns = [
    path("revision/", RevisionQueueView.as_view(), name="revision-queue"),
    path("revision/sync/", RevisionSyncView.as_view(), name="revision-sync"),
    path("revision/<int:pk>/review/", RevisionReviewView.as_view(), name="revision-review"),
    path("revision/<int:pk>/snooze/", RevisionSnoozeView.as_view(), name="revision-snooze"),
]
