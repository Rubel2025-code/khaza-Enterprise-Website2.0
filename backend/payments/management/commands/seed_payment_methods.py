from django.core.management.base import BaseCommand

from payments.models import PaymentMethodConfig

METHODS = [
    # code, display name, kind, instructions, active from the start?
    ("cash", "Cash", "cash",
     "Pay the full amount in cash when you pick up the vehicle, or at our office. "
     "Your payment is marked as paid once we confirm that we received it.", True),
    ("bkash", "bKash", "manual",
     "Send the amount to our bKash number, then enter the transaction ID (TrxID) here.", False),
    ("nagad", "Nagad", "manual",
     "Send the amount to our Nagad number, then enter the transaction ID here.", False),
    ("bank-transfer", "Bank Transfer", "manual",
     "Transfer the amount to our bank account, then enter the transfer reference here.", False),
]


class Command(BaseCommand):
    help = (
        "Create the standard payment methods (cash, bKash, Nagad, bank transfer). Safe to re-run: existing "
        "methods are never changed. The manual methods start INACTIVE until you add your receiving numbers."
    )

    def handle(self, *args, **options):
        for order, (code, name, kind, instructions, active) in enumerate(METHODS):
            _, created = PaymentMethodConfig.objects.get_or_create(
                code=code,
                defaults=dict(display_name=name, kind=kind, instructions=instructions, is_active=active, sort_order=order),
            )
            self.stdout.write(f"{'create' if created else 'skip  '} {name}")
        self.stdout.write(self.style.WARNING(
            "bKash, Nagad and Bank Transfer are inactive. In the admin dashboard (or Django admin) add your "
            "receiving number and instructions, then activate them."
        ))
