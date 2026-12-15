from django.test import TestCase

from .models import CustomerProfile, User


class UserManagerTests(TestCase):
    def test_create_user_defaults_to_customer(self):
        user = User.objects.create_user("Rafiq@Example.COM", "S3cure-pass!", full_name="Rafiq")
        self.assertEqual(user.email, "rafiq@example.com")
        self.assertEqual(user.role, User.Role.CUSTOMER)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)

    def test_password_is_hashed(self):
        user = User.objects.create_user("a@example.com", "S3cure-pass!", full_name="A")
        self.assertNotEqual(user.password, "S3cure-pass!")
        self.assertTrue(user.check_password("S3cure-pass!"))

    def test_create_user_cannot_escalate_via_kwargs(self):
        user = User.objects.create_user(
            "b@example.com", "S3cure-pass!", full_name="B", role="admin", is_staff=True, is_superuser=True
        )
        self.assertEqual(user.role, User.Role.CUSTOMER)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)

    def test_create_superuser_is_admin_and_staff(self):
        admin = User.objects.create_superuser("root@example.com", "S3cure-pass!", full_name="Root")
        self.assertEqual(admin.role, User.Role.ADMIN)
        self.assertTrue(admin.is_staff and admin.is_superuser)

    def test_email_required(self):
        with self.assertRaises(ValueError):
            User.objects.create_user("", "S3cure-pass!", full_name="X")

    def test_customer_can_never_be_staff(self):
        user = User.objects.create_user("c@example.com", "S3cure-pass!", full_name="C")
        user.is_staff = True
        user.save()
        user.refresh_from_db()
        self.assertFalse(user.is_staff)

    def test_duplicate_email_case_insensitive(self):
        from django.db import IntegrityError, transaction

        User.objects.create_user("d@example.com", "S3cure-pass!", full_name="D")
        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.create_user("D@EXAMPLE.com", "S3cure-pass!", full_name="D2")


class ProfileSignalTests(TestCase):
    def test_customer_gets_profile(self):
        user = User.objects.create_user("p@example.com", "S3cure-pass!", full_name="P")
        self.assertTrue(CustomerProfile.objects.filter(user=user).exists())

    def test_admin_gets_no_profile(self):
        admin = User.objects.create_superuser("q@example.com", "S3cure-pass!", full_name="Q")
        self.assertFalse(CustomerProfile.objects.filter(user=admin).exists())
