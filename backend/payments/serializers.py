import re
from decimal import Decimal

from django.core.validators import RegexValidator
from rest_framework import serializers

from accounts.models import User
from bookings.models import Booking
from bookings.serializers import AdminBookingCustomerSerializer

from .models import Payment, PaymentMethodConfig
from .services import CLOSED_BOOKING

MONEY = dict(max_digits=12, decimal_places=2, coerce_to_string=False)


class TransactionIdField(serializers.CharField):
    """'  8n7a6d5ee7 ' -> '8N7A6D5EE7'. Letters/digits plus - _ / (bank references)."""

    default_validators = [RegexValidator(
        r"^[A-Z0-9][A-Z0-9\-_/]{3,39}$", "Transaction ID must be 4-40 letters or digits (- _ / allowed)."
    )]

    def to_internal_value(self, data):
        return super().to_internal_value(data).upper().replace(" ", "")


class SenderNumberField(serializers.CharField):
    """Phone or account number the money was sent from: '+880 1712-345678' -> '+8801712345678'."""

    default_validators = [RegexValidator(r"^\+?[0-9]{5,30}$", "Enter the sender's phone or account number (digits only).")]

    def to_internal_value(self, data):
        return re.sub(r"[\s\-()]", "", super().to_internal_value(data))


# --- payment methods -------------------------------------------------------------------
class PaymentMethodPublicSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentMethodConfig
        fields = ["code", "display_name", "kind", "instructions", "account_name", "account_number", "sort_order"]
        read_only_fields = fields


class PaymentMethodBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentMethodConfig
        fields = ["code", "display_name", "kind"]
        read_only_fields = fields


class AdminPaymentMethodSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentMethodConfig
        fields = [
            "id", "code", "display_name", "kind", "instructions", "account_name", "account_number",
            "is_active", "sort_order", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_code(self, value):
        if self.instance is not None and value != self.instance.code:
            raise serializers.ValidationError("The code cannot be changed after creation.")
        return value

    def validate(self, attrs):
        def current(field, default=""):
            return attrs.get(field, getattr(self.instance, field, default))

        # Never show customers a manual method with nowhere to send the money.
        if current("is_active", True) and current("kind") == PaymentMethodConfig.Kind.MANUAL:
            missing = {
                field: ["Required before a manual payment method can be active."]
                for field in ("instructions", "account_number")
                if not str(current(field)).strip()
            }
            if missing:
                raise serializers.ValidationError(missing)
        return attrs


# --- customer --------------------------------------------------------------------------
class PaymentSerializer(serializers.ModelSerializer):
    """A customer's view of a payment: no internal notes, no admin identities."""

    method = PaymentMethodBriefSerializer(read_only=True)
    amount = serializers.DecimalField(read_only=True, **MONEY)

    class Meta:
        model = Payment
        fields = [
            "id", "method", "amount", "status", "transaction_id", "sender_number", "submitted_at",
            "rejection_reason", "verified_at", "refunded_at", "created_at",
        ]
        read_only_fields = fields


class SubmitPaymentSerializer(serializers.Serializer):
    method = serializers.SlugRelatedField(
        slug_field="code", queryset=PaymentMethodConfig.objects.filter(is_active=True),
        error_messages={"does_not_exist": "This payment method is not available."},
    )
    transaction_id = TransactionIdField(required=False, allow_blank=True)
    sender_number = SenderNumberField(required=False, allow_blank=True)
    amount = serializers.DecimalField(min_value=Decimal("0.01"), required=False, max_digits=12, decimal_places=2)

    def validate(self, attrs):
        if attrs["method"].kind == PaymentMethodConfig.Kind.MANUAL and not attrs.get("transaction_id"):
            raise serializers.ValidationError({"transaction_id": ["Transaction ID is required for this payment method."]})
        return attrs


# --- administrator ---------------------------------------------------------------------
class AdminPaymentBookingSerializer(serializers.ModelSerializer):
    customer = AdminBookingCustomerSerializer(read_only=True)
    vehicle_name = serializers.CharField(source="vehicle.name", read_only=True)
    total_amount = serializers.DecimalField(read_only=True, allow_null=True, **MONEY)

    class Meta:
        model = Booking
        fields = ["reference", "status", "start_date", "end_date", "total_amount", "vehicle_name", "customer"]
        read_only_fields = fields


class AdminPaymentSerializer(PaymentSerializer):
    booking = AdminPaymentBookingSerializer(read_only=True)
    verified_by = serializers.SerializerMethodField()
    refunded_by = serializers.SerializerMethodField()
    needs_refund = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = PaymentSerializer.Meta.fields + [
            "booking", "admin_note", "verified_by", "refunded_by", "needs_refund", "updated_at",
        ]
        read_only_fields = fields

    @staticmethod
    def _person(user):
        return {"id": user.id, "full_name": user.full_name} if user else None

    def get_verified_by(self, payment):
        return self._person(payment.verified_by)

    def get_refunded_by(self, payment):
        return self._person(payment.refunded_by)

    def get_needs_refund(self, payment):
        return payment.status == Payment.Status.PAID and payment.booking.status in CLOSED_BOOKING


class AdminPaymentCreateSerializer(serializers.Serializer):
    booking = serializers.SlugRelatedField(
        slug_field="reference", queryset=Booking.objects.all(), error_messages={"does_not_exist": "Booking not found."}
    )
    method = serializers.SlugRelatedField(
        slug_field="code", queryset=PaymentMethodConfig.objects.all(),
        error_messages={"does_not_exist": "Payment method not found."},
    )
    amount = serializers.DecimalField(min_value=0, max_digits=12, decimal_places=2)
    status = serializers.ChoiceField(choices=[Payment.Status.UNPAID, Payment.Status.PAID], default=Payment.Status.UNPAID)
    transaction_id = TransactionIdField(required=False, allow_blank=True, default="")
    sender_number = SenderNumberField(required=False, allow_blank=True, default="")
    note = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if attrs["status"] == Payment.Status.PAID and attrs["amount"] <= 0:
            raise serializers.ValidationError({"amount": ["Enter the amount received."]})
        return attrs


class VerifyPaymentSerializer(serializers.Serializer):
    amount = serializers.DecimalField(min_value=0, max_digits=12, decimal_places=2, required=False)
    note = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")


class ReasonSerializer(serializers.Serializer):
    """Reject and refund both need an explanation (shown to the customer on rejection)."""

    reason = serializers.CharField(max_length=1000)
