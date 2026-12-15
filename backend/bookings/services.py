"""Booking business rules. Views stay thin; every rule that matters lives (and is locked) here."""
from datetime import datetime, time, timedelta
from decimal import Decimal

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import APIException

from vehicles.availability import confirmed_bookings_overlapping
from vehicles.models import Vehicle

from .models import Booking

ACTIVE = (Booking.Status.PENDING, Booking.Status.CONFIRMED)

# status -> statuses an administrator may move it to. Anything not listed is final.
TRANSITIONS = {
    Booking.Status.PENDING: {Booking.Status.CONFIRMED, Booking.Status.REJECTED, Booking.Status.CANCELLED},
    Booking.Status.CONFIRMED: {Booking.Status.COMPLETED, Booking.Status.CANCELLED},
}


class BookingRuleError(APIException):
    status_code = 400
    default_detail = "This action is not allowed."
    default_code = "booking_rule"


class BookingConflict(APIException):
    status_code = 409
    default_detail = "These dates are no longer available."
    default_code = "booking_conflict"


# --- pricing ---------------------------------------------------------------------------
def rental_days(start, end):
    """Inclusive: the 5th to the 7th is 3 rental days."""
    return (end - start).days + 1


def calculate_pricing(vehicle, start, end):
    days = rental_days(start, end)
    rate = vehicle.daily_price
    total = (rate * days).quantize(Decimal("0.01")) if rate is not None else None  # None = price on request
    return days, rate, total


# --- cancellation policy ---------------------------------------------------------------
def cancellation_deadline(booking):
    """Pick-up moment (start date + pick-up time, midnight if none) minus the configured notice."""
    pickup = datetime.combine(booking.start_date, booking.pickup_time or time.min)
    return timezone.make_aware(pickup) - timedelta(hours=settings.BOOKING_CANCELLATION_HOURS)


def can_customer_cancel(booking, now=None):
    now = now or timezone.now()
    return booking.status in ACTIVE and now <= cancellation_deadline(booking)


def payment_status(booking):
    """Status of the newest payment record, or 'unpaid' when none exists yet."""
    payments = sorted(booking.payments.all(), key=lambda p: p.id)
    return payments[-1].status if payments else "unpaid"


# --- creating --------------------------------------------------------------------------
def create_booking(*, customer, vehicle, data):
    """Returns (booking, created). `created` is False when a retried submit matched an existing one."""
    token = data.get("client_token")
    try:
        with transaction.atomic():
            # Serialise bookings per vehicle so the overlap checks below cannot race each other.
            locked = Vehicle.objects.select_for_update().get(pk=vehicle.pk)
            if token:
                existing = Booking.objects.filter(customer=customer, client_token=token).first()
                if existing:
                    return existing, False
            if not locked.is_bookable:
                raise BookingRuleError("This vehicle is not available for booking.")
            start, end = data["start_date"], data["end_date"]
            if confirmed_bookings_overlapping(start, end).filter(vehicle=locked).exists():
                raise BookingConflict("This vehicle is already booked for some of the selected dates.")
            own_overlap = Booking.objects.filter(
                customer=customer, vehicle=locked, status__in=ACTIVE, start_date__lte=end, end_date__gte=start
            )
            if own_overlap.exists():
                raise BookingConflict("You already have a booking request for this vehicle on overlapping dates.")
            days, rate, total = calculate_pricing(locked, start, end)
            pickup = data["pickup_location"]
            booking = Booking.objects.create(
                customer=customer, vehicle=locked, start_date=start, end_date=end,
                pickup_location=pickup, dropoff_location=data.get("dropoff_location") or pickup,
                pickup_time=data.get("pickup_time"), dropoff_time=data.get("dropoff_time"),
                notes=data.get("notes", ""), client_token=token,
                rental_days=days, daily_rate=rate, total_amount=total,
            )
            return booking, True
    except IntegrityError:
        # Two identical submissions raced on client_token: hand back the winner.
        existing = token and Booking.objects.filter(customer=customer, client_token=token).first()
        if existing:
            return existing, False
        raise BookingConflict()


# --- customer cancellation -------------------------------------------------------------
def cancel_by_customer(*, booking_id, customer, reason=""):
    with transaction.atomic():
        booking = Booking.objects.select_for_update().get(pk=booking_id, customer=customer)
        if booking.status not in ACTIVE:
            raise BookingRuleError("Only pending or confirmed bookings can be cancelled.")
        if not can_customer_cancel(booking):
            raise BookingRuleError(
                f"Bookings can only be cancelled up to {settings.BOOKING_CANCELLATION_HOURS} hours before "
                "pick-up. Please contact us."
            )
        booking.status = Booking.Status.CANCELLED
        booking.cancelled_at = timezone.now()
        booking.cancellation_reason = reason
        booking.save(update_fields=["status", "cancelled_at", "cancellation_reason", "updated_at"])
        return booking


# --- administrator status changes ------------------------------------------------------
def change_status(*, booking_id, new_status, admin, note=""):
    with transaction.atomic():
        booking = Booking.objects.select_for_update().get(pk=booking_id)
        if new_status not in TRANSITIONS.get(booking.status, set()):
            raise BookingRuleError(f"A {booking.status} booking cannot be changed to {new_status}.")
        today = timezone.localdate()

        if new_status == Booking.Status.CONFIRMED:
            vehicle = Vehicle.objects.select_for_update().get(pk=booking.vehicle_id)
            if booking.start_date < today:
                raise BookingRuleError("The start date has already passed. Reject or cancel this booking.")
            if not vehicle.is_bookable:
                raise BookingRuleError("This vehicle is marked unavailable. Make it available first.")
            clash = (
                confirmed_bookings_overlapping(booking.start_date, booking.end_date)
                .filter(vehicle=vehicle).exclude(pk=booking.pk).first()
            )
            if clash:
                raise BookingConflict(
                    f"Conflicts with confirmed booking {clash.reference} ({clash.start_date} to {clash.end_date})."
                )
        elif new_status == Booking.Status.COMPLETED and booking.start_date > today:
            raise BookingRuleError("A booking cannot be completed before its start date.")

        booking.status = new_status
        booking.reviewed_by = admin
        if note:
            booking.admin_note = note
        if new_status == Booking.Status.CANCELLED:
            booking.cancelled_at = timezone.now()
            booking.cancellation_reason = note
        try:
            with transaction.atomic():
                booking.save()
        except IntegrityError:  # the database overlap constraint is the last line of defence
            raise BookingConflict("Another confirmed booking overlaps these dates.")
        return booking
