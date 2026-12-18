"""URL routes for submission tracking and ingestion."""

from django.urls import path

from .views import (
    AttachSourceCodeView,
    CsvImportView,
    JsonImportView,
    ManualSubmissionCreateView,
    SubmissionAnalyticsView,
    SubmissionDetailView,
    SubmissionEvolutionView,
    SubmissionListView,
    SyncCaptureView,
    SyncStatusView,
)

urlpatterns = [
    path("submissions/", SubmissionListView.as_view(), name="submission-list"),
    path("submissions/analytics/", SubmissionAnalyticsView.as_view(), name="submission-analytics"),
    path("submissions/sync-capture/", SyncCaptureView.as_view(), name="submission-sync-capture"),
    path("submissions/sync-status/", SyncStatusView.as_view(), name="submission-sync-status"),
    path("submissions/manual/", ManualSubmissionCreateView.as_view(), name="submission-manual"),
    path("submissions/import-csv/", CsvImportView.as_view(), name="submission-import-csv"),
    path("submissions/import-json/", JsonImportView.as_view(), name="submission-import-json"),
    path("submissions/<int:pk>/", SubmissionDetailView.as_view(), name="submission-detail"),
    path(
        "submissions/<int:pk>/evolution/",
        SubmissionEvolutionView.as_view(),
        name="submission-evolution",
    ),
    path(
        "submissions/<int:pk>/attach-code/",
        AttachSourceCodeView.as_view(),
        name="submission-attach-code",
    ),
]
