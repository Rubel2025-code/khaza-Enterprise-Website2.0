from datetime import timedelta
from decimal import Decimal

from django.core.cache import cache
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from bookings.models import Booking
from vehicles.tests import make_vehicle

from .models import Payment, PaymentMethodConfig

PASSWORD = "S3cure-pass!x9"


class PaymentTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.today = timezone.localdate()
        self._slot = 0
        self.admin = User.objects.create_superuser("boss@example.com", PASSWORD, full_name="Boss")
        self.alice = User.objects.create_user("alice@example.com", PASSWORD, full_name="Alice A", phone="01711111111")
        self.bob = User.objects.create_user("bob@example.com", PASSWORD, full_name="Bob B", phone="01722222222")
        self.car = make_vehicle(daily_price=Decimal("3000.00"))
        self.cash = PaymentMethodConfig.objects.create(
            code="cash", display_name="Cash", kind="cash", instructions="Pay on pick-up", sort_order=0)
        self.bkash = PaymentMethodConfig.objects.create(
            code="bkash", display_name="bKash", kind="manual", instructions="Send money to our number",
            account_number="01700000000", account_name="Khaza Enterprise", sort_order=1)
        self.nagad = PaymentMethodConfig.objects.create(
            code="nagad", display_name="Nagad", kind="manual", instructions="Send money to our Nagad",
            account_number="01800000000", sort_order=2)
        self.rocket = PaymentMethodConfig.objects.create(
            code="rocket", display_name="Rocket", kind="manual", instructions="x", account_number="019", is_active=False)

    def client_for(self, user):
        client = APIClient()
        if user:
            client.force_authenticate(user)
        return client

    def booking(self, customer=None, status=Booking.Status.PENDING, total=Decimal("9000.00")):
        """Each call gets its own dates so confirmed bookings never collide on the shared vehicle."""
        self._slot += 1
        start = self.today + timedelta(days=10 * self._slot)
        return Booking.objects.create(
            customer=customer or self.alice, vehicle=self.car, status=status, start_date=start,
            end_date=start + timedelta(days=2), rental_days=3, pickup_location="Dhaka",
            daily_rate=Decimal("3000.00") if total is not None else None, total_amount=total,
        )

    def submit(self, booking, user=None, **body):
        return self.client_for(user or booking.customer).post(
            f"/api/bookings/{booking.reference}/payments/", body, format="json")

    def make_payment(self, booking=None, method=None, status=Payment.Status.PENDING_VERIFICATION, **extra):
        booking = booking or self.booking()
        method = method or self.bkash
        extra.setdefault("amount", Decimal("9000.00"))
        if status == Payment.Status.PAID:
            extra.setdefault("verified_at", timezone.now())
        if method.kind == "manual":
            extra.setdefault("transaction_id", f"TX{booking.pk:06d}")
        return Payment.objects.create(booking=booking, method=method, status=status, **extra)


class PublicMethodTests(PaymentTestCase):
    def test_lists_only_active_methods_in_order_without_login(self):
        res = APIClient().get("/api/payment-methods/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual([m["code"] for m in res.json()], ["cash", "bkash", "nagad"])
        bkash = res.json()[1]
        self.assertEqual((bkash["account_number"], bkash["kind"]), ("01700000000", "manual"))
        self.assertIn("instructions", bkash)

    def test_stale_token_does_not_break_it(self):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION="Bearer garbage")
        self.assertEqual(client.get("/api/payment-methods/").status_code, 200)


class AdminMethodTests(PaymentTestCase):
    def test_permission_matrix(self):
        for method, url in [("get", "/api/admin/payment-methods/"), ("post", "/api/admin/payment-methods/"),
                            ("patch", f"/api/admin/payment-methods/{self.cash.pk}/"),
                            ("delete", f"/api/admin/payment-methods/{self.cash.pk}/")]:
            self.assertEqual(getattr(self.client_for(None), method)(url, {}, format="json").status_code, 401, url)
            self.assertEqual(getattr(self.client_for(self.alice), method)(url, {}, format="json").status_code, 403, url)

    def test_list_includes_inactive(self):
        res = self.client_for(self.admin).get("/api/admin/payment-methods/")
        self.assertEqual(len(res.json()), 4)

    def test_create_cash_and_manual(self):
        admin = self.client_for(self.admin)
        res = admin.post("/api/admin/payment-methods/", {"code": "pos", "display_name": "Card at office", "kind": "cash"}, format="json")
        self.assertEqual(res.status_code, 201)
        res = admin.post("/api/admin/payment-methods/", {
            "code": "upay", "display_name": "Upay", "kind": "manual",
            "instructions": "Send to our Upay", "account_number": "01900000000"}, format="json")
        self.assertEqual(res.status_code, 201)

    def test_active_manual_method_needs_instructions_and_number(self):
        admin = self.client_for(self.admin)
        res = admin.post("/api/admin/payment-methods/", {"code": "upay", "display_name": "Upay", "kind": "manual"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(set(res.json()), {"instructions", "account_number"})
        inactive = admin.post("/api/admin/payment-methods/", {
            "code": "upay", "display_name": "Upay", "kind": "manual", "is_active": False}, format="json")
        self.assertEqual(inactive.status_code, 201)
        # ...and it cannot be switched on until it is complete
        pk = inactive.json()["id"]
        self.assertEqual(admin.patch(f"/api/admin/payment-methods/{pk}/", {"is_active": True}, format="json").status_code, 400)
        ok = admin.patch(f"/api/admin/payment-methods/{pk}/", {
            "is_active": True, "instructions": "Send here", "account_number": "01900000000"}, format="json")
        self.assertEqual(ok.status_code, 200)

    def test_cannot_blank_out_details_of_an_active_manual_method(self):
        res = self.client_for(self.admin).patch(
            f"/api/admin/payment-methods/{self.bkash.pk}/", {"account_number": ""}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_code_unique_and_immutable(self):
        admin = self.client_for(self.admin)
        dup = admin.post("/api/admin/payment-methods/", {"code": "cash", "display_name": "X", "kind": "cash"}, format="json")
        self.assertEqual(dup.status_code, 400)
        res = admin.patch(f"/api/admin/payment-methods/{self.cash.pk}/", {"code": "money"}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_deactivate_hides_it_from_customers(self):
        self.client_for(self.admin).patch(f"/api/admin/payment-methods/{self.nagad.pk}/", {"is_active": False}, format="json")
        codes = [m["code"] for m in APIClient().get("/api/payment-methods/").json()]
        self.assertNotIn("nagad", codes)

    def test_delete_unused_ok_but_used_is_refused(self):
        admin = self.client_for(self.admin)
        self.assertEqual(admin.delete(f"/api/admin/payment-methods/{self.rocket.pk}/").status_code, 204)
        self.make_payment(method=self.bkash)
        res = admin.delete(f"/api/admin/payment-methods/{self.bkash.pk}/")
        self.assertEqual(res.status_code, 400)
        self.assertTrue(PaymentMethodConfig.objects.filter(pk=self.bkash.pk).exists())


class CustomerSubmitTests(PaymentTestCase):
    def test_cash_creates_unpaid_payment(self):
        booking = self.booking()
        res = self.submit(booking, method="cash")
        data = res.json()
        self.assertEqual(res.status_code, 201)
        self.assertEqual((data["status"], data["amount"], data["method"]["code"]), ("unpaid", 9000.0, "cash"))
        self.assertIsNone(data["submitted_at"])
        self.assertEqual(self.client_for(self.alice).get(f"/api/bookings/{booking.reference}/").json()["payment_status"], "unpaid")

    def test_cash_twice_is_idempotent(self):
        booking = self.booking()
        first, second = self.submit(booking, method="cash"), self.submit(booking, method="cash")
        self.assertEqual((first.status_code, second.status_code), (201, 200))
        self.assertEqual(first.json()["id"], second.json()["id"])
        self.assertEqual(Payment.objects.count(), 1)

    def test_manual_goes_to_pending_verification_and_normalises_input(self):
        booking = self.booking()
        res = self.submit(booking, method="bkash", transaction_id=" 8n7a 6d5ee7 ", sender_number="+880 1712-345678")
        data = res.json()
        self.assertEqual(res.status_code, 201)
        self.assertEqual((data["status"], data["transaction_id"], data["sender_number"]),
                         ("pending_verification", "8N7A6D5EE7", "+8801712345678"))
        self.assertEqual(data["amount"], 9000.0)
        self.assertIsNotNone(data["submitted_at"])
        self.assertEqual(self.client_for(self.alice).get(f"/api/bookings/{booking.reference}/").json()["payment_status"],
                         "pending_verification")

    def test_client_sent_amount_is_ignored_when_total_is_known(self):
        res = self.submit(self.booking(), method="bkash", transaction_id="TX123456", amount="1")
        self.assertEqual(res.json()["amount"], 9000.0)

    def test_no_internal_fields_leak_to_customers(self):
        res = self.submit(self.booking(), method="bkash", transaction_id="TX123456")
        for field in ("admin_note", "verified_by", "refunded_by", "booking", "needs_refund"):
            self.assertNotIn(field, res.json())

    def test_price_on_request_booking(self):
        booking = self.booking(total=None)
        self.assertEqual(self.submit(booking, method="bkash", transaction_id="TX123456").status_code, 400)  # amount needed
        res = self.submit(booking, method="bkash", transaction_id="TX123456", amount="2500")
        self.assertEqual((res.status_code, res.json()["amount"]), (201, 2500.0))
        cash = self.submit(self.booking(total=None), method="cash")
        self.assertEqual(cash.json()["amount"], 0.0)

    def test_invalid_input_rejected(self):
        booking = self.booking()
        cases = {
            "missing method": {},
            "unknown method": {"method": "paypal"},
            "inactive method": {"method": "rocket", "transaction_id": "TX123456"},
            "manual without tx": {"method": "bkash"},
            "blank tx": {"method": "bkash", "transaction_id": "  "},
            "tx too short": {"method": "bkash", "transaction_id": "AB"},
            "tx bad chars": {"method": "bkash", "transaction_id": "TX<script>1"},
            "bad sender": {"method": "bkash", "transaction_id": "TX123456", "sender_number": "abc"},
        }
        for label, body in cases.items():
            self.assertEqual(self.submit(booking, **body).status_code, 400, label)
        self.assertEqual(Payment.objects.count(), 0)

    def test_duplicate_transaction_id_is_a_409_per_method(self):
        self.assertEqual(self.submit(self.booking(), method="bkash", transaction_id="TX123456").status_code, 201)
        other = self.booking(customer=self.bob)
        self.assertEqual(self.submit(other, method="bkash", transaction_id="tx123456").status_code, 409)  # case-insensitive
        self.assertEqual(self.submit(other, method="nagad", transaction_id="TX123456").status_code, 201)  # other method

    def test_rejected_transaction_id_can_be_reused(self):
        self.make_payment(self.booking(), status=Payment.Status.REJECTED, transaction_id="TX123456")
        self.assertEqual(self.submit(self.booking(customer=self.bob), method="bkash", transaction_id="TX123456").status_code, 201)

    def test_cannot_submit_twice_or_after_paid(self):
        booking = self.booking()
        self.submit(booking, method="bkash", transaction_id="TX123456")
        self.assertEqual(self.submit(booking, method="bkash", transaction_id="TX999999").status_code, 400)
        self.assertEqual(self.submit(booking, method="cash").status_code, 400)
        paid = self.booking()
        self.make_payment(paid, status=Payment.Status.PAID)
        self.assertEqual(self.submit(paid, method="cash").status_code, 400)

    def test_switching_from_cash_reuses_the_unpaid_payment(self):
        booking = self.booking()
        first = self.submit(booking, method="cash").json()
        second = self.submit(booking, method="nagad", transaction_id="NG123456")
        self.assertEqual((second.status_code, second.json()["id"], second.json()["status"]),
                         (200, first["id"], "pending_verification"))
        self.assertEqual(Payment.objects.filter(booking=booking).count(), 1)

    def test_can_resubmit_after_rejection_and_history_is_kept(self):
        booking = self.booking()
        rejected = self.make_payment(booking, status=Payment.Status.REJECTED, transaction_id="WRONG1234",
                                     rejection_reason="Amount did not match")
        res = self.submit(booking, method="bkash", transaction_id="RIGHT1234")
        self.assertEqual(res.status_code, 201)
        history = self.client_for(self.alice).get(f"/api/bookings/{booking.reference}/payments/").json()
        self.assertEqual([p["status"] for p in history], ["pending_verification", "rejected"])
        self.assertEqual(history[1]["rejection_reason"], "Amount did not match")
        self.assertEqual(history[1]["id"], rejected.id)

    def test_only_pending_or_confirmed_bookings_can_be_paid(self):
        for status in (Booking.Status.CANCELLED, Booking.Status.REJECTED, Booking.Status.COMPLETED):
            self.assertEqual(self.submit(self.booking(status=status), method="cash").status_code, 400, status)
        self.assertEqual(self.submit(self.booking(status=Booking.Status.CONFIRMED), method="cash").status_code, 201)

    def test_ownership_and_roles(self):
        booking = self.booking()
        self.assertEqual(self.submit(booking, user=self.bob, method="cash").status_code, 404)
        self.assertEqual(self.client_for(self.bob).get(f"/api/bookings/{booking.reference}/payments/").status_code, 404)
        self.assertEqual(self.submit(booking, user=self.admin, method="cash").status_code, 403)
        anonymous = self.client_for(None).post(f"/api/bookings/{booking.reference}/payments/", {"method": "cash"}, format="json")
        self.assertEqual(anonymous.status_code, 401)
        self.assertEqual(Payment.objects.count(), 0)

    def test_submissions_are_throttled(self):
        booking = self.booking()
        codes = [self.client_for(self.alice).post(f"/api/bookings/{booking.reference}/payments/", {}, format="json").status_code
                 for _ in range(32)]
        self.assertIn(429, codes)


class AdminReviewTests(PaymentTestCase):
    def act(self, payment, action, user=None, **body):
        return self.client_for(user or self.admin).post(f"/api/admin/payments/{payment.pk}/{action}/", body, format="json")

    def test_permission_matrix(self):
        payment = self.make_payment()
        endpoints = [("get", "/api/admin/payments/"), ("post", "/api/admin/payments/"),
                     ("get", f"/api/admin/payments/{payment.pk}/"), ("post", f"/api/admin/payments/{payment.pk}/verify/"),
                     ("post", f"/api/admin/payments/{payment.pk}/reject/"), ("post", f"/api/admin/payments/{payment.pk}/refund/")]
        for method, url in endpoints:
            self.assertEqual(getattr(self.client_for(None), method)(url, {}, format="json").status_code, 401, url)
            self.assertEqual(getattr(self.client_for(self.alice), method)(url, {}, format="json").status_code, 403, url)
        payment.refresh_from_db()
        self.assertEqual(payment.status, "pending_verification")

    def test_list_filters_search_and_nested_data(self):
        a = self.make_payment(self.booking(self.alice), self.bkash, transaction_id="BK111111", sender_number="01711111111")
        b = self.make_payment(self.booking(self.bob), self.cash, status=Payment.Status.UNPAID, amount=Decimal("500"))
        client = self.client_for(self.admin)
        get = lambda q="": {p["id"] for p in client.get(f"/api/admin/payments/?{q}").json()["results"]}
        self.assertEqual(get(), {a.id, b.id})
        self.assertEqual(get("status=unpaid"), {b.id})
        self.assertEqual(get("status=unpaid&status=pending_verification"), {a.id, b.id})
        self.assertEqual(get("method=bkash"), {a.id})
        self.assertEqual(get(f"booking={b.booking.reference}"), {b.id})
        self.assertEqual(get("search=bk1111"), {a.id})
        self.assertEqual(get("search=bob@"), {b.id})
        self.assertEqual(get("search=01711111111"), {a.id})
        row = next(p for p in client.get("/api/admin/payments/").json()["results"] if p["id"] == a.id)
        self.assertEqual(row["booking"]["customer"]["email"], "alice@example.com")
        self.assertEqual(row["booking"]["vehicle_name"], "Toyota Axio")
        self.assertEqual(row["method"]["display_name"], "bKash")

    def test_list_query_count_does_not_grow_with_payments(self):
        def add(n):
            for _ in range(n):
                self.make_payment(self.booking(), self.bkash)

        def count():
            with CaptureQueriesContext(connection) as ctx:
                self.assertEqual(self.client_for(self.admin).get("/api/admin/payments/").status_code, 200)
            return len(ctx)

        add(2)
        few = count()
        add(6)
        self.assertEqual(few, count())

    def test_verify_manual_payment(self):
        payment = self.make_payment()
        res = self.act(payment, "verify", note="Checked in the bKash app")
        self.assertEqual(res.status_code, 200)
        payment.refresh_from_db()
        self.assertEqual((payment.status, payment.verified_by), ("paid", self.admin))
        self.assertIsNotNone(payment.verified_at)
        self.assertIn("boss@example.com", payment.admin_note)
        self.assertIn("Checked in the bKash app", payment.admin_note)
        self.assertEqual(res.json()["verified_by"]["full_name"], "Boss")
        detail = self.client_for(payment.booking.customer).get(f"/api/bookings/{payment.booking.reference}/").json()
        self.assertEqual(detail["payment_status"], "paid")

    def test_verify_can_correct_the_amount(self):
        payment = self.make_payment()
        self.act(payment, "verify", amount="8500.00")
        payment.refresh_from_db()
        self.assertEqual(payment.amount, Decimal("8500.00"))

    def test_confirm_cash_receipt_needs_an_amount_for_price_on_request(self):
        payment = self.make_payment(self.booking(total=None), self.cash, status=Payment.Status.UNPAID, amount=Decimal("0"))
        self.assertEqual(self.act(payment, "verify").status_code, 400)
        self.assertEqual(self.act(payment, "verify", amount="4000").status_code, 200)
        payment.refresh_from_db()
        self.assertEqual((payment.status, payment.amount), ("paid", Decimal("4000.00")))

    def test_verify_guards(self):
        for status in ("paid", "rejected", "refunded"):
            payment = self.make_payment(self.booking(), status=status, **({"refunded_at": timezone.now()} if status == "refunded" else {}))
            self.assertEqual(self.act(payment, "verify").status_code, 400, status)
        closed = self.make_payment(self.booking(status=Booking.Status.CANCELLED))
        self.assertEqual(self.act(closed, "verify").status_code, 400)
        closed.refresh_from_db()
        self.assertEqual(closed.status, "pending_verification")

    def test_reject_needs_reason_and_customer_sees_it(self):
        payment = self.make_payment()
        for body in ({}, {"reason": ""}, {"reason": "   "}):
            self.assertEqual(self.act(payment, "reject", **body).status_code, 400)
        res = self.act(payment, "reject", reason="Transaction ID not found")
        self.assertEqual(res.status_code, 200)
        payment.refresh_from_db()
        self.assertEqual((payment.status, payment.rejection_reason, payment.verified_by), ("rejected", "Transaction ID not found", self.admin))
        mine = self.client_for(payment.booking.customer).get(f"/api/bookings/{payment.booking.reference}/payments/").json()
        self.assertEqual(mine[0]["rejection_reason"], "Transaction ID not found")
        self.assertNotIn("admin_note", mine[0])

    def test_reject_only_applies_to_pending_verification(self):
        for status in ("unpaid", "paid"):
            payment = self.make_payment(self.booking(), self.cash, status=status, amount=Decimal("100"))
            self.assertEqual(self.act(payment, "reject", reason="x").status_code, 400, status)

    def test_refund(self):
        payment = self.make_payment(status=Payment.Status.PAID)
        self.assertEqual(self.act(payment, "refund").status_code, 400)  # reason required
        res = self.act(payment, "refund", reason="Returned via bKash TrxID RF99")
        self.assertEqual(res.status_code, 200)
        payment.refresh_from_db()
        self.assertEqual((payment.status, payment.refunded_by), ("refunded", self.admin))
        self.assertIsNotNone(payment.refunded_at)
        self.assertIsNotNone(payment.verified_at)  # the original verification is preserved
        self.assertIn("Returned via bKash", payment.admin_note)
        self.assertEqual(self.act(payment, "refund", reason="again").status_code, 400)  # final

    def test_refund_only_applies_to_paid(self):
        for status in ("unpaid", "pending_verification", "rejected"):
            payment = self.make_payment(self.booking(), self.cash, status=status, amount=Decimal("100"))
            self.assertEqual(self.act(payment, "refund", reason="x").status_code, 400, status)

    def test_cancelled_booking_with_paid_payment_is_flagged_for_refund(self):
        booking = self.booking(status=Booking.Status.CONFIRMED)
        payment = self.make_payment(booking, status=Payment.Status.PAID)
        self.client_for(self.alice).post(f"/api/bookings/{booking.reference}/cancel/", {}, format="json")
        payment.refresh_from_db()
        self.assertEqual(payment.status, "paid")  # cancelling never silently drops a payment
        admin = self.client_for(self.admin)
        flagged = admin.get("/api/admin/payments/?needs_refund=true").json()["results"]
        self.assertEqual([p["id"] for p in flagged], [payment.id])
        self.assertTrue(flagged[0]["needs_refund"])
        self.act(payment, "refund", reason="Cancelled by customer")
        self.assertEqual(admin.get("/api/admin/payments/?needs_refund=true").json()["count"], 0)

    def test_paid_payment_on_active_booking_is_not_flagged(self):
        payment = self.make_payment(self.booking(), status=Payment.Status.PAID)
        res = self.client_for(self.admin).get(f"/api/admin/payments/{payment.pk}/").json()
        self.assertFalse(res["needs_refund"])

    def test_unknown_payment_is_404(self):
        self.assertEqual(self.client_for(self.admin).get("/api/admin/payments/999999/").status_code, 404)


class AdminRecordPaymentTests(PaymentTestCase):
    def create(self, booking, **body):
        body = {"booking": booking.reference, "method": "cash", "amount": "9000", **body}
        return self.client_for(self.admin).post("/api/admin/payments/", body, format="json")

    def test_record_cash_taken_at_the_office(self):
        booking = self.booking(status=Booking.Status.CONFIRMED)
        res = self.create(booking, status="paid", note="Paid at office")
        data = res.json()
        self.assertEqual(res.status_code, 201)
        self.assertEqual((data["status"], data["amount"]), ("paid", 9000.0))
        self.assertEqual(data["verified_by"]["full_name"], "Boss")
        self.assertIn("Paid at office", Payment.objects.get().admin_note)

    def test_record_unpaid_then_customer_sees_it(self):
        booking = self.booking()
        self.assertEqual(self.create(booking).status_code, 201)
        self.assertEqual(self.client_for(self.alice).get(f"/api/bookings/{booking.reference}/payments/").json()[0]["status"], "unpaid")

    def test_guards(self):
        booking = self.booking()
        self.assertEqual(self.create(booking, status="paid", amount="0").status_code, 400)
        self.assertEqual(self.create(booking, status="refunded").status_code, 400)
        self.assertEqual(self.create(booking, amount="-1").status_code, 400)
        self.assertEqual(self.create(booking, method="nope").status_code, 400)
        self.assertEqual(self.client_for(self.admin).post(
            "/api/admin/payments/", {"booking": "KE-NOSUCH00", "method": "cash", "amount": "5"}, format="json").status_code, 400)
        self.assertEqual(self.create(self.booking(status=Booking.Status.CANCELLED)).status_code, 400)
        self.assertEqual(Payment.objects.count(), 0)

    def test_second_active_payment_is_a_409(self):
        booking = self.booking()
        self.assertEqual(self.create(booking).status_code, 201)
        self.assertEqual(self.create(booking, status="paid").status_code, 409)

    def test_duplicate_transaction_id_is_a_409(self):
        self.make_payment(self.booking(), self.bkash, transaction_id="BK111111")
        res = self.create(self.booking(), method="bkash", transaction_id="bk111111")
        self.assertEqual(res.status_code, 409)


class EndToEndTests(PaymentTestCase):
    def test_full_journey_from_booking_to_verified_payment(self):
        customer = self.client_for(self.alice)
        admin = self.client_for(self.admin)
        start = self.today + timedelta(days=20)
        booking = customer.post("/api/bookings/", {
            "vehicle": self.car.slug, "start_date": start.isoformat(),
            "end_date": (start + timedelta(days=1)).isoformat(), "pickup_location": "Dhaka",
        }, format="json").json()
        self.assertEqual((booking["total_amount"], booking["payment_status"]), (6000.0, "unpaid"))

        payment = customer.post(f"/api/bookings/{booking['reference']}/payments/",
                                {"method": "bkash", "transaction_id": "8N7A6D5EE7", "sender_number": "01711111111"}, format="json").json()
        self.assertEqual(payment["status"], "pending_verification")

        admin.post(f"/api/admin/bookings/{booking['reference']}/status/", {"status": "confirmed"}, format="json")
        listed = admin.get("/api/admin/payments/?status=pending_verification").json()
        self.assertEqual(listed["count"], 1)
        self.assertEqual(admin.post(f"/api/admin/payments/{payment['id']}/verify/", {}, format="json").status_code, 200)

        final = customer.get(f"/api/bookings/{booking['reference']}/").json()
        self.assertEqual((final["status"], final["payment_status"]), ("confirmed", "paid"))
        in_admin = admin.get(f"/api/admin/bookings/{booking['reference']}/").json()
        self.assertEqual(in_admin["payments"][0]["status"], "paid")
