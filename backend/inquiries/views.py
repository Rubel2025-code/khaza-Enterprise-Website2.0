from datetime import timedelta

from django.utils import timezone
from rest_framework import mixins, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework.viewsets import GenericViewSet

from accounts.permissions import IsAdminRole
from vehicles.pagination import StandardPagination

from .filters import InquiryFilter
from .models import ContactInquiry
from .serializers import AdminInquirySerializer, ContactSerializer

THANKS = "Thank you! We have received your message and will contact you soon."
DUPLICATE_WINDOW = timedelta(minutes=10)


class ContactView(APIView):
    """Public contact form. Anyone may submit; nothing about stored data is ever returned."""

    authentication_classes: list = []  # a stale token must not break the public form
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "contact"

    def post(self, request):
        serializer = ContactSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)

        if data.pop("website", ""):
            return Response({"detail": THANKS}, status=status.HTTP_201_CREATED)  # bot: look successful, store nothing

        recently = ContactInquiry.objects.filter(
            phone=data["phone"], message=data["message"], created_at__gte=timezone.now() - DUPLICATE_WINDOW
        )
        if not recently.exists():  # double-click / retry: accept, but store only once
            ContactInquiry.objects.create(
                name=data["name"], phone=data["phone"], email=data.get("email", ""), message=data["message"]
            )
        return Response({"detail": THANKS}, status=status.HTTP_201_CREATED)


class AdminInquiryViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.UpdateModelMixin, mixins.DestroyModelMixin, GenericViewSet
):
    """Inbox: list/filter/search, read one, PATCH status and admin_note, delete (spam cleanup)."""

    permission_classes = [IsAdminRole]
    serializer_class = AdminInquirySerializer
    queryset = ContactInquiry.objects.all()
    filterset_class = InquiryFilter
    search_fields = ["name", "phone", "email", "message"]
    ordering_fields = ["created_at", "status"]
    pagination_class = StandardPagination
    http_method_names = ["get", "patch", "delete", "head", "options"]
