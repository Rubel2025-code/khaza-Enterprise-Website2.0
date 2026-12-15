import json
from pathlib import Path

from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User

from .management.commands.seed_faqs import DEFAULT_DATA
from .models import FAQ

PASSWORD = "S3cure-pass!x9"


class FAQTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("boss@example.com", PASSWORD, full_name="Boss")
        self.customer = User.objects.create_user("c@example.com", PASSWORD, full_name="C")

    def client_for(self, user=None):
        client = APIClient()
        if user:
            client.force_authenticate(user)
        return client

    def make(self, question="How do I book a car?", answer="Call us.", **kw):
        return FAQ.objects.create(question=question, answer=answer, **kw)

    def public_order(self):
        return [f["question"] for f in APIClient().get("/api/faqs/").json()]


class PublicFAQTests(FAQTestCase):
    def test_only_active_faqs_in_order_without_login(self):
        self.make("Third question?", sort_order=3)
        self.make("First question?", sort_order=1)
        self.make("Hidden question?", sort_order=2, is_active=False)
        self.assertEqual(self.public_order(), ["First question?", "Third question?"])

    def test_public_fields_only_and_stale_token_ok(self):
        self.make()
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION="Bearer garbage")
        res = client.get("/api/faqs/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(set(res.json()[0]), {"id", "question", "answer"})

    def test_empty_list(self):
        self.assertEqual(APIClient().get("/api/faqs/").json(), [])


class AdminFAQTests(FAQTestCase):
    def test_permission_matrix(self):
        faq = self.make()
        for method, url in [("get", "/api/admin/faqs/"), ("post", "/api/admin/faqs/"),
                            ("get", f"/api/admin/faqs/{faq.pk}/"), ("patch", f"/api/admin/faqs/{faq.pk}/"),
                            ("delete", f"/api/admin/faqs/{faq.pk}/"), ("post", "/api/admin/faqs/reorder/")]:
            self.assertEqual(getattr(self.client_for(), method)(url, {}, format="json").status_code, 401, url)
            self.assertEqual(getattr(self.client_for(self.customer), method)(url, {}, format="json").status_code, 403, url)
        self.assertEqual(FAQ.objects.count(), 1)

    def test_create_appends_to_the_end_and_ignores_client_sort_order(self):
        admin = self.client_for(self.admin)
        orders = []
        for i in range(3):
            res = admin.post("/api/admin/faqs/", {"question": f"Question number {i}?", "answer": "Answer.", "sort_order": 99}, format="json")
            self.assertEqual(res.status_code, 201)
            orders.append(res.json()["sort_order"])
        self.assertEqual(orders, [1, 2, 3])
        self.assertEqual(self.public_order(), ["Question number 0?", "Question number 1?", "Question number 2?"])

    def test_list_includes_hidden_and_supports_filter_and_search(self):
        self.make("Is the ambulance available?", "Yes, call us.", sort_order=1)
        self.make("Where are you located?", "Dhaka.", sort_order=2, is_active=False)
        admin = self.client_for(self.admin)
        self.assertEqual(len(admin.get("/api/admin/faqs/").json()), 2)
        self.assertEqual([f["question"] for f in admin.get("/api/admin/faqs/?is_active=false").json()], ["Where are you located?"])
        self.assertEqual(len(admin.get("/api/admin/faqs/?search=ambulance").json()), 1)
        self.assertEqual(len(admin.get("/api/admin/faqs/?search=dhaka").json()), 1)

    def test_edit_hide_and_show(self):
        faq = self.make(sort_order=1)
        admin = self.client_for(self.admin)
        res = admin.patch(f"/api/admin/faqs/{faq.pk}/", {"question": "How can I book a vehicle?", "answer": "Phone or website.", "sort_order": 50}, format="json")
        self.assertEqual(res.status_code, 200)
        faq.refresh_from_db()
        self.assertEqual((faq.question, faq.answer, faq.sort_order), ("How can I book a vehicle?", "Phone or website.", 1))
        admin.patch(f"/api/admin/faqs/{faq.pk}/", {"is_active": False}, format="json")
        self.assertEqual(self.public_order(), [])
        admin.patch(f"/api/admin/faqs/{faq.pk}/", {"is_active": True}, format="json")
        self.assertEqual(self.public_order(), ["How can I book a vehicle?"])

    def test_delete(self):
        faq = self.make()
        admin = self.client_for(self.admin)
        self.assertEqual(admin.delete(f"/api/admin/faqs/{faq.pk}/").status_code, 204)
        self.assertEqual(self.public_order(), [])
        self.assertEqual(admin.get(f"/api/admin/faqs/{faq.pk}/").status_code, 404)

    def test_validation(self):
        admin = self.client_for(self.admin)
        bad = [
            {"question": "Hi", "answer": "Fine."}, {"question": "A valid question?", "answer": ""},
            {"question": "A valid question?"}, {"question": "q" * 301, "answer": "Fine."},
            {"question": "A valid question?", "answer": "a" * 5001}, {"answer": "No question."},
        ]
        for body in bad:
            self.assertEqual(admin.post("/api/admin/faqs/", body, format="json").status_code, 400, body)
        self.assertEqual(FAQ.objects.count(), 0)

    def test_html_in_text_is_stored_as_plain_text_not_interpreted(self):
        res = self.client_for(self.admin).post(
            "/api/admin/faqs/", {"question": "Is <b>this</b> safe?", "answer": "<script>alert(1)</script>"}, format="json")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(FAQ.objects.get().answer, "<script>alert(1)</script>")  # rendered as text by the React site

    def test_reorder_changes_the_public_order_including_hidden_faqs(self):
        a = self.make("First question?", sort_order=1)
        b = self.make("Second question?", sort_order=2, is_active=False)
        c = self.make("Third question?", sort_order=3)
        res = self.client_for(self.admin).post("/api/admin/faqs/reorder/", {"ids": [c.pk, b.pk, a.pk]}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual([f["id"] for f in res.json()], [c.pk, b.pk, a.pk])
        self.assertEqual([f["sort_order"] for f in res.json()], [1, 2, 3])
        self.assertEqual(self.public_order(), ["Third question?", "First question?"])  # hidden one still hidden

    def test_reorder_requires_the_exact_set_of_ids_and_changes_nothing_otherwise(self):
        a, b = self.make("First question?", sort_order=1), self.make("Second question?", sort_order=2)
        admin = self.client_for(self.admin)
        for bad in ([a.pk], [a.pk, a.pk, b.pk], [a.pk, b.pk, 999999], [], "nope"):
            res = admin.post("/api/admin/faqs/reorder/", {"ids": bad}, format="json")
            self.assertEqual(res.status_code, 400, bad)
        self.assertEqual(self.public_order(), ["First question?", "Second question?"])

    def test_new_faq_after_reorder_goes_last(self):
        a, b = self.make("First question?", sort_order=1), self.make("Second question?", sort_order=2)
        admin = self.client_for(self.admin)
        admin.post("/api/admin/faqs/reorder/", {"ids": [b.pk, a.pk]}, format="json")
        admin.post("/api/admin/faqs/", {"question": "Brand new question?", "answer": "New."}, format="json")
        self.assertEqual(self.public_order(), ["Second question?", "First question?", "Brand new question?"])


class SeedFAQTests(FAQTestCase):
    def test_bundled_seed_is_valid_for_the_admin_rules(self):
        items = json.loads(Path(DEFAULT_DATA).read_text(encoding="utf-8"))
        self.assertEqual(len(items), 12)
        for item in items:
            self.assertTrue(5 <= len(item["question"]) <= 300, item["question"])
            self.assertTrue(0 < len(item["answer"]) <= 5000, item["question"])

    def test_seed_creates_all_in_original_order(self):
        call_command("seed_faqs", verbosity=0)
        items = json.loads(Path(DEFAULT_DATA).read_text(encoding="utf-8"))
        self.assertEqual(self.public_order(), [i["question"] for i in items])

    def test_seed_is_idempotent_and_keeps_admin_edits(self):
        call_command("seed_faqs", verbosity=0)
        first = FAQ.objects.order_by("sort_order").first()
        FAQ.objects.filter(pk=first.pk).update(answer="Edited by the administrator", is_active=False)
        call_command("seed_faqs", verbosity=0)
        self.assertEqual(FAQ.objects.count(), 12)
        first.refresh_from_db()
        self.assertEqual((first.answer, first.is_active), ("Edited by the administrator", False))

    def test_seed_appends_after_existing_faqs(self):
        self.make("My own question here?", sort_order=1)
        call_command("seed_faqs", verbosity=0)
        self.assertEqual(self.public_order()[0], "My own question here?")
        self.assertEqual(FAQ.objects.count(), 13)
