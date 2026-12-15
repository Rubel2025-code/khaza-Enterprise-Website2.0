from datetime import date

from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from accounts.models import User
from bookings.models import Booking
from vehicles.models import Vehicle

from .models import Payment, PaymentMethodConfig


class PaymentConstraintTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.customer = User.objects.create_user("c@example.com", "S3cure-pass!", full_name="Customer")
        car = Vehicle.objects.create(
            name="Car", brand="A", model="A", category=Vehicle.Category.SEDAN,
            transmission=Vehicle.Transmission.AUTOMATIC, fuel_type=Vehicle.FuelType.PETROL, seating_capacity=5,
        )
        cls.booking = Booking.objects.create(
            customer=cls.customer, vehicle=car, start_date=date(2027, 1, 1), end_date=date(2027, 1, 2)
        )
        cls.booking2 = Booking.objects.create(
            customer=cls.customer, vehicle=car, start_date=date(2027, 2, 1), end_date=date(2027, 2, 2)
        )
        cls.bkash = PaymentMethodConfig.objects.create(code="bkash", display_name="bKash", kind="manual")
        cls.cash = PaymentMethodConfig.objects.create(code="cash", display_name="Cash", kind="cash")

    def pay(self, booking=None, method=None, **extra):
        return Payment.objects.create(booking=booking or self.booking, method=method or self.bkash, **extra)

    def assertRejected(self, func):
        with self.assertRaises(IntegrityError), transaction.atomic():
            func()

    def test_default_status_unpaid(self):
        self.assertEqual(self.pay().status, Payment.Status.UNPAID)

    def test_one_active_payment_per_booking(self):
        self.pay()
        self.assertRejected(lambda: self.pay(method=self.cash))

    def test_retry_allowed_after_rejection(self):
        first = self.pay(status=Payment.Status.REJECTED)
        self.pay(method=self.cash)
        self.assertEqual(first.booking_id, self.booking.id)

    def test_transaction_id_unique_per_method(self):
        self.pay(transaction_id="TX123", status=Payment.Status.PENDING_VERIFICATION)
        self.assertRejected(
            lambda: self.pay(booking=self.booking2, transaction_id="TX123",
                             status=Payment.Status.PENDING_VERIFICATION)
        )

    def test_transaction_id_reusable_after_rejection(self):
        self.pay(transaction_id="TX123", status=Payment.Status.REJECTED)
        self.pay(booking=self.booking2, transaction_id="TX123", status=Payment.Status.PENDING_VERIFICATION)

    def test_same_transaction_id_allowed_on_different_method(self):
        self.pay(transaction_id="TX123", status=Payment.Status.PENDING_VERIFICATION)
        nagad = PaymentMethodConfig.objects.create(code="nagad", display_name="Nagad", kind="manual")
        self.pay(booking=self.booking2, method=nagad, transaction_id="TX123",
                 status=Payment.Status.PENDING_VERIFICATION)

    def test_paid_requires_verification_timestamp(self):
        self.assertRejected(lambda: self.pay(status=Payment.Status.PAID))
        self.pay(status=Payment.Status.PAID, verified_at=timezone.now())

    def test_refunded_requires_refund_timestamp(self):
        self.assertRejected(lambda: self.pay(status=Payment.Status.REFUNDED, verified_at=timezone.now()))
        self.pay(status=Payment.Status.REFUNDED, verified_at=timezone.now(), refunded_at=timezone.now())

    def test_negative_amount_rejected_by_validator(self):
        payment = Payment(booking=self.booking, method=self.bkash, amount=-5)
        from django.core.exceptions import ValidationError
        with self.assertRaises(ValidationError):
            payment.full_clean()
