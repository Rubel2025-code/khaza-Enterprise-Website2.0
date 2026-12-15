from django.conf import settings
from django.contrib.auth.models import update_last_login
from django.db.models import Count
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import ListAPIView, RetrieveUpdateAPIView
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from .models import User
from .permissions import IsAdminRole
from .serializers import (
    AdminCustomerSerializer,
    ChangePasswordSerializer,
    LoginSerializer,
    MeSerializer,
    RegisterSerializer,
    UserSerializer,
)


# --- refresh-cookie helpers ------------------------------------------------------------
def set_refresh_cookie(response, token):
    response.set_cookie(
        settings.JWT_REFRESH_COOKIE_NAME,
        str(token),
        max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()),
        httponly=True,
        secure=settings.JWT_REFRESH_COOKIE_SECURE,
        samesite=settings.JWT_REFRESH_COOKIE_SAMESITE,
        path=settings.JWT_REFRESH_COOKIE_PATH,
    )


def clear_refresh_cookie(response):
    response.delete_cookie(
        settings.JWT_REFRESH_COOKIE_NAME,
        path=settings.JWT_REFRESH_COOKIE_PATH,
        samesite=settings.JWT_REFRESH_COOKIE_SAMESITE,
    )


def tokens_response(user, status_code=status.HTTP_200_OK):
    refresh = RefreshToken.for_user(user)
    response = Response({"access": str(refresh.access_token), "user": UserSerializer(user).data}, status=status_code)
    set_refresh_cookie(response, refresh)
    return response


def require_ajax_header(request):
    """Cookie-authenticated endpoints need a header a cross-site HTML form cannot send
    (it forces a CORS preflight, which only allow-listed origins pass)."""
    if request.headers.get("X-Requested-With") != "XMLHttpRequest":
        raise PermissionDenied("Missing required header.")


class PublicAuthView(APIView):
    """Public endpoint: no JWT parsing (a stale Authorization header must not cause a 401)."""

    authentication_classes: list = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def get_authenticate_header(self, request):
        # With no authenticators DRF turns every 401 into a 403. Advertising the scheme
        # keeps "Invalid email or password." a proper 401 for the frontend to handle.
        return 'Bearer realm="api"'


# --- registration / session endpoints --------------------------------------------------
class RegisterView(PublicAuthView):
    throttle_scope = "register"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return tokens_response(user, status.HTTP_201_CREATED)


class LoginView(PublicAuthView):
    def post(self, request):
        serializer = LoginSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        update_last_login(None, user)
        return tokens_response(user)


class RefreshView(PublicAuthView):
    def post(self, request):
        require_ajax_header(request)

        def unauthorized():
            response = Response({"detail": "Session expired. Please log in again."}, status=status.HTTP_401_UNAUTHORIZED)
            clear_refresh_cookie(response)
            return response

        raw = request.COOKIES.get(settings.JWT_REFRESH_COOKIE_NAME)
        if not raw:
            return unauthorized()
        try:
            old = RefreshToken(raw)  # validates signature, expiry and blacklist
            user = User.objects.filter(pk=old["user_id"], is_active=True).first()
            if user is None:
                return unauthorized()
            data = TokenRefreshSerializer(data={"refresh": raw})
            data.is_valid(raise_exception=True)
        except (TokenError, InvalidToken):
            return unauthorized()
        response = Response({"access": data.validated_data["access"]})
        set_refresh_cookie(response, data.validated_data.get("refresh", raw))
        return response


class LogoutView(PublicAuthView):
    def post(self, request):
        require_ajax_header(request)
        raw = request.COOKIES.get(settings.JWT_REFRESH_COOKIE_NAME)
        if raw:
            try:
                RefreshToken(raw).blacklist()
            except TokenError:
                pass  # already invalid/expired/blacklisted: logout is idempotent
        response = Response(status=status.HTTP_204_NO_CONTENT)
        clear_refresh_cookie(response)
        return response


# --- own account -----------------------------------------------------------------------
class MeView(RetrieveUpdateAPIView):
    serializer_class = MeSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        return User.objects.select_related("profile").get(pk=self.request.user.pk)


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = request.user
        user.set_password(serializer.validated_data["new_password"])
        user.save()
        # Sign out every other session: blacklist all of this user's outstanding refresh tokens.
        for token in OutstandingToken.objects.filter(user=user):
            BlacklistedToken.objects.get_or_create(token=token)
        return tokens_response(user)  # keep the current session alive with fresh tokens


# --- administrator: customer management ------------------------------------------------
class AdminCustomerQuerysetMixin:
    permission_classes = [IsAdminRole]
    serializer_class = AdminCustomerSerializer

    def get_queryset(self):
        # Customers only: administrator accounts are never exposed or editable here.
        return (
            User.objects.filter(role=User.Role.CUSTOMER)
            .select_related("profile")
            .annotate(bookings_count=Count("bookings"))
            .order_by("-created_at")
        )


class AdminCustomerListView(AdminCustomerQuerysetMixin, ListAPIView):
    filterset_fields = ["is_active"]
    search_fields = ["email", "full_name", "phone"]
    ordering_fields = ["created_at", "full_name", "bookings_count"]


class AdminCustomerDetailView(AdminCustomerQuerysetMixin, RetrieveUpdateAPIView):
    http_method_names = ["get", "patch", "head", "options"]
