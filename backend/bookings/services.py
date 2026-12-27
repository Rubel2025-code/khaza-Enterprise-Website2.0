"""Booking business rules. Views stay thin; every rule that matters lives (and is locked) here."""
import calendar
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import APIException

from vehicles.availability import confirmed_bookings_overlapping
from vehicles.models import Vehicle

from .models import Booking

ACTIVE = (Booking.Status.PENDING, Booking.Status.CONFIRMED)
CENT = Decimal("0.01")
ZERO = Decimal("0.00")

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


# --- date and pricing rules -------------------------------------------------------------
def rental_days(start, end):
    """Inclusive: the 5th to the 7th is 3 rental days."""
    return (end - start).days + 1


def add_calendar_months(start: date, months: int) -> date:
    """Add calendar months, clamping month-end dates (Jan 31 + 1 month = Feb 28/29).

    The original day number is retained for later anniversaries. When a target
    month is shorter (for example February), the anniversary is clamped to its last day.
    """
    month_index = (start.month - 1) + months
    year = start.year + month_index // 12
    month = month_index % 12 + 1
    last_day = calendar.monthrange(year, month)[1]
    day = min(start.day, last_day)
    return date(year, month, day)


def rental_duration_error(start, end, pickup_time=None, dropoff_time=None):
    """Return an error message when supplied times are less than two hours apart.

    Time fields remain optional. The rule is applied only when both are supplied.
    """
    if not start or not end or not pickup_time or not dropoff_time or end < start:
        return None
    pickup = datetime.combine(start, pickup_time)
    dropoff = datetime.combine(end, dropoff_time)
    if dropoff - pickup < timedelta(hours=2):
        return "Drop-off must be at least 2 hours after pick-up."
    return None


def calculate_pricing(vehicle, start, end):
    """Daily pricing, retained unchanged for existing daily-booking behavior."""
    days = rental_days(start, end)
    rate = vehicle.daily_price
    total = (rate * days).quantize(CENT) if rate is not None else None
    return days, rate, total


def calculate_monthly_pricing(vehicle, start, end):
    """Calculate monthly price with calendar-month anniversaries and calendar-day pro-rata.

    Complete months are charged at the fixed monthly rate. Remaining days are split
    by calendar month and charged as monthly_rate * days_in_segment / days_in_month.
    The rental date range is inclusive, matching the existing booking convention.
    """
    days = rental_days(start, end)
    rate = vehicle.monthly_price

    full_months = 0
    while full_months < settings.BOOKING_MAX_RENTAL_MONTHS:
        next_anniversary = add_calendar_months(start, full_months + 1)
        if next_anniversary <= end:
            full_months += 1
        else:
            break

    if rate is None:
        return {
            "rental_days": days,
            "monthly_rate": None,
            "full_months": full_months,
            "extra_days": max(0, (end - add_calendar_months(start, full_months)).days) if full_months else days,
            "extra_days_amount": ZERO,
            "total_amount": None,
        }

    extra_start = add_calendar_months(start, full_months) + timedelta(days=1) if full_months else start
    extra_days = max(0, (end - extra_start).days + 1)
    extra_amount = ZERO
    cursor = extra_start

    while cursor <= end:
        days_in_month = calendar.monthrange(cursor.year, cursor.month)[1]
        last_of_month = date(cursor.year, cursor.month, days_in_month)
        segment_end = min(end, last_of_month)
        segment_days = (segment_end - cursor).days + 1
        extra_amount += rate * Decimal(segment_days) / Decimal(days_in_month)
        cursor = segment_end + timedelta(days=1)

    extra_amount = extra_amount.quantize(CENT)
    total = (rate * full_months + extra_amount).quantize(CENT)
    return {
        "rental_days": days,
        "monthly_rate": rate,
        "full_months": full_months,
        "extra_days": extra_days,
        "extra_days_amount": extra_amount,
        "total_amount": total,
    }


def validate_booking_rules(*, booking_type, start, end, pickup_time=None, dropoff_time=None):
    """Shared server-side rules, called by both serializer and booking service."""
    if end < start:
        raise BookingRuleError("End date cannot be before start date.")

    duration_error = rental_duration_error(start, end, pickup_time, dropoff_time)
    if duration_error:
        raise BookingRuleError(duration_error)

    if booking_type == Booking.BookingType.DAILY:
        if rental_days(start, end) > settings.BOOKING_MAX_RENTAL_DAYS:
            raise BookingRuleError(
                f"Daily bookings are limited to {settings.BOOKING_MAX_RENTAL_DAYS} days."
            )
    elif booking_type == Booking.BookingType.MONTHLY:
        maximum_end = add_calendar_months(start, settings.BOOKING_MAX_RENTAL_MONTHS)
        if end > maximum_end:
            raise BookingRuleError(
                f"Monthly bookings are limited to {settings.BOOKING_MAX_RENTAL_MONTHS} months."
            )
    else:
        raise BookingRuleError("Choose either daily or monthly booking.")


# --- cancellation policy ---------------------------------------------------------------
def cancellation_deadline(booking):
    """Pick-up moment (start date + pick-up time, midnight if none) minus configured notice."""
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
    """Returns (booking, created). Retries with the same token remain idempotent."""
    token = data.get("client_token")
    booking_type = data.get("booking_type", Booking.BookingType.DAILY)
    try:
        with transaction.atomic():
            # Serialize bookings per vehicle so overlap checks cannot race each other.
            locked = Vehicle.objects.select_for_update().get(pk=vehicle.pk)
            if token:
                existing = Booking.objects.filter(customer=customer, client_token=token).first()
                if existing:
                    return existing, False
            if not locked.is_bookable:
                raise BookingRuleError("This vehicle is not available for booking.")

            start, end = data["start_date"], data["end_date"]
            validate_booking_rules(
                booking_type=booking_type,
                start=start,
                end=end,
                pickup_time=data.get("pickup_time"),
                dropoff_time=data.get("dropoff_time"),
            )

            if confirmed_bookings_overlapping(start, end).filter(vehicle=locked).exists():
                raise BookingConflict("This vehicle is already booked for some of the selected dates.")
            own_overlap = Booking.objects.filter(
                customer=customer, vehicle=locked, status__in=ACTIVE, start_date__lte=end, end_date__gte=start
            )
            if own_overlap.exists():
                raise BookingConflict("You already have a booking request for this vehicle on overlapping dates.")

            days = rental_days(start, end)
            daily_rate = None
            monthly_rate = None
            full_months = 0
            extra_days = 0
            extra_days_amount = ZERO

            if booking_type == Booking.BookingType.DAILY:
                days, daily_rate, total = calculate_pricing(locked, start, end)
            else:
                monthly = calculate_monthly_pricing(locked, start, end)
                monthly_rate = monthly["monthly_rate"]
                full_months = monthly["full_months"]
                extra_days = monthly["extra_days"]
                extra_days_amount = monthly["extra_days_amount"]
                total = monthly["total_amount"]

            pickup = data["pickup_location"]
            booking = Booking.objects.create(
                customer=customer,
                vehicle=locked,
                booking_type=booking_type,
                start_date=start,
                end_date=end,
                pickup_location=pickup,
                dropoff_location=data.get("dropoff_location") or pickup,
                pickup_time=data.get("pickup_time"),
                dropoff_time=data.get("dropoff_time"),
                notes=data.get("notes", ""),
                client_token=token,
                rental_days=days,
                daily_rate=daily_rate,
                monthly_rate=monthly_rate,
                full_months=full_months,
                extra_days=extra_days,
                extra_days_amount=extra_days_amount,
                total_amount=total,
            )
            return booking, True
    except IntegrityError:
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
        except IntegrityError:
            raise BookingConflict("Another confirmed booking overlaps these dates.")
        return booking
