from django.core.management import call_command
from django.test import TestCase

from .models import PaymentMethodConfig


class SeedPaymentMethodsTests(TestCase):
    def run_seed(self):
        call_command("seed_payment_methods", verbosity=0)

    def test_creates_cash_active_and_manual_methods_inactive(self):
        self.run_seed()
        methods = {m.code: m for m in PaymentMethodConfig.objects.all()}
        self.assertEqual(set(methods), {"cash", "bkash", "nagad", "bank-transfer"})
        self.assertTrue(methods["cash"].is_active)
        for code in ("bkash", "nagad", "bank-transfer"):
            self.assertFalse(methods[code].is_active, code)  # never shown until a number is configured
            self.assertEqual(methods[code].account_number, "")

    def test_rerun_never_overwrites_admin_changes(self):
        self.run_seed()
        PaymentMethodConfig.objects.filter(code="bkash").update(account_number="01700000000", is_active=True)
        self.run_seed()
        bkash = PaymentMethodConfig.objects.get(code="bkash")
        self.assertEqual((bkash.account_number, bkash.is_active), ("01700000000", True))
        self.assertEqual(PaymentMethodConfig.objects.count(), 4)
