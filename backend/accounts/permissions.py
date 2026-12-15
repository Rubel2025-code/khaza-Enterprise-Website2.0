from rest_framework.permissions import BasePermission

from .models import User


def _active_user(request):
    user = request.user
    return user if user and user.is_authenticated and user.is_active else None


class IsAdminRole(BasePermission):
    """Administrators only. The role is read from the database on every request."""

    message = "Administrator access required."

    def has_permission(self, request, view):
        user = _active_user(request)
        return bool(user and user.role == User.Role.ADMIN)


class IsCustomerRole(BasePermission):
    message = "Customer access required."

    def has_permission(self, request, view):
        user = _active_user(request)
        return bool(user and user.role == User.Role.CUSTOMER)


class IsOwnerOrAdmin(BasePermission):
    """Object-level: the object's `customer` is the requester, or the requester is an admin."""

    def has_object_permission(self, request, view, obj):
        user = _active_user(request)
        if not user:
            return False
        return user.role == User.Role.ADMIN or getattr(obj, "customer_id", None) == user.id
