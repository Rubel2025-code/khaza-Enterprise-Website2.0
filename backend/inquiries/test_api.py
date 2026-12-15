from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User

from .models import ContactInquiry

PASSWORD = "S3cure-pass!x9"
VALID = {
    "name": "Rahim Uddin", "phone": "+880 1712-345678", "email": "rahim@example.com",
    "message": "I need a car for my wedding next month.",
}


class InquiryTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("boss@example.com", PASSWORD, full_name="Boss")
        self.customer = User.objects.create_user("c@example.com", PASSWORD, full_name="C")

    def client_for(self, user=None):
        client = APIClient()
        if user:
            client.force_authenticate(user)
        return client

    def send(self, **overrides):
        return APIClient().post("/api/contact/", {**VALID, **overrides}, format="json")

    def make(self, **kw):
        data = dict(name="Visitor", phone="01711111111", message="Hello, I have a question.")
        data.update(kw)
        return ContactInquiry.objects.create(**data)


class PublicContactTests(InquiryTestCase):
    def test_valid_submission_is_stored_and_normalised(self):
        res = self.send()
        self.assertEqual(res.status_code, 201)
        self.assertEqual(set(res.json()), {"detail"})  # nothing about stored data is echoed back
        inquiry = ContactInquiry.objects.get()
        self.assertEqual((inquiry.name, inquiry.phone, inquiry.email, inquiry.status),
                         ("Rahim Uddin", "+8801712345678", "rahim@example.com", "new"))

    def test_email_is_optional(self):
        self.assertEqual(self.send(email="").status_code, 201)
        body = {k: v for k, v in VALID.items() if k != "email"} | {"phone": "01811111111"}  # different person
        self.assertEqual(APIClient().post("/api/contact/", body, format="json").status_code, 201)
        self.assertEqual(ContactInquiry.objects.filter(email="").count(), 2)

    def test_invalid_input_rejected(self):
        cases = {
            "no name": {"name": ""}, "short name": {"name": "A"}, "no phone": {"phone": ""},
            "bad phone": {"phone": "call me"}, "short phone": {"phone": "12345"},
            "bad email": {"email": "not-an-email"}, "no message": {"message": ""},
            "short message": {"message": "Hi"}, "long message": {"message": "x" * 3001},
            "long name": {"name": "n" * 151},
        }
        for label, override in cases.items():
            cache.clear()  # keep the rate limiter out of this test
            self.assertEqual(self.send(**override).status_code, 400, label)
        self.assertEqual(ContactInquiry.objects.count(), 0)

    def test_visitor_cannot_set_server_controlled_fields(self):
        self.send(status="resolved", admin_note="hacked", id=999, created_at="2000-01-01T00:00:00Z")
        inquiry = ContactInquiry.objects.get()
        self.assertEqual((inquiry.status, inquiry.admin_note), ("new", ""))
        self.assertNotEqual(inquiry.id, 999)
        self.assertGreater(inquiry.created_at.year, 2020)

    def test_honeypot_looks_successful_but_stores_nothing(self):
        res = self.send(website="http://spam.example")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(ContactInquiry.objects.count(), 0)

    def test_double_submit_is_stored_once(self):
        self.assertEqual(self.send().status_code, 201)
        self.assertEqual(self.send().status_code, 201)
        self.assertEqual(ContactInquiry.objects.count(), 1)

    def test_same_message_much_later_is_a_new_inquiry(self):
        self.send()
        ContactInquiry.objects.update(created_at=timezone.now() - timedelta(minutes=11))
        self.send()
        self.assertEqual(ContactInquiry.objects.count(), 2)

    def test_different_people_sending_the_same_text_are_both_stored(self):
        self.send()
        self.send(phone="01899999999")
        self.assertEqual(ContactInquiry.objects.count(), 2)

    def test_works_with_a_stale_token_and_for_logged_in_users(self):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION="Bearer expired-garbage")
        self.assertEqual(client.post("/api/contact/", VALID, format="json").status_code, 201)
        self.assertEqual(self.client_for(self.customer).post("/api/contact/", {**VALID, "name": "Other"}, format="json").status_code, 201)

    def test_only_post_is_allowed(self):
        self.assertEqual(APIClient().get("/api/contact/").status_code, 405)

    def test_form_is_throttled(self):
        codes = [APIClient().post("/api/contact/", {}, format="json").status_code for _ in range(12)]
        self.assertIn(429, codes)


class AdminInboxTests(InquiryTestCase):
    def test_permission_matrix(self):
        item = self.make()
        for method, url in [("get", "/api/admin/inquiries/"), ("get", f"/api/admin/inquiries/{item.pk}/"),
                            ("patch", f"/api/admin/inquiries/{item.pk}/"), ("delete", f"/api/admin/inquiries/{item.pk}/")]:
            self.assertEqual(getattr(self.client_for(), method)(url, {}, format="json").status_code, 401, url)
            self.assertEqual(getattr(self.client_for(self.customer), method)(url, {}, format="json").status_code, 403, url)
        self.assertTrue(ContactInquiry.objects.filter(pk=item.pk).exists())

    def test_list_newest_first_with_pagination(self):
        old = self.make(name="Old")
        ContactInquiry.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=2))
        new = self.make(name="New")
        res = self.client_for(self.admin).get("/api/admin/inquiries/").json()
        self.assertEqual((res["count"], [r["name"] for r in res["results"]]), (2, ["New", "Old"]))
        self.assertEqual(set(res["results"][0]), {"id", "name", "phone", "email", "message", "status", "admin_note",
                                                  "created_at", "updated_at"})
        self.assertEqual(res["results"][0]["id"], new.id)

    def test_filters_search_and_ordering(self):
        a = self.make(name="Alice", phone="01711111111", email="alice@example.com", message="Wedding transport please")
        b = self.make(name="Bob", phone="01822222222", message="Airport pickup", status="resolved")
        c = self.make(name="Cara", phone="01933333333", message="Monthly corporate rental", status="archived")
        client = self.client_for(self.admin)
        get = lambda q="": {r["id"] for r in client.get(f"/api/admin/inquiries/?{q}").json()["results"]}
        self.assertEqual(get(), {a.id, b.id, c.id})
        self.assertEqual(get("status=new"), {a.id})
        self.assertEqual(get("status=resolved&status=archived"), {b.id, c.id})
        self.assertEqual(get("search=wedding"), {a.id})
        self.assertEqual(get("search=01822222222"), {b.id})
        self.assertEqual(get("search=alice@"), {a.id})
        self.assertEqual(get("search=corporate"), {c.id})
        today = timezone.localdate()
        self.assertEqual(get(f"created_from={today}"), {a.id, b.id, c.id})
        self.assertEqual(get(f"created_to={today - timedelta(days=1)}"), set())
        first = client.get("/api/admin/inquiries/?ordering=created_at").json()["results"][0]["id"]
        self.assertEqual(first, a.id)

    def test_patch_changes_only_status_and_note(self):
        item = self.make()
        res = self.client_for(self.admin).patch(
            f"/api/admin/inquiries/{item.pk}/",
            {"status": "in_progress", "admin_note": "Called back, will send a quote",
             "name": "Hacker", "phone": "0000000000", "message": "edited", "email": "x@y.z"}, format="json")
        self.assertEqual(res.status_code, 200)
        item.refresh_from_db()
        self.assertEqual((item.status, item.admin_note), ("in_progress", "Called back, will send a quote"))
        self.assertEqual((item.name, item.phone, item.message, item.email), ("Visitor", "01711111111", "Hello, I have a question.", ""))

    def test_invalid_status_and_put_are_rejected(self):
        item = self.make()
        admin = self.client_for(self.admin)
        self.assertEqual(admin.patch(f"/api/admin/inquiries/{item.pk}/", {"status": "bogus"}, format="json").status_code, 400)
        self.assertEqual(admin.put(f"/api/admin/inquiries/{item.pk}/", {}, format="json").status_code, 405)
        self.assertEqual(admin.post("/api/admin/inquiries/", {}, format="json").status_code, 405)

    def test_delete_and_unknown_id(self):
        item = self.make()
        admin = self.client_for(self.admin)
        self.assertEqual(admin.delete(f"/api/admin/inquiries/{item.pk}/").status_code, 204)
        self.assertFalse(ContactInquiry.objects.exists())
        self.assertEqual(admin.get("/api/admin/inquiries/999999/").status_code, 404)

    def test_full_journey_updates_the_dashboard_counter(self):
        admin = self.client_for(self.admin)
        new_count = lambda: admin.get("/api/admin/dashboard/").json()["inquiries"]["new"]
        self.assertEqual(new_count(), 0)
        self.send()
        self.assertEqual(new_count(), 1)
        inquiry = admin.get("/api/admin/inquiries/?status=new").json()["results"][0]
        self.assertEqual(inquiry["message"], VALID["message"])
        admin.patch(f"/api/admin/inquiries/{inquiry['id']}/", {"status": "resolved"}, format="json")
        self.assertEqual(new_count(), 0)
