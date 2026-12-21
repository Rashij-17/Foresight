"""URL routes for platform integrations."""

from django.urls import path

from .views import (
    CodeforcesProblemsetSyncView,
    LeetCodeHistoryImportView,
    LeetCodeHistoryStatusView,
    LeetCodePublicSyncView,
    ParseProblemUrlView,
    PlatformAccountDetailView,
    PlatformAccountListCreateView,
    PlatformAccountSyncView,
)

urlpatterns = [
    path("platforms/accounts/", PlatformAccountListCreateView.as_view(), name="platform-accounts"),
    path(
        "platforms/accounts/<int:pk>/",
        PlatformAccountDetailView.as_view(),
        name="platform-account-detail",
    ),
    path(
        "platforms/accounts/<int:pk>/sync/",
        PlatformAccountSyncView.as_view(),
        name="platform-account-sync",
    ),
    path(
        "platforms/accounts/<int:pk>/sync-leetcode-recent/",
        LeetCodePublicSyncView.as_view(),
        name="leetcode-public-sync",
    ),
    path(
        "platforms/leetcode/import-history/",
        LeetCodeHistoryImportView.as_view(),
        name="leetcode-history-import",
    ),
    path(
        "platforms/leetcode/history-status/",
        LeetCodeHistoryStatusView.as_view(),
        name="leetcode-history-status",
    ),
    path(
        "platforms/codeforces/problemset/sync/",
        CodeforcesProblemsetSyncView.as_view(),
        name="codeforces-problemset-sync",
    ),
    path("platforms/parse-url/", ParseProblemUrlView.as_view(), name="parse-problem-url"),
]
