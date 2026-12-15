import json
from pathlib import Path

from django.core.files import File
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from vehicles.images import process_uploaded_image
from vehicles.models import Vehicle, VehicleImage

DEFAULT_DATA = Path(__file__).resolve().parents[2] / "seed" / "vehicles.json"


class Command(BaseCommand):
    help = (
        "Import the original website vehicles (and photos) into the database. "
        "Safe to re-run: vehicles that already exist are skipped, so admin edits are never overwritten."
    )

    def add_arguments(self, parser):
        parser.add_argument("--images-dir", required=True,
                            help="Folder that contains 'cars_model/', e.g. ..\\frontend\\src\\assets")
        parser.add_argument("--data", default=str(DEFAULT_DATA), help="Seed JSON (default: bundled file)")

    def find_image(self, images_dir, relative):
        for candidate in (images_dir / relative, images_dir / Path(relative).name):
            if candidate.is_file():
                return candidate
        parts = Path(relative).parts  # also accept --images-dir pointing at cars_model itself
        if len(parts) > 1 and (images_dir / Path(*parts[1:])).is_file():
            return images_dir / Path(*parts[1:])
        return None

    def handle(self, *args, images_dir, data, **options):
        images_dir = Path(images_dir)
        if not images_dir.is_dir():
            raise CommandError(f"--images-dir does not exist: {images_dir}")
        records = json.loads(Path(data).read_text(encoding="utf-8"))

        created = skipped = photos = missing = 0
        for rec in records:
            brand, model = rec["brand"], rec["model"]
            if Vehicle.objects.filter(brand__iexact=brand, model__iexact=model).exists():
                skipped += 1
                self.stdout.write(f"skip   {brand} {model} (already exists)")
                continue
            with transaction.atomic():
                vehicle = Vehicle(
                    name=f"{brand.title()} {model}", brand=brand, model=model, group=rec.get("group", ""),
                    category=rec["category"], transmission=rec["transmission"], fuel_type=rec["fuel_type"],
                    seating_capacity=rec["seating_capacity"], doors=rec.get("doors"),
                    daily_price=rec.get("price") or None,  # 0 in the old site means "price on request"
                    description=rec.get("description", ""), features=rec.get("features", []),
                    is_featured=bool(rec.get("is_featured")), is_available=True,
                )
                vehicle.full_clean(exclude=["slug"])
                vehicle.save()
                has_primary = False
                for position, relative in enumerate(rec.get("images", [])):
                    path = self.find_image(images_dir, relative)
                    if path is None:
                        missing += 1
                        self.stderr.write(f"  missing image: {relative}")
                        continue
                    with open(path, "rb") as handle:
                        processed = process_uploaded_image(File(handle))
                    VehicleImage.objects.create(
                        vehicle=vehicle, image=processed, sort_order=position,
                        alt_text=f"{vehicle.name} photo {position + 1}", is_primary=not has_primary,
                    )
                    has_primary = True  # the first image that exists becomes the primary photo
                    photos += 1
            created += 1
            self.stdout.write(self.style.SUCCESS(f"create {vehicle.name}"))

        self.stdout.write(self.style.SUCCESS(
            f"Done: {created} created, {skipped} skipped, {photos} photos uploaded, {missing} images missing."
        ))
