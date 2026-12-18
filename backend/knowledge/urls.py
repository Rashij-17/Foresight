"""URL routes for Knowledge Mapping & Proficiency Estimation (Phase 7)."""

from django.urls import path

from .views import ConceptDetailView, KnowledgeMapView, KnowledgeRecomputeView

urlpatterns = [
    path("knowledge/map/", KnowledgeMapView.as_view(), name="knowledge-map"),
    path("knowledge/recompute/", KnowledgeRecomputeView.as_view(), name="knowledge-recompute"),
    path("knowledge/concepts/<slug:slug>/", ConceptDetailView.as_view(), name="knowledge-concept-detail"),
]
