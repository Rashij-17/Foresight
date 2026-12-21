"""Serializers for connected platform accounts and problem catalog."""

import re

from rest_framework import serializers

from .crypto import encrypt_secret
from .models import PlatformAccount, PlatformChoice, Problem

_PROFILE_URL_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        "codeforces",
        re.compile(r"^(?:https?://)?(?:www\.)?codeforces\.com/profile/([^/?#]+)", re.IGNORECASE),
    ),
    (
        "leetcode",
        re.compile(r"^(?:https?://)?(?:www\.)?leetcode\.com/(?:u/)?([^/?#]+)", re.IGNORECASE),
    ),
    (
        "geeksforgeeks",
        re.compile(
            r"^(?:https?://)?(?:www\.|auth\.)?geeksforgeeks\.org/user/([^/?#]+)",
            re.IGNORECASE,
        ),
    ),
    (
        "atcoder",
        re.compile(r"^(?:https?://)?(?:www\.)?atcoder\.jp/users/([^/?#]+)", re.IGNORECASE),
    ),
    (
        "codechef",
        re.compile(r"^(?:https?://)?(?:www\.)?codechef\.com/users/([^/?#]+)", re.IGNORECASE),
    ),
    (
        "hackerrank",
        re.compile(
            r"^(?:https?://)?(?:www\.)?hackerrank\.com/(?:profile/)?([^/?#]+)",
            re.IGNORECASE,
        ),
    ),
]

_LEETCODE_RESERVED_SLUGS = {
    "problems",
    "problemset",
    "contest",
    "explore",
    "discuss",
    "studyplan",
    "interview",
    "u",
}


class ProblemSerializer(serializers.ModelSerializer):
    """Canonical problem metadata serializer."""

    class Meta:
        model = Problem
        fields = (
            "id",
            "platform",
            "external_id",
            "numeric_id",
            "title",
            "canonical_url",
            "difficulty_label",
            "difficulty_numeric",
            "constraints_summary",
            "raw_tags",
            "solved_count",
        )


class PlatformAccountSerializer(serializers.ModelSerializer):
    """Owner-safe serializer hiding encrypted credentials while exposing status."""

    api_key = serializers.CharField(write_only=True, required=False, allow_blank=True)
    api_secret = serializers.CharField(write_only=True, required=False, allow_blank=True)
    has_api_credentials = serializers.BooleanField(read_only=True)

    class Meta:
        model = PlatformAccount
        fields = (
            "id",
            "platform",
            "handle",
            "include_sources_consent",
            "has_api_credentials",
            "api_key",
            "api_secret",
            "sync_status",
            "last_error",
            "last_synced_submission_id",
            "last_synced_at",
            "profile_metadata",
            "sync_metadata",
            "rating_history",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "has_api_credentials",
            "sync_status",
            "last_error",
            "last_synced_submission_id",
            "last_synced_at",
            "profile_metadata",
            "sync_metadata",
            "rating_history",
            "created_at",
            "updated_at",
        )

    def validate_handle(self, value: str) -> str:
        clean = value.strip().rstrip("/")
        for expected_platform, pattern in _PROFILE_URL_PATTERNS:
            if match := pattern.match(clean):
                extracted = match.group(1).strip()
                if expected_platform == "leetcode" and extracted.lower() in _LEETCODE_RESERVED_SLUGS:
                    raise serializers.ValidationError(
                        "Enter a LeetCode profile URL (e.g. https://leetcode.com/u/username/) or username."
                    )
                clean = extracted
                break
        if not clean or "://" in clean or "/" in clean:
            raise serializers.ValidationError(
                "Enter your username/handle only (or a valid profile URL), e.g. rashijohari89."
            )
        return clean

    def validate(self, attrs: dict) -> dict:
        api_key = attrs.get("api_key", "")
        api_secret = attrs.get("api_secret", "")
        consent = attrs.get(
            "include_sources_consent",
            self.instance.include_sources_consent if self.instance else False,
        )
        if (api_key and not api_secret) or (api_secret and not api_key):
            raise serializers.ValidationError(
                "Both api_key and api_secret must be provided together."
            )
        if (api_key or api_secret) and not consent:
            raise serializers.ValidationError(
                "Explicit include_sources_consent=true is required to store Codeforces API credentials."
            )
        return attrs

    def create(self, validated_data: dict) -> PlatformAccount:
        api_key = validated_data.pop("api_key", "").strip()
        api_secret = validated_data.pop("api_secret", "").strip()
        platform = validated_data["platform"]
        sync_status = (
            PlatformAccount.SyncStatus.IDLE
            if platform == PlatformChoice.CODEFORCES
            else PlatformAccount.SyncStatus.MANUAL_ONLY
        )
        return PlatformAccount.objects.create(
            **validated_data,
            encrypted_api_key=encrypt_secret(api_key) if api_key else "",
            encrypted_api_secret=encrypt_secret(api_secret) if api_secret else "",
            sync_status=sync_status,
        )

    def update(self, instance: PlatformAccount, validated_data: dict) -> PlatformAccount:
        api_key = validated_data.pop("api_key", None)
        api_secret = validated_data.pop("api_secret", None)
        for attr, val in validated_data.items():
            setattr(instance, attr, val)
        if api_key is not None and api_secret is not None:
            instance.encrypted_api_key = encrypt_secret(api_key.strip()) if api_key else ""
            instance.encrypted_api_secret = (
                encrypt_secret(api_secret.strip()) if api_secret else ""
            )
        if not instance.include_sources_consent:
            instance.encrypted_api_key = ""
            instance.encrypted_api_secret = ""
        instance.save()
        return instance


class CodeforcesSyncRequestSerializer(serializers.Serializer):
    count = serializers.IntegerField(min_value=1, max_value=500, default=50)
    include_sources = serializers.BooleanField(default=False)


class ParseUrlSerializer(serializers.Serializer):
    url = serializers.URLField(max_length=500)
