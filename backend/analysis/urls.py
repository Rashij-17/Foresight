"""URL routes for static code analysis and 6-layer mistake taxonomy."""

from django.urls import path

from .views import (
    FindingFeedbackView,
    MistakeFindingsListView,
    MistakeFingerprintDetailView,
    MistakeFingerprintListView,
    MistakeFingerprintRebuildView,
    SubmissionAnalyzeView,
    TaxonomyListView,
)

urlpatterns = [
    path("analysis/taxonomy/", TaxonomyListView.as_view(), name="analysis-taxonomy"),
    path("submissions/<int:pk>/analyze/", SubmissionAnalyzeView.as_view(), name="submission-analyze"),
    path("submissions/<int:pk>/analysis/", SubmissionAnalyzeView.as_view(), name="submission-analysis"),
    path("mistakes/findings/", MistakeFindingsListView.as_view(), name="mistake-findings"),
    path(
        "mistakes/findings/<int:pk>/feedback/",
        FindingFeedbackView.as_view(),
        name="mistake-finding-feedback",
    ),
    path(
        "mistakes/fingerprints/",
        MistakeFingerprintListView.as_view(),
        name="mistake-fingerprints",
    ),
    path(
        "mistakes/fingerprints/rebuild/",
        MistakeFingerprintRebuildView.as_view(),
        name="mistake-fingerprints-rebuild",
    ),
    path(
        "mistakes/fingerprints/<int:pk>/",
        MistakeFingerprintDetailView.as_view(),
        name="mistake-fingerprint-detail",
    ),
]
