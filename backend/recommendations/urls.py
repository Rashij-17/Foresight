"""URL routes for personalized recommendations."""

from django.urls import path

from .views import (
    RecommendationFeedbackView,
    RecommendationListView,
    RecommendationRefreshView,
)

urlpatterns = [
    path("recommendations/", RecommendationListView.as_view(), name="recommendation-list"),
    path(
        "recommendations/refresh/",
        RecommendationRefreshView.as_view(),
        name="recommendation-refresh",
    ),
    path(
        "recommendations/<int:pk>/feedback/",
        RecommendationFeedbackView.as_view(),
        name="recommendation-feedback",
    ),
]
