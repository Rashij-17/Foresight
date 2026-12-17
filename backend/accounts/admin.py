from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    """Admin registration for Foresight's custom User model."""

    fieldsets = UserAdmin.fieldsets + (
        ("Foresight Status", {"fields": ("onboarding_completed",)}),
    )
    list_display = ("username", "email", "onboarding_completed", "is_staff", "date_joined")
