"""Logging filters that redact credentials, tokens, and sensitive query parameters."""

import logging
import re

_PATTERNS = (
    (re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE), r"\1[REDACTED]"),
    (
        re.compile(
            r"((?:apiKey|apiSig|api_key|api_secret|password|secret|token|refresh|access|DJANGO_SECRET_KEY|FIELD_ENCRYPTION_KEY)\s*[=:]\s*['\"]?)([^&\s'\",}]+)",
            re.IGNORECASE,
        ),
        r"\1[REDACTED]",
    ),
    (re.compile(r"(postgres(?:ql)?://[^:\s/]+:)([^@\s]+)(@)", re.IGNORECASE), r"\1[REDACTED]\3"),
)


def redact_sensitive_text(value: str) -> str:
    """Replace sensitive credentials, tokens, and URL passwords in log text."""
    if not value:
        return value
    text = str(value)
    for pattern, replacement in _PATTERNS:
        text = pattern.sub(replacement, text)
    return text


class SensitiveDataFilter(logging.Filter):
    """Attach to handlers so secrets never reach Render/stdout log streams."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            rendered = record.getMessage()
        except Exception:
            rendered = str(record.msg)
        redacted = redact_sensitive_text(rendered)
        if redacted != rendered:
            record.msg = redacted
            record.args = ()
        return True
