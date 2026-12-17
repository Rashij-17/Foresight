from django.contrib import admin

from .models import Submission


@admin.register(Submission)
class SubmissionAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "user",
        "platform",
        "problem",
        "language",
        "verdict",
        "attempt_sequence",
        "analysis_status",
        "submitted_at",
    )
    list_filter = ("platform", "language", "verdict", "import_source")
    search_fields = ("user__username", "problem__title", "external_submission_id")
