from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User, UserProfile


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    """Admin registration for Foresight's custom User model."""

    fieldsets = UserAdmin.fieldsets + (
        ("Foresight Status", {"fields": ("onboarding_completed",)}),
    )
    list_display = ("username", "email", "onboarding_completed", "is_staff", "date_joined")


@admin.register(UserProfile)
class UserProfileAdmin(admin.ModelAdmin):
    """Admin registration for personalized learner profiles."""

    list_display = (
        "user",
        "experience_level",
        "learning_goal",
        "interview_goal",
        "daily_practice_target_minutes",
        "updated_at",
    )
    search_fields = ("user__username", "user__email")
