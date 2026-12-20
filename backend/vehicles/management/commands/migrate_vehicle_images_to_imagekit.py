"""Safely migrate existing VehicleImage files to ImageKit without changing row IDs.

The command preflights every local file, uploads and HTTP-verifies every asset, and
only then updates the existing VehicleImage.image values in one DB transaction.
If an upload fails, no database image paths are changed. Re-running is safe because
uploads use the same ImageKit folder/name with overwrite enabled.
"""
from pathlib import Path
from urllib.request import Request, urlopen

from django.conf import settings
from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from vehicles.models import VehicleImage


class Command(BaseCommand):
    help = "Safely migrate existing local vehicle photos to ImageKit."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true", help="Check records and local files without uploading or changing the DB.")

    def handle(self, *args, **options):
        if not settings.IMAGEKIT_PRIVATE_KEY or not settings.IMAGEKIT_URL_ENDPOINT:
            raise CommandError("Set IMAGEKIT_PRIVATE_KEY and IMAGEKIT_URL_ENDPOINT first.")

        records = list(VehicleImage.objects.order_by("id"))
        pending = [obj for obj in records if not obj.image.name.startswith("imagekit:")]
        already = len(records) - len(pending)
        self.stdout.write(f"Vehicle image rows: {len(records)}; already on ImageKit: {already}; to migrate: {len(pending)}")

        missing = []
        for obj in pending:
            path = Path(settings.MEDIA_ROOT) / obj.image.name
            if not path.is_file():
                missing.append((obj.pk, obj.image.name))
        if missing:
            for pk, name in missing:
                self.stderr.write(self.style.ERROR(f"Missing local source for image row {pk}: {name}"))
            raise CommandError(f"Preflight stopped: {len(missing)} source files are missing. No database rows were changed.")

        if options["dry_run"]:
            self.stdout.write(self.style.SUCCESS(f"Dry run passed: all {len(pending)} pending source files exist. No uploads or DB changes made."))
            return

        updates = []
        for index, obj in enumerate(pending, start=1):
            local_path = Path(settings.MEDIA_ROOT) / obj.image.name
            try:
                with local_path.open("rb") as handle:
                    stored_name = default_storage.save(obj.image.name, handle)
                public_url = default_storage.url(stored_name)
                request = Request(public_url, headers={"User-Agent": "Khaza-ImageKit-Migration/1.0"})
                with urlopen(request, timeout=40) as response:
                    content_type = response.headers.get("Content-Type", "").lower()
                    response.read(32)
                    if response.status != 200 or not content_type.startswith("image/"):
                        raise RuntimeError(f"ImageKit verification failed: HTTP {response.status}, Content-Type={content_type!r}")
                obj.image.name = stored_name
                updates.append(obj)
                self.stdout.write(f"[{index}/{len(pending)}] Verified image row {obj.pk}: {public_url}")
            except Exception as exc:
                raise CommandError(
                    f"Stopped at image row {obj.pk} ({obj.image.name}): {exc}. "
                    "No database image paths have been changed. Re-run after fixing the issue; already-uploaded files are safely overwritten."
                ) from exc

        if updates:
            with transaction.atomic():
                VehicleImage.objects.bulk_update(updates, ["image"], batch_size=100)

        self.stdout.write(self.style.SUCCESS(
            f"Migration complete. Existing image rows updated: {len(updates)}; already migrated: {already}. "
            "Vehicle records, image row IDs, ordering, and booking data were not changed."
        ))
