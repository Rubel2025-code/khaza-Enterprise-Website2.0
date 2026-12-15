"""Payment business rules. Nothing here ever verifies a payment automatically:
only an administrator action can move a payment to Paid."""
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, ValidationError

from bookings.models import Booking

from .models import Payment, PaymentMethodConfig

S = Payment.Status
ACTIVE = (S.UNPAID, S.PENDING_VERIFICATION, S.PAID)
PAYABLE_BOOKING = (Booking.Status.PENDING, Booking.Status.CONFIRMED)
CLOSED_BOOKING = (Booking.Status.CANCELLED, Booking.Status.REJECTED)
DUPLICATE_TX = "This transaction ID has already been submitted for this payment method."


class PaymentRuleError(APIException):
    status_code = 400
    default_detail = "This action is not allowed."
    default_code = "payment_rule"


class PaymentConflict(APIException):
    status_code = 409
    default_detail = "This payment conflicts with an existing one."
    default_code = "payment_conflict"


def _log(payment, admin, action, note=""):
    stamp = timezone.localtime().strftime("%Y-%m-%d %H:%M")
    line = f"[{stamp}] {admin.email}: {action}" + (f" - {note}" if note else "")
    payment.admin_note = f"{payment.admin_note}\n{line}".strip()


def _transaction_in_use(method, transaction_id, exclude_pk=None):
    clash = Payment.objects.filter(method=method, transaction_id=transaction_id).exclude(status=S.REJECTED)
    if exclude_pk:
        clash = clash.exclude(pk=exclude_pk)
    return clash.exists()


# --- customer --------------------------------------------------------------------------
def submit_payment(*, customer, booking_id, method, data):
    """Customer picks a method. Returns (payment, created).

    Cash -> an Unpaid payment, until an administrator confirms receipt.
    Manual (bKash/Nagad/bank) -> Pending Verification with the submitted transaction ID.
    """
    try:
        with transaction.atomic():
            booking = Booking.objects.select_for_update().get(pk=booking_id, customer=customer)
            if booking.status not in PAYABLE_BOOKING:
                raise PaymentRuleError("Payments can only be made for pending or confirmed bookings.")
            history = list(booking.payments.select_for_update().order_by("-id"))
            active = next((p for p in history if p.status in ACTIVE), None)
            if active and active.status == S.PAID:
                raise PaymentRuleError("This booking is already paid.")
            if active and active.status == S.PENDING_VERIFICATION:
                raise PaymentRuleError("A payment is already awaiting verification.")

            total = booking.total_amount
            if method.kind == PaymentMethodConfig.Kind.CASH:
                if active and active.method_id == method.id:
                    return active, False  # same choice again: nothing to change
                amount = total if total is not None else Decimal("0")
                payment = active or Payment(booking=booking)
                payment.method, payment.amount, payment.status = method, amount, S.UNPAID
                payment.transaction_id = payment.sender_number = ""
                payment.submitted_at = None
            else:
                tx = data["transaction_id"]
                if _transaction_in_use(method, tx, exclude_pk=active.pk if active else None):
                    raise PaymentConflict(DUPLICATE_TX)
                if total is not None:
                    amount = total  # the booking total is authoritative; a client-sent amount is ignored
                elif data.get("amount"):
                    amount = data["amount"]
                else:
                    raise ValidationError({"amount": ["Enter the amount you paid."]})
                payment = active or Payment(booking=booking)
                payment.method, payment.amount, payment.status = method, amount, S.PENDING_VERIFICATION
                payment.transaction_id, payment.sender_number = tx, data.get("sender_number", "")
                payment.submitted_at = timezone.now()
            created = payment.pk is None
            payment.save()
            return payment, created
    except IntegrityError:
        raise PaymentConflict(DUPLICATE_TX)


# --- administrator ---------------------------------------------------------------------
def _locked(payment_id):
    return Payment.objects.select_for_update(of=("self",)).select_related("booking").get(pk=payment_id)


def verify_payment(*, payment_id, admin, note="", amount=None):
    """Mark a payment Paid after the administrator checked the money really arrived."""
    with transaction.atomic():
        payment = _locked(payment_id)
        if payment.status not in (S.UNPAID, S.PENDING_VERIFICATION):
            raise PaymentRuleError(f"A {payment.status} payment cannot be verified.")
        if payment.booking.status in CLOSED_BOOKING:
            raise PaymentRuleError("This booking is cancelled or rejected. Reject this payment instead.")
        if amount is not None:
            payment.amount = amount
        if payment.amount <= 0:
            raise PaymentRuleError("Enter the amount received before verifying.")
        payment.status = S.PAID
        payment.verified_by, payment.verified_at = admin, timezone.now()
        _log(payment, admin, f"Verified as paid ({payment.amount})", note)
        payment.save()
        return payment


def reject_payment(*, payment_id, admin, reason):
    with transaction.atomic():
        payment = _locked(payment_id)
        if payment.status != S.PENDING_VERIFICATION:
            raise PaymentRuleError(f"Only payments awaiting verification can be rejected (this one is {payment.status}).")
        payment.status = S.REJECTED
        payment.rejection_reason = reason
        payment.verified_by, payment.verified_at = admin, timezone.now()
        _log(payment, admin, "Rejected", reason)
        payment.save()
        return payment


def refund_payment(*, payment_id, admin, note):
    """Record that money was handed back. The refund itself happens outside the system."""
    with transaction.atomic():
        payment = _locked(payment_id)
        if payment.status != S.PAID:
            raise PaymentRuleError(f"Only paid payments can be refunded (this one is {payment.status}).")
        payment.status = S.REFUNDED
        payment.refunded_by, payment.refunded_at = admin, timezone.now()
        _log(payment, admin, "Refunded", note)
        payment.save()
        return payment


def admin_create_payment(*, admin, booking, method, amount, status, transaction_id="", sender_number="", note=""):
    """Record a payment taken outside the website (office cash, phone booking...)."""
    try:
        with transaction.atomic():
            booking = Booking.objects.select_for_update().get(pk=booking.pk)
            if booking.status in CLOSED_BOOKING:
                raise PaymentRuleError("This booking is cancelled or rejected.")
            if Payment.objects.filter(booking=booking, status__in=ACTIVE).exists():
                raise PaymentConflict("This booking already has an active payment. Update that one instead.")
            if transaction_id and _transaction_in_use(method, transaction_id):
                raise PaymentConflict(DUPLICATE_TX)
            payment = Payment(
                booking=booking, method=method, amount=amount, status=status,
                transaction_id=transaction_id, sender_number=sender_number,
            )
            if status == S.PAID:
                payment.verified_by, payment.verified_at = admin, timezone.now()
            _log(payment, admin, f"Recorded as {status} ({amount})", note)
            payment.save()
            return payment
    except IntegrityError:
        raise PaymentConflict(DUPLICATE_TX)
