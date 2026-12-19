from django.apps import AppConfig


class MlClassifierConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "ml_classifier"
    verbose_name = "Local ML Mistake Classifier"
