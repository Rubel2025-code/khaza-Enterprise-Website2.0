import uuid
from datetime import date

from django.db import IntegrityError, transaction
from django.test import TestCase

from accounts.models import User
from vehicles.models import Vehicle

from .models import Booking


class BookingConstraintTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.customer = User.objects.create_user("c@example.com", "S3cure-pass!", full_name="Customer")
        cls.other_customer = User.objects.create_user("o@example.com", "S3cure-pass!", full_name="Other")
        kwargs = dict(
            category=Vehicle.Category.SEDAN, transmission=Vehicle.Transmission.AUTOMATIC,
            fuel_type=Vehicle.FuelType.PETROL, seating_capacity=5,
        )
        cls.car = Vehicle.objects.create(name="Car A", brand="A", model="A", **kwargs)
        cls.car2 = Vehicle.objects.create(name="Car B", brand="B", model="B", **kwargs)

    def book(self, start, end, status=Booking.Status.CONFIRMED, vehicle=None, **extra):
        return Booking.objects.create(
            customer=self.customer, vehicle=vehicle or self.car,
            start_date=start, end_date=end, status=status, **extra,
        )

    def assertRejected(self, func):
        with self.assertRaises(IntegrityError), transaction.atomic():
            func()

    def test_reference_generated_and_unique(self):
        a = self.book(date(2027, 1, 1), date(2027, 1, 2), status=Booking.Status.PENDING)
        b = self.book(date(2027, 2, 1), date(2027, 2, 2), status=Booking.Status.PENDING)
        self.assertTrue(a.reference.startswith("KE-"))
        self.assertNotEqual(a.reference, b.reference)

    def test_end_before_start_rejected(self):
        self.assertRejected(lambda: self.book(date(2027, 1, 5), date(2027, 1, 4)))

    def test_single_day_booking_allowed(self):
        self.book(date(2027, 1, 5), date(2027, 1, 5))

    def test_overlapping_confirmed_rejected(self):
        self.book(date(2027, 3, 5), date(2027, 3, 8))
        self.assertRejected(lambda: self.book(date(2027, 3, 7), date(2027, 3, 10)))

    def test_inclusive_boundary_counts_as_overlap(self):
        self.book(date(2027, 3, 5), date(2027, 3, 8))
        self.assertRejected(lambda: self.book(date(2027, 3, 8), date(2027, 3, 9)))

    def test_back_to_back_days_allowed(self):
        self.book(date(2027, 3, 5), date(2027, 3, 8))
        self.book(date(2027, 3, 9), date(2027, 3, 10))

    def test_different_vehicle_same_dates_allowed(self):
        self.book(date(2027, 3, 5), date(2027, 3, 8))
        self.book(date(2027, 3, 5), date(2027, 3, 8), vehicle=self.car2)

    def test_pending_overlap_allowed_but_cannot_be_confirmed(self):
        self.book(date(2027, 4, 1), date(2027, 4, 5))
        pending = self.book(date(2027, 4, 3), date(2027, 4, 6), status=Booking.Status.PENDING)
        pending.status = Booking.Status.CONFIRMED
        self.assertRejected(pending.save)

    def test_cancelled_and_rejected_do_not_block(self):
        self.book(date(2027, 5, 1), date(2027, 5, 5), status=Booking.Status.CANCELLED)
        self.book(date(2027, 5, 1), date(2027, 5, 5), status=Booking.Status.REJECTED)
        self.book(date(2027, 5, 2), date(2027, 5, 4))

    def test_client_token_prevents_duplicate_submission(self):
        token = uuid.uuid4()
        self.book(date(2027, 6, 1), date(2027, 6, 2), status=Booking.Status.PENDING, client_token=token)
        self.assertRejected(
            lambda: self.book(date(2027, 6, 1), date(2027, 6, 2), status=Booking.Status.PENDING, client_token=token)
        )

    def test_same_token_allowed_for_different_customer(self):
        token = uuid.uuid4()
        self.book(date(2027, 6, 1), date(2027, 6, 2), status=Booking.Status.PENDING, client_token=token)
        Booking.objects.create(
            customer=self.other_customer, vehicle=self.car, start_date=date(2027, 7, 1),
            end_date=date(2027, 7, 2), client_token=token,
        )
