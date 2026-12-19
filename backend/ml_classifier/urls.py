"""URL routes for Phase 12 Local ML Mistake Classifier."""

from django.urls import path

from .views import MLPredictView, MLStatusView, MLTrainView

urlpatterns = [
    path("ml/status/", MLStatusView.as_view(), name="ml-status"),
    path("ml/train/", MLTrainView.as_view(), name="ml-train"),
    path("ml/predict/", MLPredictView.as_view(), name="ml-predict"),
]
