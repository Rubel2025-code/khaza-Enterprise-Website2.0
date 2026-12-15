from datetime import date, datetime, time, timedelta
from decimal import Decimal

from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone

from accounts.models import User
from payments.models import Payment, PaymentMethodConfig
from vehicles.tests import make_vehicle

from . import services
from .models import Booking


class PricingTests(TestCase):
    def test_inclusive_day_count(self):
        self.assertEqual(services.rental_days(date(2027, 1, 5), date(2027, 1, 5)), 1)
        self.assertEqual(services.rental_days(date(2027, 1, 5), date(2027, 1, 7)), 3)
        self.assertEqual(services.rental_days(date(2027, 1, 30), date(2027, 2, 2)), 4)

    def test_total_is_rate_times_days(self):
        car = make_vehicle(daily_price=Decimal("3500.50"))
        days, rate, total = services.calculate_pricing(car, date(2027, 1, 5), date(2027, 1, 7))
        self.assertEqual((days, rate, total), (3, Decimal("3500.50"), Decimal("10501.50")))

    def test_price_on_request_has_no_total(self):
        days, rate, total = services.calculate_pricing(make_vehicle(), date(2027, 1, 5), date(2027, 1, 6))
        self.assertEqual((days, rate, total), (2, None, None))


class CancellationPolicyTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.customer = User.objects.create_user("c@example.com", "S3cure-pass!x9", full_name="C")
        cls.car = make_vehicle()

    def booking(self, start, pickup_time=None, status=Booking.Status.PENDING):
        return Booking(customer=self.customer, vehicle=self.car, start_date=start, end_date=start,
                       pickup_time=pickup_time, status=status)

    def at(self, day, hour, minute=0):
        return timezone.make_aware(datetime.combine(day, time(hour, minute)))

    def test_deadline_is_pickup_minus_24_hours(self):
        booking = self.booking(date(2027, 3, 10), pickup_time=time(11, 0))
        self.assertEqual(services.cancellation_deadline(booking), self.at(date(2027, 3, 9), 11))

    def test_midnight_used_when_no_pickup_time(self):
        booking = self.booking(date(2027, 3, 10))
        self.assertEqual(services.cancellation_deadline(booking), self.at(date(2027, 3, 9), 0))

    def test_allowed_before_and_at_deadline_denied_after(self):
        booking = self.booking(date(2027, 3, 10), pickup_time=time(11, 0))
        self.assertTrue(services.can_customer_cancel(booking, now=self.at(date(2027, 3, 9), 10, 59)))
        self.assertTrue(services.can_customer_cancel(booking, now=self.at(date(2027, 3, 9), 11, 0)))
        self.assertFalse(services.can_customer_cancel(booking, now=self.at(date(2027, 3, 9), 11, 1)))

    def test_only_active_statuses_can_be_cancelled(self):
        now = self.at(date(2027, 1, 1), 9)
        for status in ("cancelled", "rejected", "completed"):
            self.assertFalse(services.can_customer_cancel(self.booking(date(2027, 3, 10), status=status), now=now))
        self.assertTrue(services.can_customer_cancel(
            self.booking(date(2027, 3, 10), status=Booking.Status.CONFIRMED), now=now))

    @override_settings(BOOKING_CANCELLATION_HOURS=48)
    def test_notice_period_is_configurable(self):
        booking = self.booking(date(2027, 3, 10), pickup_time=time(11, 0))
        self.assertEqual(services.cancellation_deadline(booking), self.at(date(2027, 3, 8), 11))


class PaymentStatusTests(TestCase):
    def test_derives_from_newest_payment(self):
        customer = User.objects.create_user("c@example.com", "S3cure-pass!x9", full_name="C")
        today = timezone.localdate()
        booking = Booking.objects.create(customer=customer, vehicle=make_vehicle(), start_date=today, end_date=today)
        method = PaymentMethodConfig.objects.create(code="bkash", display_name="bKash", kind="manual")
        self.assertEqual(services.payment_status(booking), "unpaid")
        Payment.objects.create(booking=booking, method=method, status="rejected", transaction_id="T1")
        self.assertEqual(services.payment_status(Booking.objects.get(pk=booking.pk)), "rejected")
        Payment.objects.create(booking=booking, method=method, status="pending_verification", transaction_id="T2")
        self.assertEqual(services.payment_status(Booking.objects.get(pk=booking.pk)), "pending_verification")
