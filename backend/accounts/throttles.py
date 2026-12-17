"""Rate-limiting throttles for authentication endpoints."""

from rest_framework.throttling import AnonRateThrottle


class AuthRateThrottle(AnonRateThrottle):
    """Restrict bursts on login and registration endpoints."""

    scope = "auth"
