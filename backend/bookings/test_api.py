import uuid
from datetime import timedelta
from decimal import Decimal

from django.core.cache import cache
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from payments.models import Payment, PaymentMethodConfig
from vehicles.models import VehicleImage
from vehicles.tests import make_vehicle

from .models import Booking

PASSWORD = "S3cure-pass!x9"


class BookingTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.today = timezone.localdate()
        self.admin = User.objects.create_superuser("boss@example.com", PASSWORD, full_name="Boss")
        self.alice = User.objects.create_user("alice@example.com", PASSWORD, full_name="Alice A", phone="01711111111")
        self.bob = User.objects.create_user("bob@example.com", PASSWORD, full_name="Bob B", phone="01722222222")
        self.car = make_vehicle(name="Toyota Axio", daily_price=Decimal("3000.00"))
        self.other_car = make_vehicle(name="Honda CR-V", brand="HONDA", model="CR-V")

    def client_for(self, user):
        client = APIClient()
        if user:
            client.force_authenticate(user)
        return client

    def day(self, offset):
        return self.today + timedelta(days=offset)

    def payload(self, vehicle=None, start=10, end=12, **extra):
        data = {
            "vehicle": (vehicle or self.car).slug, "start_date": self.day(start).isoformat(),
            "end_date": self.day(end).isoformat(), "pickup_location": "Hazrat Shahjalal Airport",
        }
        data.update(extra)
        return data

    def make_booking(self, customer=None, vehicle=None, start=10, end=12, status=Booking.Status.PENDING, **extra):
        return Booking.objects.create(
            customer=customer or self.alice, vehicle=vehicle or self.car, status=status,
            start_date=self.day(start), end_date=self.day(end), pickup_location="Dhaka", **extra,
        )

    def create(self, user=None, **kwargs):
        return self.client_for(user or self.alice).post("/api/bookings/", self.payload(**kwargs), format="json")


class CreateBookingTests(BookingTestCase):

    def test_success_prices_and_defaults(self):
        res = self.create()
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertTrue(data["reference"].startswith("KE-"))
        self.assertEqual(data["status"], "pending")
        self.assertEqual((data["rental_days"], data["daily_rate"], data["total_amount"]), (3, 3000.0, 9000.0))
        self.assertEqual(data["dropoff_location"], "Hazrat Shahjalal Airport")  # defaults to pick-up
        self.assertEqual(data["vehicle"]["slug"], self.car.slug)
        self.assertEqual(data["payment_status"], "unpaid")
        self.assertTrue(data["can_cancel"])
        booking = Booking.objects.get()
        self.assertEqual(booking.customer, self.alice)
        self.assertEqual(booking.daily_rate, Decimal("3000.00"))

    def test_single_day_and_price_on_request(self):
        res = self.create(vehicle=self.other_car, start=5, end=5)
        data = res.json()
        self.assertEqual((res.status_code, data["rental_days"]), (201, 1))
        self.assertIsNone(data["daily_rate"])
        self.assertIsNone(data["total_amount"])

    def test_price_is_a_snapshot(self):
        reference = self.create().json()["reference"]
        self.car.daily_price = Decimal("9999.00")
        self.car.save()
        data = self.client_for(self.alice).get(f"/api/bookings/{reference}/").json()
        self.assertEqual(data["total_amount"], 9000.0)

    def test_optional_fields(self):
        res = self.create(dropoff_location="Chittagong", pickup_time="09:30", dropoff_time="18:00", notes="Child seat")
        data = res.json()
        self.assertEqual(res.status_code, 201)
        self.assertEqual((data["dropoff_location"], data["pickup_time"], data["notes"]), ("Chittagong", "09:30:00", "Child seat"))

    def test_client_cannot_set_server_controlled_fields(self):
        res = self.create(status="confirmed", total_amount=1, daily_rate=1, customer=self.bob.pk, reference="KE-HACKED00")
        self.assertEqual(res.status_code, 201)
        booking = Booking.objects.get()
        self.assertEqual((booking.status, booking.customer, booking.total_amount), ("pending", self.alice, Decimal("9000.00")))
        self.assertNotEqual(booking.reference, "KE-HACKED00")

    def test_requires_login_and_customer_role(self):
        self.assertEqual(self.client_for(None).post("/api/bookings/", self.payload(), format="json").status_code, 401)
        self.assertEqual(self.create(user=self.admin).status_code, 403)
        self.assertEqual(Booking.objects.count(), 0)

    def test_invalid_input_rejected(self):
        cases = {
            "past start": self.payload(start=-1, end=2),
            "end before start": self.payload(start=10, end=9),
            "too long": self.payload(start=1, end=100),
            "no pickup": {k: v for k, v in self.payload().items() if k != "pickup_location"},
            "blank pickup": self.payload(pickup_location=""),
            "unknown vehicle": self.payload(vehicle=None) | {"vehicle": "no-such-car"},
            "bad time": self.payload(pickup_time="25:99"),
            "bad token": self.payload(client_token="not-a-uuid"),
        }
        for label, body in cases.items():
            res = self.client_for(self.alice).post("/api/bookings/", body, format="json")
            self.assertEqual(res.status_code, 400, label)
        self.assertEqual(Booking.objects.count(), 0)

    def test_today_is_allowed_and_90_days_is_the_limit(self):
        self.assertEqual(self.create(start=0, end=0).status_code, 201)                      # starts today
        exactly_90 = self.create(vehicle=self.other_car, start=1, end=90)                   # 90 inclusive days
        self.assertEqual((exactly_90.status_code, exactly_90.json()["rental_days"]), (201, 90))
        self.assertEqual(self.create(start=10, end=100).status_code, 400)                   # 91 days

    def test_archived_or_unavailable_vehicle_rejected(self):
        self.other_car.is_available = False
        self.other_car.save()
        self.assertEqual(self.create(vehicle=self.other_car).status_code, 400)
        self.car.is_archived = True
        self.car.save()
        self.assertEqual(self.create().status_code, 400)

    def test_confirmed_overlap_is_a_409(self):
        self.make_booking(customer=self.bob, start=10, end=12, status=Booking.Status.CONFIRMED)
        for start, end in ((11, 13), (12, 14), (9, 10), (5, 20)):
            self.assertEqual(self.create(start=start, end=end).status_code, 409, (start, end))
        self.assertEqual(Booking.objects.filter(customer=self.alice).count(), 0)

    def test_adjacent_other_vehicle_and_non_confirmed_do_not_conflict(self):
        self.make_booking(customer=self.bob, start=10, end=12, status=Booking.Status.CONFIRMED)
        self.assertEqual(self.create(start=13, end=14).status_code, 201)          # day after
        self.assertEqual(self.create(vehicle=self.other_car, start=10, end=12).status_code, 201)
        self.make_booking(customer=self.bob, start=30, end=32, status=Booking.Status.PENDING)
        self.make_booking(customer=self.bob, start=40, end=42, status=Booking.Status.CANCELLED)
        self.assertEqual(self.create(start=30, end=32, user=self.alice).status_code, 201)  # pending doesn't block
        self.assertEqual(self.create(start=40, end=42).status_code, 201)

    def test_same_customer_cannot_double_book_same_vehicle(self):
        self.assertEqual(self.create(start=10, end=12).status_code, 201)
        self.assertEqual(self.create(start=11, end=15).status_code, 409)
        self.assertEqual(self.create(vehicle=self.other_car, start=11, end=15).status_code, 201)

    def test_can_rebook_after_cancelling(self):
        reference = self.create(start=10, end=12).json()["reference"]
        self.client_for(self.alice).post(f"/api/bookings/{reference}/cancel/", {}, format="json")
        self.assertEqual(self.create(start=10, end=12).status_code, 201)

    def test_retried_submit_is_idempotent(self):
        token = str(uuid.uuid4())
        first = self.create(client_token=token)
        second = self.create(client_token=token)
        self.assertEqual((first.status_code, second.status_code), (201, 200))
        self.assertEqual(first.json()["reference"], second.json()["reference"])
        self.assertEqual(Booking.objects.count(), 1)

    def test_same_token_from_another_customer_is_a_separate_booking(self):
        token = str(uuid.uuid4())
        self.assertEqual(self.create(client_token=token, user=self.alice).status_code, 201)
        self.assertEqual(self.create(client_token=token, user=self.bob, vehicle=self.other_car).status_code, 201)
        self.assertEqual(Booking.objects.count(), 2)

    def test_creation_is_throttled(self):
        codes = [self.client_for(self.alice).post("/api/bookings/", {}, format="json").status_code for _ in range(22)]
        self.assertIn(429, codes)


class CustomerReadAndCancelTests(BookingTestCase):

    def test_list_shows_only_own_bookings_with_filters(self):
        mine = self.make_booking(start=10, end=12)
        done = self.make_booking(start=20, end=22, status=Booking.Status.CANCELLED)
        self.make_booking(customer=self.bob, start=10, end=12)
        client = self.client_for(self.alice)
        res = client.get("/api/bookings/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual({r["reference"] for r in res.data["results"]}, {mine.reference, done.reference})
        self.assertEqual(client.get("/api/bookings/?status=cancelled").data["count"], 1)

    def test_list_requires_customer(self):
        self.assertEqual(self.client_for(None).get("/api/bookings/").status_code, 401)
        self.assertEqual(self.client_for(self.admin).get("/api/bookings/").status_code, 403)

    def test_list_query_count_does_not_grow_with_bookings(self):
        method = PaymentMethodConfig.objects.create(code="cash", display_name="Cash", kind="cash")
        VehicleImage.objects.create(vehicle=self.car, image="vehicles/1/a.jpg", is_primary=True)

        def add_bookings(start, stop):
            for i in range(start, stop):
                booking = self.make_booking(start=10 + i * 5, end=11 + i * 5)
                Payment.objects.create(booking=booking, method=method)

        def count_queries():
            with CaptureQueriesContext(connection) as ctx:
                self.assertEqual(self.client_for(self.alice).get("/api/bookings/").status_code, 200)
            return len(ctx)

        add_bookings(0, 2)
        few = count_queries()
        add_bookings(2, 8)
        many = count_queries()
        self.assertEqual(few, many)
        self.assertLessEqual(many, 7)

    def test_detail_own_only(self):
        mine = self.make_booking()
        theirs = self.make_booking(customer=self.bob, start=30, end=31)
        client = self.client_for(self.alice)
        data = client.get(f"/api/bookings/{mine.reference}/").json()
        self.assertEqual(data["reference"], mine.reference)
        self.assertTrue(data["can_cancel"])
        self.assertIsNotNone(data["cancellation_deadline"])
        self.assertEqual(client.get(f"/api/bookings/{theirs.reference}/").status_code, 404)
        self.assertEqual(client.get("/api/bookings/KE-NOSUCH00/").status_code, 404)
        self.assertEqual(self.client_for(self.admin).get(f"/api/bookings/{mine.reference}/").status_code, 403)

    def test_detail_shows_payment_status(self):
        booking = self.make_booking()
        method = PaymentMethodConfig.objects.create(code="bkash", display_name="bKash", kind="manual")
        Payment.objects.create(booking=booking, method=method, status="pending_verification", transaction_id="TX1")
        data = self.client_for(self.alice).get(f"/api/bookings/{booking.reference}/").json()
        self.assertEqual(data["payment_status"], "pending_verification")

    def test_cancel_pending_and_confirmed_before_deadline(self):
        for status in (Booking.Status.PENDING, Booking.Status.CONFIRMED):
            booking = self.make_booking(start=40, end=42, status=status)
            res = self.client_for(self.alice).post(
                f"/api/bookings/{booking.reference}/cancel/", {"reason": "Plans changed"}, format="json")
            self.assertEqual(res.status_code, 200, status)
            booking.refresh_from_db()
            self.assertEqual(booking.status, "cancelled")
            self.assertEqual(booking.cancellation_reason, "Plans changed")
            self.assertIsNotNone(booking.cancelled_at)
            self.assertFalse(res.json()["can_cancel"])
            booking.delete()

    def test_cancel_inside_notice_period_denied(self):
        booking = self.make_booking(start=1, end=2)  # pick-up tomorrow 00:00 -> deadline already passed
        res = self.client_for(self.alice).post(f"/api/bookings/{booking.reference}/cancel/", {}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("24 hours", res.json()["detail"])
        booking.refresh_from_db()
        self.assertEqual(booking.status, "pending")
        self.assertFalse(self.client_for(self.alice).get(f"/api/bookings/{booking.reference}/").json()["can_cancel"])

    def test_cannot_cancel_final_states_or_twice(self):
        client = self.client_for(self.alice)
        for status in ("rejected", "completed"):
            booking = self.make_booking(start=40, end=42, status=status)
            self.assertEqual(client.post(f"/api/bookings/{booking.reference}/cancel/", {}, format="json").status_code, 400)
            booking.delete()
        booking = self.make_booking(start=40, end=42)
        self.assertEqual(client.post(f"/api/bookings/{booking.reference}/cancel/", {}, format="json").status_code, 200)
        self.assertEqual(client.post(f"/api/bookings/{booking.reference}/cancel/", {}, format="json").status_code, 400)

    def test_cannot_cancel_someone_elses_booking(self):
        booking = self.make_booking(customer=self.bob, start=40, end=42)
        self.assertEqual(self.client_for(self.alice).post(f"/api/bookings/{booking.reference}/cancel/", {}, format="json").status_code, 404)
        self.assertEqual(self.client_for(None).post(f"/api/bookings/{booking.reference}/cancel/", {}, format="json").status_code, 401)
        booking.refresh_from_db()
        self.assertEqual(booking.status, "pending")

    def test_cancelling_frees_the_dates(self):
        booking = self.make_booking(customer=self.alice, start=40, end=42, status=Booking.Status.CONFIRMED)
        self.assertEqual(self.create(user=self.bob, start=40, end=42).status_code, 409)
        self.client_for(self.alice).post(f"/api/bookings/{booking.reference}/cancel/", {}, format="json")
        self.assertEqual(self.create(user=self.bob, start=40, end=42).status_code, 201)


class AdminBookingTests(BookingTestCase):
    def status(self, booking, new_status, note="", user=None):
        return self.client_for(user or self.admin).post(
            f"/api/admin/bookings/{booking.reference}/status/", {"status": new_status, "note": note}, format="json")

    def test_permission_matrix(self):
        booking = self.make_booking()
        urls = [("get", "/api/admin/bookings/"), ("get", f"/api/admin/bookings/{booking.reference}/"),
                ("patch", f"/api/admin/bookings/{booking.reference}/"),
                ("post", f"/api/admin/bookings/{booking.reference}/status/")]
        for method, url in urls:
            self.assertEqual(getattr(self.client_for(None), method)(url, {}, format="json").status_code, 401, url)
            self.assertEqual(getattr(self.client_for(self.alice), method)(url, {}, format="json").status_code, 403, url)

    def test_list_filters_search_and_nested_data(self):
        a = self.make_booking(customer=self.alice, vehicle=self.car, start=10, end=12)
        b = self.make_booking(customer=self.bob, vehicle=self.other_car, start=30, end=32, status=Booking.Status.CONFIRMED)
        method = PaymentMethodConfig.objects.create(code="nagad", display_name="Nagad", kind="manual")
        Payment.objects.create(booking=b, method=method, status="pending_verification", transaction_id="TX9", amount=500)
        client = self.client_for(self.admin)
        get = lambda q="": {r["reference"] for r in client.get(f"/api/admin/bookings/?{q}").data["results"]}
        self.assertEqual(get(), {a.reference, b.reference})
        self.assertEqual(get("status=confirmed"), {b.reference})
        self.assertEqual(get("status=pending&status=confirmed"), {a.reference, b.reference})
        self.assertEqual(get(f"vehicle={self.car.pk}"), {a.reference})
        self.assertEqual(get(f"customer={self.bob.pk}"), {b.reference})
        self.assertEqual(get(f"start_from={self.day(20)}"), {b.reference})
        self.assertEqual(get(f"start_to={self.day(20)}"), {a.reference})
        self.assertEqual(get("search=bob@"), {b.reference})
        self.assertEqual(get(f"search={a.reference[3:7].lower()}"), {a.reference})
        self.assertEqual(get("search=honda"), {b.reference})
        row = next(r for r in client.get("/api/admin/bookings/").data["results"] if r["reference"] == b.reference)
        self.assertEqual(row["customer"]["email"], "bob@example.com")
        self.assertEqual(row["customer"]["phone"], "01722222222")
        self.assertEqual(row["payments"][0]["method"], "Nagad")
        self.assertEqual(row["payment_status"], "pending_verification")

    def test_list_query_count_does_not_grow_with_bookings(self):
        method = PaymentMethodConfig.objects.create(code="cash", display_name="Cash", kind="cash")
        VehicleImage.objects.create(vehicle=self.car, image="vehicles/1/a.jpg", is_primary=True)

        def add_bookings(start, stop):
            for i in range(start, stop):
                booking = self.make_booking(start=10 + i * 5, end=11 + i * 5)
                Payment.objects.create(booking=booking, method=method)

        def count_queries():
            with CaptureQueriesContext(connection) as ctx:
                self.assertEqual(self.client_for(self.admin).get("/api/admin/bookings/").status_code, 200)
            return len(ctx)

        add_bookings(0, 2)
        few = count_queries()
        add_bookings(2, 8)
        many = count_queries()
        self.assertEqual(few, many)
        self.assertLessEqual(many, 7)

    def test_patch_only_changes_admin_note(self):
        booking = self.make_booking()
        res = self.client_for(self.admin).patch(
            f"/api/admin/bookings/{booking.reference}/",
            {"admin_note": "Called the customer", "status": "confirmed", "total_amount": 1}, format="json")
        self.assertEqual(res.status_code, 200)
        booking.refresh_from_db()
        self.assertEqual((booking.admin_note, booking.status), ("Called the customer", "pending"))
        self.assertIsNone(booking.total_amount)

    def test_confirm(self):
        booking = self.make_booking()
        res = self.status(booking, "confirmed", "Looks good")
        self.assertEqual(res.status_code, 200)
        booking.refresh_from_db()
        self.assertEqual((booking.status, booking.reviewed_by, booking.admin_note), ("confirmed", self.admin, "Looks good"))
        self.assertEqual(res.json()["reviewed_by"]["full_name"], "Boss")

    def test_confirmed_booking_blocks_dates_publicly(self):
        booking = self.make_booking(start=10, end=12)
        self.status(booking, "confirmed")
        public = APIClient()
        ranges = public.get(f"/api/vehicles/{self.car.slug}/availability/").json()["booked_ranges"]
        self.assertEqual(len(ranges), 1)
        listed = public.get("/api/vehicles/", {"start_date": self.day(11).isoformat(), "end_date": self.day(13).isoformat()})
        self.assertNotIn(self.car.slug, [v["slug"] for v in listed.data["results"]])

    def test_second_overlapping_confirmation_is_a_409(self):
        first = self.make_booking(customer=self.alice, start=10, end=12)
        second = self.make_booking(customer=self.bob, start=11, end=14)  # overlapping pending is allowed
        self.assertEqual(self.status(first, "confirmed").status_code, 200)
        res = self.status(second, "confirmed")
        self.assertEqual(res.status_code, 409)
        self.assertIn(first.reference, res.json()["detail"])
        second.refresh_from_db()
        self.assertEqual(second.status, "pending")

    def test_confirm_guards(self):
        past = self.make_booking(start=-3, end=-1)
        self.assertEqual(self.status(past, "confirmed").status_code, 400)
        self.other_car.is_available = False
        self.other_car.save()
        unavailable = self.make_booking(vehicle=self.other_car, start=10, end=12)
        self.assertEqual(self.status(unavailable, "confirmed").status_code, 400)
        for booking in (past, unavailable):
            booking.refresh_from_db()
            self.assertEqual(booking.status, "pending")

    def test_reject_and_cancel_need_a_reason(self):
        booking = self.make_booking()
        for status in ("rejected", "cancelled"):
            for note in ("", "   "):
                res = self.status(booking, status, note)
                self.assertEqual(res.status_code, 400)
                self.assertIn("note", res.json())
        booking.refresh_from_db()
        self.assertEqual(booking.status, "pending")

    def test_reject(self):
        booking = self.make_booking()
        self.assertEqual(self.status(booking, "rejected", "No vehicle that day").status_code, 200)
        booking.refresh_from_db()
        self.assertEqual((booking.status, booking.admin_note), ("rejected", "No vehicle that day"))

    def test_admin_can_cancel_any_time_even_inside_notice_period(self):
        for status in (Booking.Status.PENDING, Booking.Status.CONFIRMED):
            booking = self.make_booking(start=1, end=2, status=status)
            self.assertEqual(self.status(booking, "cancelled", "Vehicle broke down").status_code, 200, status)
            booking.refresh_from_db()
            self.assertEqual((booking.status, booking.cancellation_reason), ("cancelled", "Vehicle broke down"))
            self.assertIsNotNone(booking.cancelled_at)
            booking.delete()

    def test_complete(self):
        started = self.make_booking(start=-3, end=-1, status=Booking.Status.CONFIRMED)
        self.assertEqual(self.status(started, "completed").status_code, 200)
        upcoming = self.make_booking(start=10, end=12, status=Booking.Status.CONFIRMED)
        self.assertEqual(self.status(upcoming, "completed").status_code, 400)
        pending = self.make_booking(vehicle=self.other_car, start=-3, end=-1)
        self.assertEqual(self.status(pending, "completed").status_code, 400)

    def test_invalid_transitions_and_values(self):
        booking = self.make_booking()
        self.status(booking, "rejected", "no")
        for target in ("confirmed", "cancelled", "completed"):
            self.assertEqual(self.status(booking, target, "x").status_code, 400, target)
        fresh = self.make_booking(vehicle=self.other_car)
        for bad in ("pending", "bogus", ""):
            self.assertEqual(self.status(fresh, bad, "x").status_code, 400, bad)
        self.assertEqual(self.client_for(self.admin).post(
            f"/api/admin/bookings/{fresh.reference}/status/", {}, format="json").status_code, 400)

    def test_unknown_reference_is_404(self):
        self.assertEqual(self.client_for(self.admin).get("/api/admin/bookings/KE-NOSUCH00/").status_code, 404)


class DailyMonthlyBookingApiTests(BookingTestCase):
    def test_existing_payload_defaults_to_daily(self):
        response = self.create()
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["booking_type"], "daily")
        self.assertEqual(response.json()["daily_rate"], 3000.0)

    def test_monthly_booking_uses_monthly_rate_snapshot(self):
        self.car.monthly_price = Decimal("45000.00")
        self.car.save(update_fields=["monthly_price", "updated_at"])
        response = self.create(booking_type="monthly")
        self.assertEqual(response.status_code, 201, response.content)
        data = response.json()
        self.assertEqual(data["booking_type"], "monthly")
        self.assertEqual(data["monthly_rate"], 45000.0)
        self.assertIsNone(data["daily_rate"])
        self.assertEqual(data["full_months"], 0)
        self.assertEqual(data["extra_days"], 3)
        self.assertIsNotNone(data["total_amount"])

    def test_monthly_price_is_a_snapshot(self):
        self.car.monthly_price = Decimal("45000.00")
        self.car.save(update_fields=["monthly_price", "updated_at"])
        created = self.create(booking_type="monthly")
        self.assertEqual(created.status_code, 201, created.content)
        reference = created.json()["reference"]
        self.car.monthly_price = Decimal("52000.00")
        self.car.save(update_fields=["monthly_price", "updated_at"])
        details = self.client_for(self.alice).get(f"/api/bookings/{reference}/").json()
        self.assertEqual(details["monthly_rate"], 45000.0)

    def test_monthly_booking_rejects_more_than_12_calendar_months(self):
        from . import services
        start = self.day(1)
        too_late = services.add_calendar_months(start, 12) + timedelta(days=1)
        payload = {
            "vehicle": self.car.slug,
            "booking_type": "monthly",
            "start_date": start.isoformat(),
            "end_date": too_late.isoformat(),
            "pickup_location": "Dhaka",
        }
        response = self.client_for(self.alice).post("/api/bookings/", payload, format="json")
        self.assertEqual(response.status_code, 400)

    def test_two_hour_pickup_dropoff_rule_is_enforced_by_api(self):
        cases = [
            ("10:00", "10:00"),
            ("10:00", "09:59"),
            ("10:00", "11:59"),
        ]
        for pickup, dropoff in cases:
            response = self.create(
                vehicle=self.other_car,
                start=4,
                end=4,
                pickup_time=pickup,
                dropoff_time=dropoff,
            )
            self.assertEqual(response.status_code, 400, (pickup, dropoff, response.content))

    def test_two_hour_pickup_dropoff_boundary_is_accepted(self):
        response = self.create(
            vehicle=self.other_car,
            start=4,
            end=4,
            pickup_time="10:00",
            dropoff_time="12:00",
        )
        self.assertEqual(response.status_code, 201, response.content)
