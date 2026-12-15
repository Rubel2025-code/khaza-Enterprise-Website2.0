from django.db.models import Prefetch
from rest_framework import status
from rest_framework.generics import GenericAPIView, ListAPIView, ListCreateAPIView, RetrieveAPIView, RetrieveUpdateAPIView
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from accounts.permissions import IsAdminRole, IsCustomerRole
from payments.models import Payment
from vehicles.models import VehicleImage
from vehicles.pagination import StandardPagination

from . import services
from .filters import BookingFilter
from .models import Booking
from .serializers import (
    AdminBookingSerializer,
    AdminBookingStatusSerializer,
    BookingCreateSerializer,
    BookingSerializer,
    CancelBookingSerializer,
)

SEARCH_FIELDS = ["reference", "customer__email", "customer__full_name", "customer__phone", "vehicle__name"]
ORDERING_FIELDS = ["created_at", "start_date", "total_amount", "status"]


def _vehicle_images():
    return Prefetch("vehicle__images", queryset=VehicleImage.objects.order_by("-is_primary", "sort_order", "id"))


# --- customer --------------------------------------------------------------------------
class CustomerBookingMixin:
    permission_classes = [IsCustomerRole]
    serializer_class = BookingSerializer
    lookup_field = "reference"

    def get_queryset(self):
        return (
            Booking.objects.filter(customer=self.request.user)  # a customer can only ever reach their own
            .select_related("vehicle")
            .prefetch_related(_vehicle_images(), "payments")
        )

    def output(self, booking, http_status=status.HTTP_200_OK):
        fresh = self.get_queryset().get(pk=booking.pk)
        return Response(BookingSerializer(fresh, context=self.get_serializer_context()).data, status=http_status)


class BookingListCreateView(CustomerBookingMixin, ListCreateAPIView):
    filterset_class = BookingFilter
    ordering_fields = ["created_at", "start_date"]
    pagination_class = StandardPagination

    def get_throttles(self):
        throttles = super().get_throttles()
        if self.request.method == "POST":
            self.throttle_scope = "booking_create"
            throttles.append(ScopedRateThrottle())
        return throttles

    def create(self, request, *args, **kwargs):
        serializer = BookingCreateSerializer(data=request.data, context=self.get_serializer_context())
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        booking, created = services.create_booking(customer=request.user, vehicle=data.pop("vehicle"), data=data)
        return self.output(booking, status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class BookingDetailView(CustomerBookingMixin, RetrieveAPIView):
    pass


class BookingCancelView(CustomerBookingMixin, GenericAPIView):
    def post(self, request, reference):
        booking = self.get_object()  # 404 unless it belongs to the requester
        serializer = CancelBookingSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        booking = services.cancel_by_customer(
            booking_id=booking.pk, customer=request.user, reason=serializer.validated_data["reason"]
        )
        return self.output(booking)


# --- administrator ---------------------------------------------------------------------
class AdminBookingMixin:
    permission_classes = [IsAdminRole]
    serializer_class = AdminBookingSerializer
    lookup_field = "reference"

    def get_queryset(self):
        return (
            Booking.objects.select_related("customer", "vehicle", "reviewed_by")
            .prefetch_related(_vehicle_images(), Prefetch("payments", queryset=Payment.objects.select_related("method").order_by("id")))
        )


class AdminBookingListView(AdminBookingMixin, ListAPIView):
    filterset_class = BookingFilter
    search_fields = SEARCH_FIELDS
    ordering_fields = ORDERING_FIELDS
    pagination_class = StandardPagination


class AdminBookingDetailView(AdminBookingMixin, RetrieveUpdateAPIView):
    """GET, or PATCH {"admin_note": "..."}. Status only changes through the status endpoint."""

    http_method_names = ["get", "patch", "head", "options"]


class AdminBookingStatusView(AdminBookingMixin, GenericAPIView):
    def post(self, request, reference):
        booking = self.get_object()
        serializer = AdminBookingStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.change_status(
            booking_id=booking.pk, new_status=serializer.validated_data["status"],
            admin=request.user, note=serializer.validated_data["note"],
        )
        fresh = self.get_queryset().get(pk=booking.pk)
        return Response(AdminBookingSerializer(fresh, context=self.get_serializer_context()).data)
