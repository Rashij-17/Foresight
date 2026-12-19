"""URL routes for Phase 13 Predictive Mistake Prevention."""

from django.urls import path

from .views import PreSubmitCheckView

urlpatterns = [
    path("prevention/check/", PreSubmitCheckView.as_view(), name="prevention-check"),
]
