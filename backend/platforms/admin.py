from django.contrib import admin

from .models import PlatformAccount, Problem


@admin.register(PlatformAccount)
class PlatformAccountAdmin(admin.ModelAdmin):
    list_display = ("user", "platform", "handle", "sync_status", "include_sources_consent", "last_synced_at")
    list_filter = ("platform", "sync_status")
    search_fields = ("user__username", "handle")


@admin.register(Problem)
class ProblemAdmin(admin.ModelAdmin):
    list_display = ("platform", "external_id", "title", "difficulty_label", "difficulty_numeric")
    list_filter = ("platform",)
    search_fields = ("external_id", "title")
