import uuid
from datetime import date

from django.core.exceptions import ValidationError
from django.core.validators import FileExtensionValidator, MaxValueValidator, MinValueValidator
from django.db import models
from django.utils.text import slugify

from core.models import TimeStampedModel

MAX_IMAGE_BYTES = 5 * 1024 * 1024


def validate_image_size(file):
    if file.size > MAX_IMAGE_BYTES:
        raise ValidationError("Image must be 5 MB or smaller.")


def vehicle_image_path(instance, filename):
    """Server-generated name: user-supplied file names are never used on disk."""
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "jpg"
    return f"vehicles/{instance.vehicle_id}/{uuid.uuid4().hex}.{ext}"


def max_vehicle_year():
    return date.today().year + 1


class Vehicle(TimeStampedModel):
    # Values match the existing frontend types so the UI needs no mapping.
    class Category(models.TextChoices):
        SEDAN = "Sedan", "Sedan"
        SUV = "SUV", "SUV"
        VAN = "Van", "Van"
        PICKUP = "Pickup", "Pickup"
        LUXURY = "Luxury", "Luxury"
        HATCHBACK = "Hatchback", "Hatchback"
        MPV = "MPV", "MPV"
        MINIBUS = "Minibus", "Minibus"
        BUS = "Bus", "Bus"

    class Transmission(models.TextChoices):
        AUTOMATIC = "Automatic", "Automatic"
        MANUAL = "Manual", "Manual"

    class FuelType(models.TextChoices):
        DIESEL = "Diesel", "Diesel"
        PETROL = "Petrol", "Petrol"
        ELECTRIC = "Electric", "Electric"
        HYBRID = "Hybrid", "Hybrid"

    name = models.CharField(max_length=150, help_text="Display name, e.g. 'Toyota Axio'.")
    slug = models.SlugField(max_length=170, unique=True, blank=True)
    brand = models.CharField(max_length=80)
    model = models.CharField(max_length=80)
    group = models.CharField(max_length=80, blank=True, help_text="Marketing group, e.g. 'Economy Sedan'.")
    year = models.PositiveSmallIntegerField(
        null=True, blank=True,
        validators=[MinValueValidator(1980), MaxValueValidator(max_vehicle_year)],
    )
    category = models.CharField(max_length=20, choices=Category.choices)
    transmission = models.CharField(max_length=20, choices=Transmission.choices)
    fuel_type = models.CharField(max_length=20, choices=FuelType.choices)
    seating_capacity = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(100)])
    doors = models.PositiveSmallIntegerField(null=True, blank=True, validators=[MaxValueValidator(10)])
    registration_number = models.CharField(max_length=50, unique=True, null=True, blank=True)
    # NULL means "price on request" (the frontend shows "Contact for price").
    daily_price = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True, validators=[MinValueValidator(0)]
    )
    # NULL means the monthly rate is available on request, matching daily-price behavior.
    monthly_price = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True, validators=[MinValueValidator(0)]
    )
    description = models.TextField(blank=True)
    features = models.JSONField(default=list, blank=True)
    is_available = models.BooleanField(default=True)
    is_featured = models.BooleanField(default=False)
    is_archived = models.BooleanField(default=False)  # soft delete; keeps booking history intact

    class Meta:
        ordering = ["-is_featured", "brand", "model"]
        indexes = [
            models.Index(fields=["category"]),
            models.Index(fields=["is_available", "is_archived"]),
            models.Index(fields=["is_featured"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(daily_price__isnull=True) | models.Q(daily_price__gte=0),
                name="vehicle_daily_price_non_negative",
            ),
            models.CheckConstraint(
                condition=models.Q(monthly_price__isnull=True) | models.Q(monthly_price__gte=0),
                name="vehicle_monthly_price_non_negative",
            ),
        ]

    def save(self, *args, **kwargs):
        if not self.registration_number:
            self.registration_number = None  # several blanks allowed under the unique index
        if not self.slug:
            base = slugify(f"{self.brand}-{self.model}") or "vehicle"
            slug, n = base, 2
            while Vehicle.objects.filter(slug=slug).exclude(pk=self.pk).exists():
                slug, n = f"{base}-{n}", n + 1
            self.slug = slug
        super().save(*args, **kwargs)

    @property
    def is_bookable(self):
        return self.is_available and not self.is_archived

    def __str__(self):
        return self.name


class VehicleImage(TimeStampedModel):
    vehicle = models.ForeignKey(Vehicle, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(
        upload_to=vehicle_image_path,
        validators=[FileExtensionValidator(["jpg", "jpeg", "png", "webp"]), validate_image_size],
    )
    alt_text = models.CharField(max_length=200, blank=True)
    sort_order = models.PositiveIntegerField(default=0)
    is_primary = models.BooleanField(default=False)

    class Meta:
        ordering = ["sort_order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["vehicle"], condition=models.Q(is_primary=True),
                name="vehicleimage_one_primary_per_vehicle",
            ),
        ]

    def __str__(self):
        return f"Image {self.pk} of {self.vehicle_id}"
