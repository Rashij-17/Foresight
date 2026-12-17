from django.contrib import admin

from .models import MistakeCategory, SubmissionAnalysis, SubmissionMistake


@admin.register(MistakeCategory)
class MistakeCategoryAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "default_layer", "is_verdict_category")


@admin.register(SubmissionAnalysis)
class SubmissionAnalysisAdmin(admin.ModelAdmin):
    list_display = ("submission", "estimated_time_complexity", "estimated_space_complexity", "analyzed_at")


@admin.register(SubmissionMistake)
class SubmissionMistakeAdmin(admin.ModelAdmin):
    list_display = ("id", "submission", "epistemic_layer", "category", "rule_code", "confidence", "user_feedback_status")
    list_filter = ("epistemic_layer", "source_tool", "user_feedback_status")
