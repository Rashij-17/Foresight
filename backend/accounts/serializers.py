"""Serializers for authentication, onboarding, and personalized profile settings."""

from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.db.models import Q
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed

from .models import DEFAULT_RANKING_WEIGHTS, SUPPORTED_LANGUAGES, UserProfile

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    """Public-safe representation of the authenticated User."""

    class Meta:
        model = User
        fields = ("id", "username", "email", "onboarding_completed", "date_joined")
        read_only_fields = fields


class UserProfileSerializer(serializers.ModelSerializer):
    """Serializer for viewing and updating personalized learner settings."""

    class Meta:
        model = UserProfile
        fields = (
            "id",
            "preferred_languages",
            "experience_level",
            "learning_goal",
            "interview_goal",
            "daily_practice_target_minutes",
            "daily_problem_target",
            "ranking_weights",
            "allow_ml_training_consent",
            "allow_external_llm_consent",
            "updated_at",
        )
        read_only_fields = ("id", "updated_at")

    def validate_preferred_languages(self, value: list[str]) -> list[str]:
        if not isinstance(value, list) or not value:
            raise serializers.ValidationError("Select at least one preferred programming language.")
        normalized: list[str] = []
        for lang in value:
            if not isinstance(lang, str):
                raise serializers.ValidationError("Language entries must be strings.")
            clean = lang.strip().lower()
            if clean not in SUPPORTED_LANGUAGES:
                raise serializers.ValidationError(
                    f"Unsupported language '{lang}'. Supported: {', '.join(SUPPORTED_LANGUAGES)}."
                )
            if clean not in normalized:
                normalized.append(clean)
        return normalized

    def validate_ranking_weights(self, value: dict[str, float]) -> dict[str, float]:
        if not isinstance(value, dict):
            raise serializers.ValidationError("ranking_weights must be an object.")
        allowed_keys = set(DEFAULT_RANKING_WEIGHTS.keys())
        unknown = set(value.keys()) - allowed_keys
        if unknown:
            raise serializers.ValidationError(
                f"Unknown ranking weight keys: {', '.join(sorted(unknown))}."
            )
        merged = dict(DEFAULT_RANKING_WEIGHTS)
        for key, raw_weight in value.items():
            if isinstance(raw_weight, bool) or not isinstance(raw_weight, (int, float)):
                raise serializers.ValidationError(f"Weight '{key}' must be numeric.")
            if raw_weight < 0.0 or raw_weight > 1.0:
                raise serializers.ValidationError(f"Weight '{key}' must be between 0.0 and 1.0.")
            merged[key] = round(float(raw_weight), 4)
        return merged


class RegisterSerializer(serializers.Serializer):
    """Validates and creates a new User account with password strength checks."""

    username = serializers.CharField(min_length=3, max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)

    def validate_username(self, value: str) -> str:
        return value.strip()

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate(self, attrs: dict) -> dict:
        username = attrs["username"]
        email = attrs["email"]
        existing = (
            User.objects.filter(Q(username__iexact=username) | Q(email__iexact=email))
            .values("username", "email")
            .first()
        )
        if existing:
            if existing["username"].lower() == username.lower():
                raise serializers.ValidationError({"username": "A user with this username already exists."})
            raise serializers.ValidationError({"email": "A user with this email already exists."})
        candidate = User(username=username, email=email)
        validate_password(attrs["password"], user=candidate)
        return attrs

    def create(self, validated_data: dict) -> User:
        return User.objects.create_user(
            username=validated_data["username"],
            email=validated_data["email"],
            password=validated_data["password"],
        )


class LoginSerializer(serializers.Serializer):
    """Authenticates a user by username or email and password."""

    identifier = serializers.CharField()
    password = serializers.CharField(write_only=True)

    def validate(self, attrs: dict) -> dict:
        identifier = attrs["identifier"].strip()
        password = attrs["password"]

        if not identifier:
            raise AuthenticationFailed("Invalid credentials.")

        if "@" in identifier:
            matched_user = User.objects.filter(email__iexact=identifier).first()
        else:
            # Case-insensitive lookup avoids failures caused by mobile keyboard auto-capitalization.
            matched_user = User.objects.filter(username__iexact=identifier).first()

        if matched_user is None:
            raise AuthenticationFailed("Invalid credentials.")

        user = authenticate(username=matched_user.username, password=password)
        if user is None or not user.is_active:
            raise AuthenticationFailed("Invalid credentials.")

        attrs["user"] = user
        return attrs


class LogoutSerializer(serializers.Serializer):
    """Validates optional refresh token body for server-side blacklisting on logout."""

    refresh = serializers.CharField(required=False, allow_blank=True)


class OnboardingSerializer(serializers.Serializer):
    """Completes initial learner onboarding and updates profile atomically."""

    preferred_languages = serializers.ListField(
        child=serializers.CharField(),
        required=False,
    )
    experience_level = serializers.ChoiceField(choices=UserProfile.ExperienceLevel.choices)
    learning_goal = serializers.ChoiceField(choices=UserProfile.LearningGoal.choices)
    interview_goal = serializers.ChoiceField(choices=UserProfile.InterviewGoal.choices)
    daily_practice_target_minutes = serializers.IntegerField(min_value=5, max_value=600)
    daily_problem_target = serializers.IntegerField(min_value=1, max_value=50, required=False)

    def save(self, *, user: User) -> UserProfile:
        profile, _ = UserProfile.objects.get_or_create(user=user)
        payload = dict(self.validated_data)
        profile_serializer = UserProfileSerializer(
            instance=profile,
            data=payload,
            partial=True,
        )
        profile_serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            profile_serializer.save()
            if not user.onboarding_completed:
                user.onboarding_completed = True
                user.save(update_fields=["onboarding_completed", "updated_at"])

        return profile
