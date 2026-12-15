from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.generics import GenericAPIView, ListAPIView, ListCreateAPIView, RetrieveAPIView
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.viewsets import ModelViewSet

from accounts.permissions import IsAdminRole, IsCustomerRole
from bookings.models import Booking
from vehicles.pagination import StandardPagination

from . import services
from .filters import PaymentFilter
from .models import Payment, PaymentMethodConfig
from .serializers import (
    AdminPaymentCreateSerializer,
    AdminPaymentMethodSerializer,
    AdminPaymentSerializer,
    PaymentMethodPublicSerializer,
    PaymentSerializer,
    ReasonSerializer,
    SubmitPaymentSerializer,
    VerifyPaymentSerializer,
)


# --- public / customer -----------------------------------------------------------------
class PaymentMethodListView(ListAPIView):
    """Active payment methods with the instructions the administrator configured."""

    authentication_classes: list = []
    permission_classes = [AllowAny]
    serializer_class = PaymentMethodPublicSerializer
    pagination_class = None
    queryset = PaymentMethodConfig.objects.filter(is_active=True)


class BookingPaymentsView(GenericAPIView):
    """GET: payment history of one of my bookings. POST: choose cash or submit a transaction ID."""

    permission_classes = [IsCustomerRole]
    serializer_class = PaymentSerializer
    pagination_class = None

    def get_throttles(self):
        throttles = super().get_throttles()
        if self.request.method == "POST":
            self.throttle_scope = "payment_submit"
            throttles.append(ScopedRateThrottle())
        return throttles

    def get_booking(self, reference):
        return get_object_or_404(Booking, reference=reference, customer=self.request.user)  # own bookings only

    def get(self, request, reference):
        booking = self.get_booking(reference)
        payments = booking.payments.select_related("method").order_by("-id")
        return Response(PaymentSerializer(payments, many=True, context=self.get_serializer_context()).data)

    def post(self, request, reference):
        booking = self.get_booking(reference)
        serializer = SubmitPaymentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        payment, created = services.submit_payment(
            customer=request.user, booking_id=booking.pk, method=data.pop("method"), data=data
        )
        payment = Payment.objects.select_related("method").get(pk=payment.pk)
        return Response(
            PaymentSerializer(payment, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


# --- administrator ---------------------------------------------------------------------
class AdminPaymentMethodViewSet(ModelViewSet):
    permission_classes = [IsAdminRole]
    serializer_class = AdminPaymentMethodSerializer
    queryset = PaymentMethodConfig.objects.all()
    pagination_class = None

    def destroy(self, request, *args, **kwargs):
        method = self.get_object()
        if method.payments.exists():
            return Response(
                {"detail": "This method has payments on record. Deactivate it instead of deleting it."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        method.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminPaymentMixin:
    permission_classes = [IsAdminRole]
    serializer_class = AdminPaymentSerializer

    def get_queryset(self):
        return Payment.objects.select_related(
            "method", "verified_by", "refunded_by", "booking__customer", "booking__vehicle"
        )

    def output(self, payment, http_status=status.HTTP_200_OK):
        fresh = self.get_queryset().get(pk=payment.pk)
        return Response(AdminPaymentSerializer(fresh, context=self.get_serializer_context()).data, status=http_status)


class AdminPaymentListCreateView(AdminPaymentMixin, ListCreateAPIView):
    filterset_class = PaymentFilter
    search_fields = [
        "transaction_id", "sender_number", "booking__reference",
        "booking__customer__email", "booking__customer__full_name", "booking__customer__phone",
    ]
    ordering_fields = ["created_at", "amount", "status", "submitted_at"]
    pagination_class = StandardPagination

    def create(self, request, *args, **kwargs):
        serializer = AdminPaymentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payment = services.admin_create_payment(admin=request.user, **serializer.validated_data)
        return self.output(payment, status.HTTP_201_CREATED)


class AdminPaymentDetailView(AdminPaymentMixin, RetrieveAPIView):
    pass


class AdminPaymentVerifyView(AdminPaymentMixin, GenericAPIView):
    def post(self, request, pk):
        payment = self.get_object()
        serializer = VerifyPaymentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.verify_payment(
            payment_id=payment.pk, admin=request.user,
            note=serializer.validated_data["note"], amount=serializer.validated_data.get("amount"),
        )
        return self.output(payment)


class AdminPaymentRejectView(AdminPaymentMixin, GenericAPIView):
    def post(self, request, pk):
        payment = self.get_object()
        serializer = ReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.reject_payment(payment_id=payment.pk, admin=request.user, reason=serializer.validated_data["reason"].strip())
        return self.output(payment)


class AdminPaymentRefundView(AdminPaymentMixin, GenericAPIView):
    def post(self, request, pk):
        payment = self.get_object()
        serializer = ReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.refund_payment(payment_id=payment.pk, admin=request.user, note=serializer.validated_data["reason"].strip())
        return self.output(payment)
