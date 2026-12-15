from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from .models import CustomerProfile, User

PASSWORD = "S3cure-pass!x9"
AJAX = {"HTTP_X_REQUESTED_WITH": "XMLHttpRequest"}
COOKIE = "khaza_refresh"


class AuthTestCase(TestCase):
    def setUp(self):
        cache.clear()  # throttle counters live in the cache; keep tests independent
        self.client = APIClient()

    def payload(self, **overrides):
        data = {
            "email": "Rafiq@Example.com", "full_name": "Abdul Rafiq", "phone": "+880 1712-345678",
            "password": PASSWORD, "password_confirm": PASSWORD, "accepted_terms": True,
        }
        data.update(overrides)
        return data

    def register(self, **overrides):
        return self.client.post("/api/auth/register/", self.payload(**overrides), format="json")

    def login(self, email="rafiq@example.com", password=PASSWORD, client=None):
        return (client or self.client).post("/api/auth/login/", {"email": email, "password": password}, format="json")

    def authed_client(self, email="rafiq@example.com", password=PASSWORD):
        client = APIClient()
        res = self.login(email, password, client=client)
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        return client

    def make_customer(self, email="rafiq@example.com", **extra):
        return User.objects.create_user(email, PASSWORD, full_name="Abdul Rafiq", **extra)

    def make_admin(self, email="boss@example.com"):
        return User.objects.create_superuser(email, PASSWORD, full_name="Boss")


class RegisterTests(AuthTestCase):
    def test_success_returns_tokens_and_httponly_cookie(self):
        res = self.register()
        self.assertEqual(res.status_code, 201)
        self.assertIn("access", res.data)
        self.assertEqual(res.data["user"]["email"], "rafiq@example.com")
        self.assertEqual(res.data["user"]["role"], "customer")
        self.assertTrue(res.cookies[COOKIE]["httponly"])
        self.assertNotIn("refresh", res.data)  # refresh token never appears in the body
        self.assertTrue(CustomerProfile.objects.filter(user__email="rafiq@example.com").exists())

    def test_phone_with_spaces_is_normalised(self):
        self.register()
        self.assertEqual(User.objects.get(email="rafiq@example.com").phone, "+8801712345678")

    def test_cannot_register_as_admin(self):
        res = self.register(role="admin", is_staff=True, is_superuser=True)
        self.assertEqual(res.status_code, 201)
        user = User.objects.get(email="rafiq@example.com")
        self.assertEqual(user.role, "customer")
        self.assertFalse(user.is_staff or user.is_superuser)

    def test_duplicate_email_case_insensitive(self):
        self.register()
        res = self.register(email="RAFIQ@example.COM")
        self.assertEqual(res.status_code, 400)
        self.assertIn("email", res.data)

    def test_weak_password_rejected(self):
        res = self.register(password="12345678", password_confirm="12345678")
        self.assertEqual(res.status_code, 400)
        self.assertIn("password", res.data)

    def test_password_mismatch_rejected(self):
        res = self.register(password_confirm="Different-pass!9")
        self.assertEqual(res.status_code, 400)
        self.assertIn("password_confirm", res.data)

    def test_terms_required(self):
        self.assertEqual(self.register(accepted_terms=False).status_code, 400)

    def test_invalid_phone_rejected(self):
        self.assertEqual(self.register(phone="abc").status_code, 400)

    def test_stale_authorization_header_does_not_break_public_endpoint(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer not-a-real-token")
        self.assertEqual(self.register().status_code, 201)


class LoginTests(AuthTestCase):
    def setUp(self):
        super().setUp()
        self.make_customer()

    def test_success(self):
        res = self.login()
        self.assertEqual(res.status_code, 200)
        self.assertIn("access", res.data)
        self.assertTrue(res.cookies[COOKIE]["httponly"])
        self.assertIsNotNone(User.objects.get(email="rafiq@example.com").last_login)

    def test_email_case_insensitive(self):
        self.assertEqual(self.login(email="RAFIQ@Example.com").status_code, 200)

    def test_wrong_password_and_unknown_email_give_same_response(self):
        wrong = self.login(password="nope-nope-nope")
        unknown = self.login(email="nobody@example.com")
        self.assertEqual(wrong.status_code, 401)
        self.assertEqual(unknown.status_code, 401)
        self.assertEqual(wrong.data, unknown.data)

    def test_inactive_user_cannot_login(self):
        User.objects.filter(email="rafiq@example.com").update(is_active=False)
        self.assertEqual(self.login().status_code, 401)

    def test_login_is_throttled(self):
        codes = [self.login(password="bad-bad-bad").status_code for _ in range(12)]
        self.assertIn(429, codes)


class MeTests(AuthTestCase):
    def setUp(self):
        super().setUp()
        self.make_customer()

    def test_requires_authentication(self):
        self.assertEqual(APIClient().get("/api/auth/me/").status_code, 401)

    def test_get_returns_profile(self):
        res = self.authed_client().get("/api/auth/me/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["email"], "rafiq@example.com")
        self.assertIn("profile", res.data)

    def test_patch_updates_allowed_fields_only(self):
        client = self.authed_client()
        res = client.patch(
            "/api/auth/me/",
            {"full_name": "New Name", "phone": "+880 1999 888777", "profile": {"city": "Dhaka"},
             "role": "admin", "email": "hacker@example.com"},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        user = User.objects.get(pk=res.data["id"])
        self.assertEqual(user.full_name, "New Name")
        self.assertEqual(user.phone, "+8801999888777")
        self.assertEqual(user.profile.city, "Dhaka")
        self.assertEqual(user.role, "customer")
        self.assertEqual(user.email, "rafiq@example.com")

    def test_put_not_allowed(self):
        self.assertEqual(self.authed_client().put("/api/auth/me/", {}, format="json").status_code, 405)

    def test_deactivated_user_with_valid_token_is_rejected(self):
        client = self.authed_client()
        User.objects.filter(email="rafiq@example.com").update(is_active=False)
        self.assertEqual(client.get("/api/auth/me/").status_code, 401)

    def test_admin_me_has_no_profile(self):
        self.make_admin()
        res = self.authed_client("boss@example.com").get("/api/auth/me/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["role"], "admin")
        self.assertIsNone(res.data["profile"])


class RefreshAndLogoutTests(AuthTestCase):
    def setUp(self):
        super().setUp()
        self.make_customer()

    def test_refresh_rotates_and_old_token_is_dead(self):
        old = self.login().cookies[COOKIE].value
        res = self.client.post("/api/auth/refresh/", {}, format="json", **AJAX)
        self.assertEqual(res.status_code, 200)
        self.assertIn("access", res.data)
        new = res.cookies[COOKIE].value
        self.assertNotEqual(old, new)
        replay = APIClient()
        replay.cookies[COOKIE] = old
        self.assertEqual(replay.post("/api/auth/refresh/", {}, format="json", **AJAX).status_code, 401)

    def test_refresh_without_cookie_is_401(self):
        self.assertEqual(APIClient().post("/api/auth/refresh/", {}, format="json", **AJAX).status_code, 401)

    def test_refresh_requires_ajax_header(self):
        self.login()
        self.assertEqual(self.client.post("/api/auth/refresh/", {}, format="json").status_code, 403)

    def test_refresh_with_garbage_cookie_is_401(self):
        client = APIClient()
        client.cookies[COOKIE] = "garbage"
        self.assertEqual(client.post("/api/auth/refresh/", {}, format="json", **AJAX).status_code, 401)

    def test_refresh_for_deactivated_user_is_401(self):
        self.login()
        User.objects.filter(email="rafiq@example.com").update(is_active=False)
        self.assertEqual(self.client.post("/api/auth/refresh/", {}, format="json", **AJAX).status_code, 401)

    def test_logout_blacklists_and_clears_cookie(self):
        old = self.login().cookies[COOKIE].value
        res = self.client.post("/api/auth/logout/", {}, format="json", **AJAX)
        self.assertEqual(res.status_code, 204)
        self.assertEqual(res.cookies[COOKIE].value, "")
        replay = APIClient()
        replay.cookies[COOKIE] = old
        self.assertEqual(replay.post("/api/auth/refresh/", {}, format="json", **AJAX).status_code, 401)

    def test_logout_is_idempotent_without_cookie(self):
        self.assertEqual(APIClient().post("/api/auth/logout/", {}, format="json", **AJAX).status_code, 204)

    def test_logout_requires_ajax_header(self):
        self.login()
        self.assertEqual(self.client.post("/api/auth/logout/", {}, format="json").status_code, 403)


class ChangePasswordTests(AuthTestCase):
    def setUp(self):
        super().setUp()
        self.make_customer()

    def test_wrong_old_password(self):
        res = self.authed_client().post(
            "/api/auth/change-password/", {"old_password": "wrong", "new_password": "N3w-secure-pass!7"}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("old_password", res.data)

    def test_weak_new_password(self):
        res = self.authed_client().post(
            "/api/auth/change-password/", {"old_password": PASSWORD, "new_password": "12345678"}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("new_password", res.data)

    def test_success_switches_password_and_signs_out_other_sessions(self):
        other_session = self.login(client=APIClient()).cookies[COOKIE].value
        res = self.authed_client().post(
            "/api/auth/change-password/", {"old_password": PASSWORD, "new_password": "N3w-secure-pass!7"}, format="json"
        )
        self.assertEqual(res.status_code, 200)
        self.assertIn("access", res.data)
        self.assertEqual(self.login(password=PASSWORD).status_code, 401)
        self.assertEqual(self.login(password="N3w-secure-pass!7").status_code, 200)
        replay = APIClient()
        replay.cookies[COOKIE] = other_session
        self.assertEqual(replay.post("/api/auth/refresh/", {}, format="json", **AJAX).status_code, 401)

    def test_requires_authentication(self):
        res = APIClient().post("/api/auth/change-password/", {}, format="json")
        self.assertEqual(res.status_code, 401)


class AdminCustomerTests(AuthTestCase):
    def setUp(self):
        super().setUp()
        self.admin = self.make_admin()
        self.alice = self.make_customer("alice@example.com", phone="01711111111")
        self.bob = User.objects.create_user("bob@example.com", PASSWORD, full_name="Bob Karim")

    def test_anonymous_gets_401(self):
        self.assertEqual(APIClient().get("/api/admin/customers/").status_code, 401)

    def test_customer_gets_403_everywhere(self):
        client = self.authed_client("alice@example.com")
        self.assertEqual(client.get("/api/admin/customers/").status_code, 403)
        self.assertEqual(client.get(f"/api/admin/customers/{self.bob.pk}/").status_code, 403)
        self.assertEqual(client.patch(f"/api/admin/customers/{self.bob.pk}/", {"is_active": False}, format="json").status_code, 403)

    def test_admin_lists_customers_only(self):
        res = self.authed_client("boss@example.com").get("/api/admin/customers/")
        self.assertEqual(res.status_code, 200)
        emails = {row["email"] for row in res.data["results"]}
        self.assertEqual(emails, {"alice@example.com", "bob@example.com"})
        self.assertEqual(res.data["count"], 2)
        self.assertIn("bookings_count", res.data["results"][0])

    def test_search_and_filter(self):
        client = self.authed_client("boss@example.com")
        self.assertEqual(client.get("/api/admin/customers/?search=karim").data["count"], 1)
        User.objects.filter(pk=self.bob.pk).update(is_active=False)
        self.assertEqual(client.get("/api/admin/customers/?is_active=false").data["count"], 1)

    def test_admin_cannot_view_or_edit_admin_accounts(self):
        client = self.authed_client("boss@example.com")
        self.assertEqual(client.get(f"/api/admin/customers/{self.admin.pk}/").status_code, 404)
        self.assertEqual(client.patch(f"/api/admin/customers/{self.admin.pk}/", {"full_name": "x"}, format="json").status_code, 404)

    def test_deactivating_blocks_login(self):
        client = self.authed_client("boss@example.com")
        res = client.patch(f"/api/admin/customers/{self.bob.pk}/", {"is_active": False}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data["is_active"])
        self.assertEqual(self.login("bob@example.com").status_code, 401)

    def test_admin_cannot_change_email_or_role(self):
        client = self.authed_client("boss@example.com")
        res = client.patch(
            f"/api/admin/customers/{self.bob.pk}/",
            {"email": "x@example.com", "role": "admin", "full_name": "Bob K."}, format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.bob.refresh_from_db()
        self.assertEqual((self.bob.email, self.bob.role, self.bob.full_name), ("bob@example.com", "customer", "Bob K."))
