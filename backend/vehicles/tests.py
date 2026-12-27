from django.db import IntegrityError, transaction
from django.test import TestCase

from .models import Vehicle, VehicleImage


def make_vehicle(**overrides):
    data = dict(
        name="Toyota Axio", brand="TOYOTA", model="Axio", category=Vehicle.Category.SEDAN,
        transmission=Vehicle.Transmission.AUTOMATIC, fuel_type=Vehicle.FuelType.HYBRID,
        seating_capacity=5,
    )
    data.update(overrides)
    return Vehicle.objects.create(**data)


class VehicleModelTests(TestCase):
    def test_slug_generated_and_unique(self):
        a = make_vehicle()
        b = make_vehicle()
        self.assertEqual(a.slug, "toyota-axio")
        self.assertEqual(b.slug, "toyota-axio-2")

    def test_blank_registration_normalised_to_null_and_repeatable(self):
        a = make_vehicle(registration_number="")
        b = make_vehicle(registration_number="")
        self.assertIsNone(a.registration_number)
        self.assertIsNone(b.registration_number)

    def test_registration_unique_when_set(self):
        make_vehicle(registration_number="DHAKA-METRO-1234")
        with self.assertRaises(IntegrityError), transaction.atomic():
            make_vehicle(registration_number="DHAKA-METRO-1234")

    def test_negative_price_rejected_null_allowed(self):
        self.assertIsNone(make_vehicle().daily_price)
        with self.assertRaises(IntegrityError), transaction.atomic():
            make_vehicle(daily_price=-1)

    def test_monthly_price_is_non_negative_and_nullable(self):
        self.assertIsNone(make_vehicle().monthly_price)
        with self.assertRaises(IntegrityError), transaction.atomic():
            make_vehicle(monthly_price=-1)

    def test_is_bookable(self):
        v = make_vehicle()
        self.assertTrue(v.is_bookable)
        v.is_available = False
        self.assertFalse(v.is_bookable)
        v.is_available, v.is_archived = True, True
        self.assertFalse(v.is_bookable)

    def test_only_one_primary_image(self):
        v = make_vehicle()
        VehicleImage.objects.create(vehicle=v, image="vehicles/x/a.jpg", is_primary=True)
        VehicleImage.objects.create(vehicle=v, image="vehicles/x/b.jpg", is_primary=False)
        with self.assertRaises(IntegrityError), transaction.atomic():
            VehicleImage.objects.create(vehicle=v, image="vehicles/x/c.jpg", is_primary=True)
