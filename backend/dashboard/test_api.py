from datetime import timedelta
from decimal import Decimal

from django.core.cache import cache
from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from bookings.models import Booking
from inquiries.models import ContactInquiry
from payments.models import Payment, PaymentMethodConfig
from vehicles.tests import make_vehicle

from . import services

PASSWORD = "S3cure-pass!x9"
ENDPOINTS = ["/api/admin/dashboard/", "/api/admin/dashboard/charts/", "/api/admin/dashboard/activity/"]


class DashboardTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.today = timezone.localdate()
        self.admin = User.objects.create_superuser("boss@example.com", PASSWORD, full_name="Boss")

    def get(self, url, user=None, **params):
        client = APIClient()
        client.force_authenticate(user or self.admin)
        return client.get(url, params)


class PermissionTests(DashboardTestCase):
    def test_only_admins_can_read_the_dashboard(self):
        customer = User.objects.create_user("c@example.com", PASSWORD, full_name="C")
        for url in ENDPOINTS:
            self.assertEqual(APIClient().get(url).status_code, 401, url)
            self.assertEqual(self.get(url, user=customer).status_code, 403, url)
            self.assertEqual(self.get(url).status_code, 200, url)

    def test_policies_are_public_and_configurable(self):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION="Bearer stale-token")
        data = client.get("/api/policies/").json()
        self.assertEqual(data["booking"], {"cancellation_hours": 24, "max_rental_days": 90})
        self.assertEqual(data["timezone"], "Asia/Dhaka")
        with override_settings(BOOKING_CANCELLATION_HOURS=48, BOOKING_MAX_RENTAL_DAYS=30):
            data = APIClient().get("/api/policies/").json()
        self.assertEqual(data["booking"], {"cancellation_hours": 48, "max_rental_days": 30})


class EmptyDatabaseTests(DashboardTestCase):
    def test_everything_is_zero_not_an_error(self):
        data = self.get("/api/admin/dashboard/").json()
        self.assertEqual(data["vehicles"], {"total": 0, "available": 0, "unavailable": 0, "archived": 0})
        self.assertEqual(data["customers"]["total"], 0)  # administrators are not customers
        self.assertEqual(data["bookings"]["total"], 0)
        self.assertEqual(data["payments"]["total"], 0)
        self.assertEqual(data["revenue"], {"total": 0.0, "this_month": 0.0, "refunded_total": 0.0})
        self.assertEqual(data["inquiries"], {"total": 0, "new": 0})

    def test_charts_and_activity_are_empty_but_well_formed(self):
        charts = self.get("/api/admin/dashboard/charts/").json()
        self.assertEqual(len(charts["bookings_by_month"]), 6)
        self.assertTrue(all(m["total"] == 0 for m in charts["bookings_by_month"]))
        self.assertTrue(all(m["revenue"] == 0.0 for m in charts["revenue_by_month"]))
        self.assertEqual((charts["top_vehicles"], charts["revenue_by_method"]), ([], []))
        self.assertEqual(self.get("/api/admin/dashboard/activity/").json(), {
            "recent_bookings": [], "pending_payments": [], "upcoming_pickups": [], "new_inquiries": []})


class PopulatedDashboardTests(DashboardTestCase):
    """One fixed data set, so every expected number below can be checked by hand."""

    def setUp(self):
        super().setUp()
        t = self.today
        self.c1 = User.objects.create_user("alice@example.com", PASSWORD, full_name="Alice A", phone="01711111111")
        self.c2 = User.objects.create_user("bob@example.com", PASSWORD, full_name="Bob B")
        self.c3 = User.objects.create_user("cara@example.com", PASSWORD, full_name="Cara C")
        User.objects.filter(pk=self.c3.pk).update(is_active=False)

        self.v_a = make_vehicle(name="Car A", brand="A", model="A")
        self.v_b = make_vehicle(name="Car B", brand="B", model="B")
        self.v_c = make_vehicle(name="Car C", brand="C", model="C", is_available=False)
        self.v_d = make_vehicle(name="Car D", brand="D", model="D", is_archived=True)

        def mk(vehicle, start, length, status):
            first = t + timedelta(days=start)
            return Booking.objects.create(
                customer=self.c1, vehicle=vehicle, status=status, start_date=first,
                end_date=first + timedelta(days=length - 1), rental_days=length, pickup_location="Dhaka")

        self.b1 = mk(self.v_a, 10, 2, "pending")
        self.b2 = mk(self.v_b, 10, 2, "pending")
        self.b3 = mk(self.v_a, 20, 2, "confirmed")
        self.b4 = mk(self.v_b, -1, 3, "confirmed")     # on the road right now
        self.b5 = mk(self.v_a, -20, 2, "completed")
        self.b6 = mk(self.v_b, 30, 2, "cancelled")
        self.b7 = mk(self.v_b, 40, 2, "rejected")
        self.b8 = mk(self.v_a, 3, 2, "confirmed")      # pick-up in 3 days

        bkash = PaymentMethodConfig.objects.create(code="bkash", display_name="bKash", kind="manual")
        cash = PaymentMethodConfig.objects.create(code="cash", display_name="Cash", kind="cash")
        now = timezone.now()

        def pay(booking, method, amount, status, **extra):
            return Payment.objects.create(booking=booking, method=method, amount=Decimal(amount), status=status, **extra)

        self.p1 = pay(self.b3, bkash, "9000", "paid", transaction_id="BK0001", verified_at=now)
        self.p2 = pay(self.b5, cash, "1000", "paid", verified_at=now - timedelta(days=40))
        self.p3 = pay(self.b6, bkash, "300", "paid", transaction_id="BK0003", verified_at=now)  # booking cancelled
        self.p4 = pay(self.b1, bkash, "500", "pending_verification", transaction_id="BK0004",
                      submitted_at=now - timedelta(hours=1))
        self.p5 = pay(self.b2, cash, "200", "unpaid")
        self.p6 = pay(self.b7, bkash, "400", "rejected", transaction_id="BK0006")
        self.p7 = pay(self.b4, bkash, "700", "refunded", transaction_id="BK0007", verified_at=now, refunded_at=now)

        ContactInquiry.objects.create(name="Early", phone="01711111111", message="first")
        ContactInquiry.objects.create(name="Late", phone="01822222222", message="x" * 150)
        ContactInquiry.objects.create(name="Done", phone="01933333333", message="old", status="resolved")

    # --- overview ---
    def test_overview_numbers(self):
        data = self.get("/api/admin/dashboard/").json()
        self.assertEqual(data["vehicles"], {"total": 3, "available": 2, "unavailable": 1, "archived": 1})
        self.assertEqual(data["customers"], {"total": 3, "active": 2, "new_this_month": 3})
        self.assertEqual(data["bookings"], {
            "total": 8, "pending": 2, "confirmed": 3, "cancelled": 1, "completed": 1, "rejected": 1,
            "upcoming": 2, "active_now": 1})
        self.assertEqual(data["payments"], {
            "total": 7, "unpaid": 1, "pending_verification": 1, "paid": 3, "rejected": 1, "refunded": 1,
            "needs_refund": 1})
        self.assertEqual(data["inquiries"], {"total": 3, "new": 2})
        self.assertIn("generated_at", data)

    def test_revenue_counts_only_paid_payments(self):
        revenue = self.get("/api/admin/dashboard/").json()["revenue"]
        # paid: 9000 + 1000 + 300. Refunded (700), pending (500), unpaid (200), rejected (400) never count.
        self.assertEqual(revenue["total"], 10300.0)
        self.assertEqual(revenue["this_month"], 9300.0)  # the 1000 was verified 40 days ago
        self.assertEqual(revenue["refunded_total"], 700.0)

    def test_overview_reacts_to_changes_it_is_not_cached(self):
        before = self.get("/api/admin/dashboard/").json()
        Payment.objects.filter(pk=self.p4.pk).update(status="paid", verified_at=timezone.now())
        after = self.get("/api/admin/dashboard/").json()
        self.assertEqual(after["revenue"]["total"], before["revenue"]["total"] + 500)
        self.assertEqual(after["payments"]["pending_verification"], 0)
        self.assertEqual(after["payments"]["paid"], 4)

    def test_overview_query_count_does_not_grow_with_data(self):
        def count():
            with CaptureQueriesContext(connection) as ctx:
                self.assertEqual(self.get("/api/admin/dashboard/").status_code, 200)
            return len(ctx)

        few = count()
        for i in range(8):
            make_vehicle(name=f"Extra {i}", brand=f"E{i}", model=f"M{i}")
            User.objects.create_user(f"extra{i}@example.com", PASSWORD, full_name=f"Extra {i}")
        self.assertEqual(few, count())

    # --- charts ---
    def test_monthly_series_are_ascending_zero_filled_and_end_this_month(self):
        charts = self.get("/api/admin/dashboard/charts/").json()
        months = [m["month"] for m in charts["bookings_by_month"]]
        self.assertEqual(len(months), 6)
        self.assertEqual(months, sorted(months))
        this_month = f"{self.today.year}-{self.today.month:02d}"
        self.assertEqual(months[-1], this_month)
        self.assertEqual([m["month"] for m in charts["revenue_by_month"]], months)
        self.assertTrue(all(m["total"] == 0 for m in charts["bookings_by_month"][:-1]))

    def test_bookings_by_month(self):
        current = self.get("/api/admin/dashboard/charts/").json()["bookings_by_month"][-1]
        # all 8 were created now: confirmed+completed = 4, cancelled+rejected = 2
        self.assertEqual(current, {"month": current["month"], "total": 8, "confirmed": 4, "cancelled": 2})

    def test_revenue_by_month(self):
        rows = {m["month"]: m for m in self.get("/api/admin/dashboard/charts/").json()["revenue_by_month"]}
        this_month = f"{self.today.year}-{self.today.month:02d}"
        old = timezone.localtime(timezone.now() - timedelta(days=40))
        self.assertEqual((rows[this_month]["revenue"], rows[this_month]["payments"]), (9300.0, 2))
        old_row = rows[f"{old.year}-{old.month:02d}"]
        self.assertEqual((old_row["revenue"], old_row["payments"]), (1000.0, 1))
        self.assertEqual(sum(m["revenue"] for m in rows.values()), 10300.0)

    def test_months_parameter(self):
        self.assertEqual(len(self.get("/api/admin/dashboard/charts/", months=1).json()["bookings_by_month"]), 1)
        self.assertEqual(len(self.get("/api/admin/dashboard/charts/", months=24).json()["revenue_by_month"]), 24)
        for bad in ({"months": 0}, {"months": 25}, {"months": "abc"}, {"top": 0}, {"top": 21}):
            self.assertEqual(self.get("/api/admin/dashboard/charts/", **bad).status_code, 400, bad)

    def test_old_revenue_outside_the_window_is_excluded_from_the_series(self):
        one_month = self.get("/api/admin/dashboard/charts/", months=1).json()["revenue_by_month"]
        self.assertEqual(one_month[0]["revenue"], 9300.0)

    def test_top_vehicles(self):
        top = self.get("/api/admin/dashboard/charts/").json()["top_vehicles"]
        self.assertEqual([v["name"] for v in top], ["Car A", "Car B"])
        self.assertEqual((top[0]["bookings"], top[0]["rental_days"], top[0]["revenue"]), (3, 6, 10000.0))
        self.assertEqual((top[1]["bookings"], top[1]["rental_days"], top[1]["revenue"]), (1, 3, 300.0))
        self.assertEqual(top[0]["slug"], self.v_a.slug)
        limited = self.get("/api/admin/dashboard/charts/", top=1).json()["top_vehicles"]
        self.assertEqual([v["name"] for v in limited], ["Car A"])

    def test_revenue_by_method(self):
        rows = self.get("/api/admin/dashboard/charts/").json()["revenue_by_method"]
        self.assertEqual(rows, [
            {"code": "bkash", "name": "bKash", "revenue": 9300.0, "payments": 2},
            {"code": "cash", "name": "Cash", "revenue": 1000.0, "payments": 1},
        ])

    # --- activity ---
    def test_recent_bookings_newest_first_limited_to_five(self):
        rows = self.get("/api/admin/dashboard/activity/").json()["recent_bookings"]
        self.assertEqual([r["reference"] for r in rows],
                         [self.b8.reference, self.b7.reference, self.b6.reference, self.b5.reference, self.b4.reference])
        self.assertEqual(rows[0]["customer"], "Alice A")
        self.assertEqual(rows[0]["vehicle"], "Car A")
        self.assertIsNone(rows[0]["total_amount"])

    def test_pending_payments_only_pending_verification(self):
        rows = self.get("/api/admin/dashboard/activity/").json()["pending_payments"]
        self.assertEqual(len(rows), 1)
        self.assertEqual((rows[0]["id"], rows[0]["booking_reference"], rows[0]["customer"], rows[0]["method"],
                          rows[0]["amount"], rows[0]["transaction_id"]),
                         (self.p4.id, self.b1.reference, "Alice A", "bKash", 500.0, "BK0004"))

    def test_pending_payments_are_oldest_first(self):
        bkash = PaymentMethodConfig.objects.get(code="bkash")
        Payment.objects.filter(pk=self.p5.pk).delete()  # a booking may carry only one live payment
        older = Payment.objects.create(
            booking=self.b2, method=bkash, amount=Decimal("100"), status="pending_verification",
            transaction_id="BK0099", submitted_at=timezone.now() - timedelta(days=2))
        ids = [r["id"] for r in self.get("/api/admin/dashboard/activity/").json()["pending_payments"]]
        self.assertEqual(ids, [older.id, self.p4.id])

    def test_upcoming_pickups_are_confirmed_within_seven_days(self):
        rows = self.get("/api/admin/dashboard/activity/").json()["upcoming_pickups"]
        self.assertEqual([r["reference"] for r in rows], [self.b8.reference])  # b3 is in 20 days, b4 already started
        self.assertEqual(rows[0]["customer_phone"], "01711111111")
        self.assertEqual(rows[0]["start_date"], (self.today + timedelta(days=3)).isoformat())

    def test_new_inquiries_only_new_ones_newest_first_with_short_preview(self):
        rows = self.get("/api/admin/dashboard/activity/").json()["new_inquiries"]
        self.assertEqual([r["name"] for r in rows], ["Late", "Early"])
        self.assertEqual(len(rows[0]["preview"]), 100)


class MonthMathTests(TestCase):
    def test_add_months_crosses_year_boundaries(self):
        from datetime import date

        self.assertEqual(services.add_months(date(2027, 1, 1), -1), date(2026, 12, 1))
        self.assertEqual(services.add_months(date(2027, 3, 1), -5), date(2026, 10, 1))
        self.assertEqual(services.add_months(date(2026, 12, 1), 1), date(2027, 1, 1))
        self.assertEqual(services.add_months(date(2026, 12, 1), -23), date(2025, 1, 1))
        self.assertEqual(services.add_months(date(2026, 5, 1), 0), date(2026, 5, 1))
