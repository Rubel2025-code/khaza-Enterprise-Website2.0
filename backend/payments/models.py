from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q

from core.models import TimeStampedModel


class PaymentMethodConfig(TimeStampedModel):
    """Administrator-configured payment option shown to customers.

    Holds PUBLIC receiving details only (e.g. the business bKash number). Never store
    passwords, PINs, API secrets or customers' banking credentials here.
    """

    class Kind(models.TextChoices):
        CASH = "cash", "Cash"
        MANUAL = "manual", "Manual (mobile banking / bank transfer)"

    code = models.SlugField(max_length=30, unique=True, help_text="e.g. cash, bkash, nagad, bank-transfer")
    display_name = models.CharField(max_length=80)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    instructions = models.TextField(blank=True, help_text="Shown to the customer before they pay.")
    account_name = models.CharField(max_length=120, blank=True)
    account_number = models.CharField(max_length=60, blank=True, help_text="Public receiving number/account.")
    is_active = models.BooleanField(default=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "display_name"]

    def __str__(self):
        return self.display_name


class Payment(TimeStampedModel):
    class Status(models.TextChoices):
        UNPAID = "unpaid", "Unpaid"
        PENDING_VERIFICATION = "pending_verification", "Pending verification"
        PAID = "paid", "Paid"
        REJECTED = "rejected", "Rejected"
        REFUNDED = "refunded", "Refunded"

    booking = models.ForeignKey("bookings.Booking", on_delete=models.PROTECT, related_name="payments")
    method = models.ForeignKey(PaymentMethodConfig, on_delete=models.PROTECT, related_name="payments")
    amount = models.DecimalField(max_digits=12, decimal_places=2, default=0, validators=[MinValueValidator(0)])
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.UNPAID)

    # Customer-submitted details (manual methods). Nothing here is verified automatically.
    transaction_id = models.CharField(max_length=100, blank=True)
    sender_number = models.CharField(max_length=30, blank=True)
    submitted_at = models.DateTimeField(null=True, blank=True)

    # Administrator verification record.
    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="verified_payments"
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    # Internal audit trail: one timestamped line per administrator action. Never shown to customers.
    admin_note = models.TextField(blank=True)
    # Shown to the customer when a submitted payment is rejected, so they can correct and resubmit.
    rejection_reason = models.TextField(blank=True, default="")

    refunded_at = models.DateTimeField(null=True, blank=True)
    refunded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="refunded_payments"
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status"]), models.Index(fields=["booking", "status"])]
        constraints = [
            # A booking has at most one live payment; a rejected/refunded one can be retried.
            models.UniqueConstraint(
                fields=["booking"],
                condition=Q(status__in=["unpaid", "pending_verification", "paid"]),
                name="payment_one_active_per_booking",
            ),
            # The same transaction ID cannot be claimed twice for a method (unless rejected).
            models.UniqueConstraint(
                fields=["method", "transaction_id"],
                condition=~Q(transaction_id="") & ~Q(status="rejected"),
                name="payment_unique_transaction_per_method",
            ),
            # "Paid" always carries a verification timestamp (cash receipt or manual verification).
            models.CheckConstraint(
                condition=~Q(status="paid") | Q(verified_at__isnull=False),
                name="payment_paid_requires_verified_at",
            ),
            models.CheckConstraint(
                condition=~Q(status="refunded") | Q(refunded_at__isnull=False),
                name="payment_refunded_requires_refunded_at",
            ),
        ]

    def __str__(self):
        return f"Payment {self.pk} for booking {self.booking_id} ({self.status})"
