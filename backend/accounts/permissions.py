"""Object-level ownership permissions enforcing strict tenant isolation."""

from rest_framework.permissions import BasePermission


class IsOwner(BasePermission):
    """Allow access only when the object is owned by or is the authenticated user."""

    def has_object_permission(self, request, view, obj) -> bool:
        if hasattr(obj, "user_id"):
            return obj.user_id == request.user.id
        return obj == request.user
