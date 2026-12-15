from django.core.exceptions import ValidationError
from django.test import TestCase

from .models import ContactInquiry


class ContactInquiryTests(TestCase):
    def test_defaults_to_new(self):
        inquiry = ContactInquiry.objects.create(name="A", phone="01712345678", message="Hello")
        self.assertEqual(inquiry.status, ContactInquiry.Status.NEW)

    def test_invalid_phone_rejected(self):
        inquiry = ContactInquiry(name="A", phone="abc", message="Hello")
        with self.assertRaises(ValidationError):
            inquiry.full_clean()
