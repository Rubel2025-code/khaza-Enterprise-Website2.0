"""Dashboard numbers. Everything is computed from the database on each request:
no cached or sample values. Revenue = payments in status 'paid' (refunded ones never count)."""
from datetime import date, datetime, time, timedelta

from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone

from accounts.models import User
from bookings.models import Booking
from inquiries.models import ContactInquiry
from payments.models import Payment
from vehicles.models import Vehicle

B = Booking.Status
P = Payment.Status
CLOSED_BOOKING = (B.CANCELLED, B.REJECTED)
SUCCESSFUL_BOOKING = (B.CONFIRMED, B.COMPLETED)


def money(value):
    return float(value or 0)  # JSON number, 2 decimal places of precision is plenty for display


def add_months(first_of_month, delta):
    year, month0 = divmod(first_of_month.year * 12 + first_of_month.month - 1 + delta, 12)
    return date(year, month0 + 1, 1)


def aware_midnight(day):
    return timezone.make_aware(datetime.combine(day, time.min))


def month_label(day):
    return f"{day.year}-{day.month:02d}"


# --- overview --------------------------------------------------------------------------
def overview():
    today = timezone.localdate()
    month_begin = aware_midnight(today.replace(day=1))

    vehicles = Vehicle.objects.aggregate(
        total=Count("id", filter=Q(is_archived=False)),
        available=Count("id", filter=Q(is_archived=False, is_available=True)),
        unavailable=Count("id", filter=Q(is_archived=False, is_available=False)),
        archived=Count("id", filter=Q(is_archived=True)),
    )
    customers = User.objects.filter(role=User.Role.CUSTOMER).aggregate(
        total=Count("id"),
        active=Count("id", filter=Q(is_active=True)),
        new_this_month=Count("id", filter=Q(created_at__gte=month_begin)),
    )
    bookings = Booking.objects.aggregate(
        total=Count("id"),
        pending=Count("id", filter=Q(status=B.PENDING)),
        confirmed=Count("id", filter=Q(status=B.CONFIRMED)),
        cancelled=Count("id", filter=Q(status=B.CANCELLED)),
        completed=Count("id", filter=Q(status=B.COMPLETED)),
        rejected=Count("id", filter=Q(status=B.REJECTED)),
        upcoming=Count("id", filter=Q(status=B.CONFIRMED, start_date__gte=today)),
        active_now=Count("id", filter=Q(status=B.CONFIRMED, start_date__lte=today, end_date__gte=today)),
    )
    payments = Payment.objects.aggregate(
        total=Count("id"),
        unpaid=Count("id", filter=Q(status=P.UNPAID)),
        pending_verification=Count("id", filter=Q(status=P.PENDING_VERIFICATION)),
        paid=Count("id", filter=Q(status=P.PAID)),
        rejected=Count("id", filter=Q(status=P.REJECTED)),
        refunded=Count("id", filter=Q(status=P.REFUNDED)),
        needs_refund=Count("id", filter=Q(status=P.PAID, booking__status__in=CLOSED_BOOKING)),
        revenue_total=Sum("amount", filter=Q(status=P.PAID)),
        revenue_this_month=Sum("amount", filter=Q(status=P.PAID, verified_at__gte=month_begin)),
        refunded_total=Sum("amount", filter=Q(status=P.REFUNDED)),
    )
    revenue = {
        "total": money(payments.pop("revenue_total")),
        "this_month": money(payments.pop("revenue_this_month")),
        "refunded_total": money(payments.pop("refunded_total")),
    }
    inquiries = ContactInquiry.objects.aggregate(total=Count("id"), new=Count("id", filter=Q(status="new")))
    return {
        "generated_at": timezone.now(),
        "vehicles": vehicles,
        "customers": customers,
        "bookings": bookings,
        "payments": payments,
        "revenue": revenue,
        "inquiries": inquiries,
    }


# --- charts ----------------------------------------------------------------------------
def charts(months=6, top=5):
    today = timezone.localdate()
    first = add_months(today.replace(day=1), -(months - 1))
    since = aware_midnight(first)
    labels = [month_label(add_months(first, i)) for i in range(months)]

    booking_rows = {
        month_label(timezone.localtime(row["m"])): row
        for row in Booking.objects.filter(created_at__gte=since)
        .annotate(m=TruncMonth("created_at"))
        .values("m")
        .annotate(
            total=Count("id"),
            confirmed=Count("id", filter=Q(status__in=SUCCESSFUL_BOOKING)),
            cancelled=Count("id", filter=Q(status__in=CLOSED_BOOKING)),
        )
        .order_by("m")
    }
    revenue_rows = {
        month_label(timezone.localtime(row["m"])): row
        for row in Payment.objects.filter(status=P.PAID, verified_at__gte=since)
        .annotate(m=TruncMonth("verified_at"))
        .values("m")
        .annotate(revenue=Sum("amount"), payments=Count("id"))
        .order_by("m")
    }

    vehicle_revenue = {
        row["booking__vehicle_id"]: row["revenue"]
        for row in Payment.objects.filter(status=P.PAID)
        .values("booking__vehicle_id").annotate(revenue=Sum("amount")).order_by()
    }
    top_vehicles = [
        {
            "vehicle_id": row["vehicle_id"], "slug": row["vehicle__slug"], "name": row["vehicle__name"],
            "bookings": row["bookings"], "rental_days": row["days"] or 0,
            "revenue": money(vehicle_revenue.get(row["vehicle_id"])),
        }
        for row in Booking.objects.filter(status__in=SUCCESSFUL_BOOKING)
        .values("vehicle_id", "vehicle__slug", "vehicle__name")
        .annotate(bookings=Count("id"), days=Sum("rental_days"))
        .order_by("-bookings", "-days", "vehicle__name")[:top]
    ]
    by_method = [
        {"code": row["method__code"], "name": row["method__display_name"],
         "revenue": money(row["revenue"]), "payments": row["payments"]}
        for row in Payment.objects.filter(status=P.PAID)
        .values("method__code", "method__display_name")
        .annotate(revenue=Sum("amount"), payments=Count("id"))
        .order_by("-revenue", "method__display_name")
    ]
    return {
        "bookings_by_month": [
            {"month": label, "total": booking_rows.get(label, {}).get("total", 0),
             "confirmed": booking_rows.get(label, {}).get("confirmed", 0),
             "cancelled": booking_rows.get(label, {}).get("cancelled", 0)}
            for label in labels
        ],
        "revenue_by_month": [
            {"month": label, "revenue": money(revenue_rows.get(label, {}).get("revenue")),
             "payments": revenue_rows.get(label, {}).get("payments", 0)}
            for label in labels
        ],
        "top_vehicles": top_vehicles,
        "revenue_by_method": by_method,
    }


# --- activity tables -------------------------------------------------------------------
def activity():
    today = timezone.localdate()

    recent = Booking.objects.select_related("customer", "vehicle").order_by("-created_at", "-id")[:5]
    pending_payments = (
        Payment.objects.filter(status=P.PENDING_VERIFICATION)
        .select_related("booking__customer", "method").order_by("submitted_at", "id")[:5]  # oldest first
    )
    pickups = (
        Booking.objects.filter(status=B.CONFIRMED, start_date__gte=today, start_date__lte=today + timedelta(days=7))
        .select_related("customer", "vehicle").order_by("start_date", "pickup_time", "id")[:10]
    )
    inquiries = ContactInquiry.objects.filter(status="new").order_by("-created_at", "-id")[:5]

    return {
        "recent_bookings": [
            {"reference": b.reference, "status": b.status, "customer": b.customer.full_name,
             "vehicle": b.vehicle.name, "start_date": b.start_date, "end_date": b.end_date,
             "total_amount": None if b.total_amount is None else money(b.total_amount), "created_at": b.created_at}
            for b in recent
        ],
        "pending_payments": [
            {"id": p.id, "booking_reference": p.booking.reference, "customer": p.booking.customer.full_name,
             "method": p.method.display_name, "amount": money(p.amount), "transaction_id": p.transaction_id,
             "submitted_at": p.submitted_at}
            for p in pending_payments
        ],
        "upcoming_pickups": [
            {"reference": b.reference, "customer": b.customer.full_name, "customer_phone": b.customer.phone,
             "vehicle": b.vehicle.name, "start_date": b.start_date, "pickup_time": b.pickup_time,
             "pickup_location": b.pickup_location}
            for b in pickups
        ],
        "new_inquiries": [
            {"id": i.id, "name": i.name, "phone": i.phone,
             "preview": i.message[:100], "created_at": i.created_at}
            for i in inquiries
        ],
    }
