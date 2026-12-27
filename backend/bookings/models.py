import secrets
import uuid

from django.conf import settings
from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateRangeField, RangeBoundary, RangeOperators
from django.db import models
from django.db.models import F, Func, Q

from core.models import TimeStampedModel

_REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no look-alike characters


class DateRange(Func):
    """SQL daterange(start, end, bounds): used by the overlap exclusion constraint."""

    function = "DATERANGE"
    output_field = DateRangeField()


def make_reference():
    return "KE-" + "".join(secrets.choice(_REF_ALPHABET) for _ in range(8))


class Booking(TimeStampedModel):
    """A rental request.

    Dates are INCLUSIVE: a booking from the 5th to the 7th occupies the vehicle on
    the 5th, 6th and 7th (3 rental days). The overlap guard uses the same convention.
    """

    class BookingType(models.TextChoices):
        DAILY = "daily", "Daily"
        MONTHLY = "monthly", "Monthly"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        CONFIRMED = "confirmed", "Confirmed"
        CANCELLED = "cancelled", "Cancelled"
        COMPLETED = "completed", "Completed"
        REJECTED = "rejected", "Rejected"

    reference = models.CharField(max_length=16, unique=True, default=make_reference, editable=False)
    customer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="bookings")
    vehicle = models.ForeignKey("vehicles.Vehicle", on_delete=models.PROTECT, related_name="bookings")

    booking_type = models.CharField(
        max_length=10, choices=BookingType.choices, default=BookingType.DAILY
    )
    start_date = models.DateField()
    end_date = models.DateField()
    pickup_location = models.CharField(max_length=255, blank=True)
    dropoff_location = models.CharField(max_length=255, blank=True)
    pickup_time = models.TimeField(null=True, blank=True)  # informational (day-based bookings)
    dropoff_time = models.TimeField(null=True, blank=True)
    notes = models.TextField(blank=True)

    # Price snapshot taken when the booking is created; null while price is "on request".
    rental_days = models.PositiveIntegerField(default=1)
    daily_rate = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    monthly_rate = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    full_months = models.PositiveSmallIntegerField(default=0)
    extra_days = models.PositiveSmallIntegerField(default=0)
    extra_days_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    total_amount = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)

    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="reviewed_bookings"
    )
    admin_note = models.TextField(blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancellation_reason = models.TextField(blank=True)

    # Client-generated UUID so a double-clicked or retried submit creates only one booking.
    client_token = models.UUIDField(null=True, blank=True, default=None)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["vehicle", "status"]),
            models.Index(fields=["customer", "-created_at"]),
            models.Index(fields=["status"]),
            models.Index(fields=["start_date", "end_date"]),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(end_date__gte=F("start_date")), name="booking_end_not_before_start"),
            models.CheckConstraint(
                condition=Q(monthly_rate__isnull=True) | Q(monthly_rate__gte=0),
                name="booking_monthly_rate_non_negative",
            ),
            models.CheckConstraint(
                condition=Q(extra_days_amount__gte=0), name="booking_extra_amount_non_negative"
            ),
            models.UniqueConstraint(
                fields=["customer", "client_token"], condition=Q(client_token__isnull=False),
                name="booking_unique_client_token_per_customer",
            ),
            # Database-level guarantee: two CONFIRMED bookings can never overlap on a vehicle,
            # even under concurrent requests. Needs btree_gist (created in core.apps).
            ExclusionConstraint(
                name="booking_no_overlap_when_confirmed",
                expressions=[
                    (
                        DateRange("start_date", "end_date", RangeBoundary(inclusive_lower=True, inclusive_upper=True)),
                        RangeOperators.OVERLAPS,
                    ),
                    ("vehicle", RangeOperators.EQUAL),
                ],
                condition=Q(status="confirmed"),
            ),
        ]

    def __str__(self):
        return f"{self.reference} ({self.status})"
