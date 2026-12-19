"""DRF serializers for Phase 12 Local ML Mistake Classifier."""

from rest_framework import serializers

from .models import MLModelRun


class MLModelRunSerializer(serializers.ModelSerializer):
    class Meta:
        model = MLModelRun
        fields = [
            "id",
            "algorithm",
            "sample_count",
            "distinct_problems_count",
            "class_count",
            "consented_only",
            "cv_scheme",
            "macro_f1",
            "accuracy",
            "baseline_macro_f1",
            "promoted",
            "metrics_json",
            "artifact_size_bytes",
            "feature_schema_version",
            "created_at",
        ]


class MLTrainSerializer(serializers.Serializer):
    algorithm = serializers.ChoiceField(
        choices=["logistic_regression", "decision_tree", "random_forest", "linear_svc"],
        default="logistic_regression",
    )


class MLPredictSerializer(serializers.Serializer):
    submission_id = serializers.IntegerField()
