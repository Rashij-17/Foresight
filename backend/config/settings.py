"""
Django settings for Foresight backend (Phase 2: Production & Deployment Ready).

Environment variables are loaded from the repository root `.env` file if present.
- Production defaults safely to DEBUG=False and requires DJANGO_SECRET_KEY and DATABASE_URL.
- Local development uses SQLite when DJANGO_ENV != "production" and DATABASE_URL is omitted.
"""

import os
from datetime import timedelta
from pathlib import Path

from corsheaders.defaults import default_headers
from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent

load_dotenv(REPO_ROOT / ".env")


def _get_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _get_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return int(raw.strip())


def _get_csv(name: str, default: list[str]) -> list[str]:
    raw = os.getenv(name)
    if not raw:
        return default
    return [item.strip() for item in raw.split(",") if item.strip()]


ENVIRONMENT = os.getenv("DJANGO_ENV", "development").strip().lower()
IS_PRODUCTION = ENVIRONMENT == "production"

# Safe by default: DEBUG is False unless explicitly enabled in local development.
DEBUG = _get_bool("DJANGO_DEBUG", default=False)

SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "").strip()
if not SECRET_KEY:
    if DEBUG and not IS_PRODUCTION:
        SECRET_KEY = "dev-only-insecure-key-set-DJANGO_SECRET_KEY-in-env"
    else:
        raise ImproperlyConfigured(
            "DJANGO_SECRET_KEY must be set when DJANGO_DEBUG is False or DJANGO_ENV is production."
        )

def _normalize_host(raw: str) -> str:
    h = raw.strip()
    for prefix in ("https://", "http://"):
        if h.startswith(prefix):
            h = h[len(prefix):]
    return h.split("/", 1)[0].strip()


def _normalize_origin(raw: str) -> str:
    return raw.strip().rstrip("/")


ALLOWED_HOSTS = [
    _normalize_host(h)
    for h in _get_csv("DJANGO_ALLOWED_HOSTS", ["localhost", "127.0.0.1"])
    if _normalize_host(h)
]
_render_external_host = _normalize_host(os.getenv("RENDER_EXTERNAL_HOSTNAME", ""))
if _render_external_host and _render_external_host not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append(_render_external_host)

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third-party
    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    # Foresight modular monolith apps
    "accounts",
    "core",
    "platforms",
    "submissions",
    "analysis",
    "knowledge",
    "recommendations",
    "revision",
    "agent",
    "mentor",
    "ml_classifier",
    "prevention",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

# Database configuration (C-02):
# - Uses DATABASE_URL (PostgreSQL / Neon) when provided, with SSL and PgBouncer pooler detection.
# - Fails loudly in production if DATABASE_URL is missing (prevents silent ephemeral SQLite fallback).
# - Falls back to local SQLite only for non-production development.
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
REQUIRE_POSTGRES = _get_bool("REQUIRE_POSTGRES", default=IS_PRODUCTION)

if DATABASE_URL:
    import dj_database_url

    is_neon_pooler = "-pooler" in DATABASE_URL.lower()
    is_local_pg = any(h in DATABASE_URL.lower() for h in ("@localhost", "@127.0.0.1"))
    ssl_require = _get_bool("DB_SSL_REQUIRE", default=not is_local_pg)
    conn_max_age = _get_int("DB_CONN_MAX_AGE", default=0 if is_neon_pooler else 60)

    db_cfg = dj_database_url.parse(
        DATABASE_URL,
        conn_max_age=conn_max_age,
        conn_health_checks=True,
        ssl_require=ssl_require,
    )
    if is_neon_pooler:
        # Neon PgBouncer runs in transaction mode; server-side cursors must be disabled.
        db_cfg["DISABLE_SERVER_SIDE_CURSORS"] = True
    DATABASES = {"default": db_cfg}
elif REQUIRE_POSTGRES:
    raise ImproperlyConfigured(
        "DATABASE_URL must be set when DJANGO_ENV=production; silent SQLite fallback is disabled."
    )
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

# Cache configuration (DRF throttles use this backend).
# LocMemCache is acceptable for a single Gunicorn worker on Render Free tier;
# set USE_DB_CACHE=True to share throttle state across multiple workers at $0.
if _get_bool("USE_DB_CACHE", default=False):
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.db.DatabaseCache",
            "LOCATION": "foresight_cache_table",
        }
    }
else:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "foresight-default-cache",
        }
    }

# Custom Django user model configured prior to initial migrations (ADR-002)
AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": (
            "whitenoise.storage.CompressedManifestStaticFilesStorage"
            if IS_PRODUCTION
            else "whitenoise.storage.CompressedStaticFilesStorage"
        ),
    },
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Request & upload size limits (C-03): fits 5 MB JSON import & 1 MB CSV import with headroom.
DATA_UPLOAD_MAX_MEMORY_SIZE = _get_int("DATA_UPLOAD_MAX_MEMORY_SIZE", default=6 * 1024 * 1024)
FILE_UPLOAD_MAX_MEMORY_SIZE = _get_int("FILE_UPLOAD_MAX_MEMORY_SIZE", default=2 * 1024 * 1024)
DATA_UPLOAD_MAX_NUMBER_FIELDS = _get_int("DATA_UPLOAD_MAX_NUMBER_FIELDS", default=1000)

CORS_ALLOWED_ORIGINS = [
    _normalize_origin(o)
    for o in _get_csv(
        "CORS_ALLOWED_ORIGINS",
        ["http://localhost:5173", "http://127.0.0.1:5173"],
    )
    if _normalize_origin(o)
]
CORS_ALLOW_CREDENTIALS = True
CORS_ALLOW_HEADERS = (*default_headers, "x-foresight-auth-transport")
CSRF_TRUSTED_ORIGINS = [
    _normalize_origin(o)
    for o in _get_csv("CSRF_TRUSTED_ORIGINS", CORS_ALLOWED_ORIGINS)
    if _normalize_origin(o)
]

# Trusted reverse proxy & HTTPS handling (safe behind Render TLS termination proxy).
# Disable USE_X_FORWARDED_HOST by default so Vercel /api/* proxy rewrites forwarding
# `X-Forwarded-Host: <app>.vercel.app` do not trigger Django DisallowedHost 400s.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = _get_bool("USE_X_FORWARDED_HOST", default=False)
SECURE_SSL_REDIRECT = _get_bool("SECURE_SSL_REDIRECT", default=not DEBUG)
SECURE_REDIRECT_EXEMPT = [r"^api/health/?$"]

# Cookie & browser security headers (staged HSTS defaults safely to 1 hour in prod).
SESSION_COOKIE_SECURE = _get_bool("SESSION_COOKIE_SECURE", default=not DEBUG)
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = os.getenv("SESSION_COOKIE_SAMESITE", "Lax")
CSRF_COOKIE_SECURE = _get_bool("CSRF_COOKIE_SECURE", default=not DEBUG)
CSRF_COOKIE_SAMESITE = os.getenv("CSRF_COOKIE_SAMESITE", "Lax")

SECURE_HSTS_SECONDS = _get_int("SECURE_HSTS_SECONDS", default=3600 if not DEBUG else 0)
SECURE_HSTS_INCLUDE_SUBDOMAINS = _get_bool("SECURE_HSTS_INCLUDE_SUBDOMAINS", default=False)
SECURE_HSTS_PRELOAD = _get_bool("SECURE_HSTS_PRELOAD", default=False)
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
X_FRAME_OPTIONS = "DENY"

# Codeforces sync operational bounds (free-tier worker protection).
CF_MAX_SYNC_COUNT = _get_int("CF_MAX_SYNC_COUNT", default=100)
CF_SYNC_LOCK_STALE_SECONDS = _get_int("CF_SYNC_LOCK_STALE_SECONDS", default=120)
CF_SYNC_TIMEOUT_SECONDS = _get_int("CF_SYNC_TIMEOUT_SECONDS", default=10)
CF_SYNC_BUDGET_SECONDS = _get_int("CF_SYNC_BUDGET_SECONDS", default=45)

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "60/minute",
        "user": "240/minute",
        "auth": "15/minute",
    },
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "AUTH_HEADER_TYPES": ("Bearer",),
}

# HttpOnly refresh cookie settings for browser SPA authentication (C-04).
# Preferred setup uses Vercel /api/* rewrite proxy so frontend & backend are same-site ("Lax").
# For direct cross-site Vercel -> Render requests, set AUTH_REFRESH_COOKIE_SAMESITE=None.
AUTH_REFRESH_COOKIE_NAME = os.getenv("AUTH_REFRESH_COOKIE_NAME", "foresight_refresh")
AUTH_REFRESH_COOKIE_SAMESITE = os.getenv("AUTH_REFRESH_COOKIE_SAMESITE", "Lax")
AUTH_REFRESH_COOKIE_SECURE = _get_bool("AUTH_REFRESH_COOKIE_SECURE", default=not DEBUG)
AUTH_REFRESH_COOKIE_PATH = os.getenv("AUTH_REFRESH_COOKIE_PATH", "/api/auth/")
AUTH_REFRESH_COOKIE_MAX_AGE = int(SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds())

# Production logging to stdout with automatic sensitive-data redaction.
LOG_LEVEL = os.getenv("DJANGO_LOG_LEVEL", "INFO").upper()
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {
        "redact_secrets": {
            "()": "config.logging_filters.SensitiveDataFilter",
        },
    },
    "formatters": {
        "standard": {
            "format": "%(asctime)s %(levelname)s %(name)s: %(message)s",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "filters": ["redact_secrets"],
            "formatter": "standard",
        },
    },
    "root": {
        "handlers": ["console"],
        "level": LOG_LEVEL,
    },
    "loggers": {
        "django.request": {
            "handlers": ["console"],
            "level": "WARNING",
            "propagate": False,
        },
        "django.security": {
            "handlers": ["console"],
            "level": "WARNING",
            "propagate": False,
        },
    },
}
