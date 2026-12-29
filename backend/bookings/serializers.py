from django.conf import settings
from datetime import datetime, timedelta
from django.utils import timezone
from rest_framework import serializers

from accounts.models import User
from payments.models import Payment
from vehicles.models import Vehicle

from . import services
from .models import Booking

BOOKING_FIELDS = [
    "reference",
    "status",
    "vehicle",
    "booking_type",
    "start_date",
    "end_date",
    "rental_days",
    "daily_rate",
    "monthly_rate",
    "full_months",
    "extra_days",
    "total_amount",
    "pickup_location",
    "dropoff_location",
    "pickup_time",
    "dropoff_time",
    "notes",
    "payment_status",
    "can_cancel",
    "cancellation_deadline",
    "cancelled_at",
    "cancellation_reason",
    "created_at",
]


class BookingVehicleSerializer(serializers.ModelSerializer):
    primary_image = serializers.SerializerMethodField()

    class Meta:
        model = Vehicle
        fields = ["id", "slug", "name", "category", "primary_image"]
        read_only_fields = fields

    def get_primary_image(self, vehicle):
        images = list(vehicle.images.all())  # prefetched primary-first by the views
        if not images:
            return None
        url = images[0].image.url
        request = self.context.get("request")
        return request.build_absolute_uri(url) if request else url


class AdminBookingVehicleSerializer(BookingVehicleSerializer):
    class Meta(BookingVehicleSerializer.Meta):
        fields = BookingVehicleSerializer.Meta.fields + ["registration_number"]
        read_only_fields = fields


class BookingSerializer(serializers.ModelSerializer):
    """What a customer sees of their own booking."""

    vehicle = BookingVehicleSerializer(read_only=True)
    daily_rate = serializers.DecimalField(max_digits=10, decimal_places=2, coerce_to_string=False, allow_null=True, read_only=True)
    monthly_rate = serializers.DecimalField(
    max_digits=10,
    decimal_places=2,
    coerce_to_string=False,
    allow_null=True,
    read_only=True,
)
    total_amount = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False, allow_null=True, read_only=True)
    payment_status = serializers.SerializerMethodField()
    can_cancel = serializers.SerializerMethodField()
    cancellation_deadline = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = BOOKING_FIELDS
        read_only_fields = BOOKING_FIELDS

    def get_payment_status(self, booking):
        return services.payment_status(booking)

    def get_can_cancel(self, booking):
        return services.can_customer_cancel(booking)

    def get_cancellation_deadline(self, booking):
        if booking.status not in services.ACTIVE:
            return None
        return timezone.localtime(services.cancellation_deadline(booking))


class BookingCreateSerializer(serializers.Serializer):
    vehicle = serializers.SlugRelatedField(
        slug_field="slug", queryset=Vehicle.objects.filter(is_archived=False),
        error_messages={"does_not_exist": "Vehicle not found."},
    )
    booking_type = serializers.ChoiceField(
        choices=Booking.BookingType.choices,
        default=Booking.BookingType.DAILY,
    )
    start_date = serializers.DateField()
    end_date = serializers.DateField()
    pickup_location = serializers.CharField(max_length=255)
    dropoff_location = serializers.CharField(max_length=255, required=False, allow_blank=True)
    pickup_time = serializers.TimeField(required=False, allow_null=True)
    dropoff_time = serializers.TimeField(required=False, allow_null=True)
    notes = serializers.CharField(max_length=1000, required=False, allow_blank=True)
    client_token = serializers.UUIDField(required=False, allow_null=True)

    def validate(self, attrs):
        start, end = attrs["start_date"], attrs["end_date"]
        errors = {}
        pickup_time = attrs.get("pickup_time")
        dropoff_time = attrs.get("dropoff_time")

        # Enforce a minimum 2-hour rental duration when both times are provided.
        if end >= start and pickup_time and dropoff_time:
            pickup_datetime = datetime.combine(start, pickup_time)
            dropoff_datetime = datetime.combine(end, dropoff_time)

            if dropoff_datetime - pickup_datetime < timedelta(hours=2):
                errors["dropoff_time"] = [
                    "Drop-off must be at least 2 hours after pick-up."
                ]
        if start < timezone.localdate():
            errors["start_date"] = ["Start date cannot be in the past."]
        if end < start:
            errors["end_date"] = ["End date cannot be before start date."]
        elif services.rental_days(start, end) > settings.BOOKING_MAX_RENTAL_DAYS:
            errors["end_date"] = [
                f"Bookings are limited to {settings.BOOKING_MAX_RENTAL_DAYS} days. Contact us for longer rentals."
            ]
        if not attrs["vehicle"].is_bookable:
            errors["vehicle"] = ["This vehicle is not available for booking."]
        if errors:
            raise serializers.ValidationError(errors)
        return attrs


class CancelBookingSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


# --- administrator ---------------------------------------------------------------------
class AdminBookingCustomerSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "full_name", "email", "phone"]
        read_only_fields = fields


class PaymentSummarySerializer(serializers.ModelSerializer):
    method = serializers.CharField(source="method.display_name", read_only=True)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, coerce_to_string=False, read_only=True)

    class Meta:
        model = Payment
        fields = ["id", "method", "amount", "status", "transaction_id", "created_at"]
        read_only_fields = fields


class AdminBookingSerializer(BookingSerializer):
    customer = AdminBookingCustomerSerializer(read_only=True)
    vehicle = AdminBookingVehicleSerializer(read_only=True)
    payments = PaymentSummarySerializer(many=True, read_only=True)
    reviewed_by = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = BOOKING_FIELDS + ["customer", "payments", "admin_note", "reviewed_by", "updated_at"]
        read_only_fields = [f for f in fields if f != "admin_note"]

    def get_reviewed_by(self, booking):
        user = booking.reviewed_by
        return {"id": user.id, "full_name": user.full_name} if user else None



class AdminBookingStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=[
        Booking.Status.CONFIRMED,
        Booking.Status.REJECTED,
        Booking.Status.CANCELLED,
        Booking.Status.COMPLETED,
    ])
    note = serializers.CharField(
        max_length=1000,
        required=False,
        allow_blank=True,
        default="",
    )

    def validate(self, attrs):
        needs_reason = attrs["status"] in (
            Booking.Status.REJECTED,
            Booking.Status.CANCELLED,
        )

        if needs_reason and not attrs["note"].strip():
            raise serializers.ValidationError({
                "note": ["A reason is required."]
            })

        attrs["note"] = attrs["note"].strip()
        return attrs
