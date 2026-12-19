"""Field-level symmetric encryption for optional platform API credentials."""

import base64
import hashlib
import os

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


def _get_fernet() -> Fernet:
    raw_key = os.getenv("FIELD_ENCRYPTION_KEY", "").strip()
    if raw_key and not raw_key.startswith("replace-with-"):
        try:
            return Fernet(raw_key.encode("utf-8"))
        except (ValueError, TypeError) as exc:
            raise ImproperlyConfigured(
                "FIELD_ENCRYPTION_KEY is not a valid Fernet key."
            ) from exc

    if settings.DEBUG:
        # Deterministic dev-only key derived from SECRET_KEY when FIELD_ENCRYPTION_KEY is unset.
        digest = hashlib.sha256(settings.SECRET_KEY.encode("utf-8")).digest()
        derived = base64.urlsafe_b64encode(digest)
        return Fernet(derived)

    raise ImproperlyConfigured(
        "FIELD_ENCRYPTION_KEY must be configured in production when encrypting credentials."
    )


def encrypt_secret(plaintext: str) -> str:
    """Encrypt a secret string using Fernet symmetric encryption."""
    if not plaintext:
        return ""
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str) -> str:
    """Decrypt a stored ciphertext secret; returns empty string if empty."""
    if not ciphertext:
        return ""
    try:
        return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError("Unable to decrypt stored platform credential.") from exc
