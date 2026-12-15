import json
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db.models import Max

from faqs.models import FAQ

DEFAULT_DATA = Path(__file__).resolve().parents[2] / "seed" / "faqs.json"


class Command(BaseCommand):
    help = (
        "Import the FAQs from the original website. Safe to re-run: a question that already exists "
        "(ignoring case) is skipped, so administrator edits are never overwritten."
    )

    def add_arguments(self, parser):
        parser.add_argument("--data", default=str(DEFAULT_DATA), help="Seed JSON (default: bundled file)")

    def handle(self, *args, data, **options):
        items = json.loads(Path(data).read_text(encoding="utf-8"))
        position = FAQ.objects.aggregate(m=Max("sort_order"))["m"] or 0
        created = skipped = 0
        for item in items:
            if FAQ.objects.filter(question__iexact=item["question"]).exists():
                skipped += 1
                continue
            position += 1
            FAQ.objects.create(question=item["question"], answer=item["answer"], sort_order=position, is_active=True)
            created += 1
        self.stdout.write(self.style.SUCCESS(f"Done: {created} created, {skipped} skipped."))
