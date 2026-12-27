import io
import json
import tempfile
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from accounts.models import User
from bookings.models import Booking

from .models import Vehicle, VehicleImage
from .tests import make_vehicle

PASSWORD = "S3cure-pass!x9"


def image_bytes(size=(40, 30), mode="RGB", color="red", fmt="PNG"):
    buffer = io.BytesIO()
    Image.new(mode, size, color).save(buffer, fmt)
    return buffer.getvalue()


def upload(name="car.png", data=None, content_type="image/png"):
    return SimpleUploadedFile(name, data if data is not None else image_bytes(), content_type)


class ApiTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.admin = User.objects.create_superuser("boss@example.com", PASSWORD, full_name="Boss")
        self.customer = User.objects.create_user("c@example.com", PASSWORD, full_name="Customer")
        self.base = timezone.localdate() + timedelta(days=30)

    def as_admin(self):
        client = APIClient()
        client.force_authenticate(self.admin)
        return client

    def as_customer(self):
        client = APIClient()
        client.force_authenticate(self.customer)
        return client

    def book(self, vehicle, start_offset, end_offset, status=Booking.Status.CONFIRMED):
        return Booking.objects.create(
            customer=self.customer, vehicle=vehicle, status=status,
            start_date=self.base + timedelta(days=start_offset), end_date=self.base + timedelta(days=end_offset),
        )

    def rng(self, start_offset, end_offset):
        return {
            "start_date": (self.base + timedelta(days=start_offset)).isoformat(),
            "end_date": (self.base + timedelta(days=end_offset)).isoformat(),
        }


class PublicListTests(ApiTestCase):
    def names(self, response):
        return [row["name"] for row in response.data["results"]]

    def test_hides_archived_but_shows_unavailable(self):
        make_vehicle(name="Visible")
        make_vehicle(name="Busy", brand="B", model="B", is_available=False)
        make_vehicle(name="Gone", brand="C", model="C", is_archived=True)
        res = self.client.get("/api/vehicles/")
        self.assertEqual(res.status_code, 200)
        self.assertCountEqual(self.names(res), ["Visible", "Busy"])

    def test_public_fields_only(self):
        make_vehicle(registration_number="DHAKA-1", daily_price=Decimal("3500.00"), description="secret-ish")
        row = self.client.get("/api/vehicles/").json()["results"][0]
        self.assertNotIn("registration_number", row)
        self.assertNotIn("description", row)  # description/features only on the detail endpoint
        self.assertEqual(row["daily_price"], 3500.0)  # a number, not a string
        self.assertIn("monthly_price", row)
        self.assertIsInstance(row["images"], list)

    def test_price_on_request_is_null(self):
        make_vehicle()
        self.assertIsNone(self.client.get("/api/vehicles/").json()["results"][0]["daily_price"])

    def test_filters(self):
        make_vehicle(name="Sedan A", brand="TOYOTA", model="A", category="Sedan", fuel_type="Hybrid",
                     seating_capacity=5, daily_price=3000, is_featured=True)
        make_vehicle(name="Van B", brand="HONDA", model="B", category="Van", fuel_type="Petrol",
                     transmission="Manual", seating_capacity=10, daily_price=6000)
        make_vehicle(name="Bus C", brand="X", model="C", category="Bus", fuel_type="Diesel",
                     seating_capacity=40)
        get = lambda q: self.names(self.client.get(f"/api/vehicles/?{q}"))
        self.assertEqual(get("category=Van"), ["Van B"])
        self.assertCountEqual(get("category=Van&category=Bus"), ["Van B", "Bus C"])
        self.assertEqual(get("fuel_type=Hybrid"), ["Sedan A"])
        self.assertEqual(get("transmission=Manual"), ["Van B"])
        self.assertEqual(get("brand=honda"), ["Van B"])
        self.assertCountEqual(get("seats_min=10"), ["Van B", "Bus C"])
        self.assertEqual(get("seats_max=5"), ["Sedan A"])
        self.assertEqual(get("price_min=5000"), ["Van B"])
        self.assertEqual(get("price_max=3500"), ["Sedan A"])
        self.assertEqual(get("is_featured=true"), ["Sedan A"])

    def test_invalid_filter_value_is_400(self):
        self.assertEqual(self.client.get("/api/vehicles/?category=Spaceship").status_code, 400)

    def test_search(self):
        make_vehicle(name="Toyota Axio", brand="TOYOTA", model="Axio", description="compact hybrid sedan")
        make_vehicle(name="Honda CR-V", brand="HONDA", model="CR-V", description="family suv")
        self.assertEqual(self.names(self.client.get("/api/vehicles/?search=axio")), ["Toyota Axio"])
        self.assertEqual(self.names(self.client.get("/api/vehicles/?search=family")), ["Honda CR-V"])

    def test_ordering(self):
        make_vehicle(name="Small", brand="A", model="A", seating_capacity=4)
        make_vehicle(name="Large", brand="B", model="B", seating_capacity=40)
        self.assertEqual(self.names(self.client.get("/api/vehicles/?ordering=-seating_capacity"))[0], "Large")

    def test_pagination_and_page_size(self):
        for i in range(15):
            make_vehicle(name=f"Car {i}", brand=f"B{i}", model=f"M{i}")
        first = self.client.get("/api/vehicles/").data
        self.assertEqual((first["count"], len(first["results"])), (15, 12))
        self.assertEqual(len(self.client.get("/api/vehicles/?page_size=100").data["results"]), 15)

    def test_no_n_plus_one_queries(self):
        def add_vehicles(start, stop):
            for i in range(start, stop):
                vehicle = make_vehicle(name=f"Car {i}", brand=f"B{i}", model=f"M{i}")
                for n in range(2):
                    VehicleImage.objects.create(vehicle=vehicle, image=f"vehicles/{i}/{n}.jpg", sort_order=n)

        def count_queries():
            with CaptureQueriesContext(connection) as ctx:
                self.assertEqual(self.client.get("/api/vehicles/").status_code, 200)
            return len(ctx)

        add_vehicles(0, 2)
        few = count_queries()
        add_vehicles(2, 10)
        many = count_queries()
        self.assertEqual(few, many)  # constant, however many vehicles are listed
        self.assertLessEqual(many, 6)

    def test_primary_image_comes_first(self):
        vehicle = make_vehicle()
        VehicleImage.objects.create(vehicle=vehicle, image="vehicles/1/a.jpg", sort_order=0)
        VehicleImage.objects.create(vehicle=vehicle, image="vehicles/1/b.jpg", sort_order=1, is_primary=True)
        images = self.client.get("/api/vehicles/").data["results"][0]["images"]
        self.assertTrue(images[0]["is_primary"])

    def test_stale_token_does_not_break_browsing(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer expired-or-garbage")
        self.assertEqual(self.client.get("/api/vehicles/").status_code, 200)


class AvailabilityFilterTests(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.car = make_vehicle(name="Busy Car", brand="A", model="A")
        self.other = make_vehicle(name="Free Car", brand="B", model="B")

    def names(self, **params):
        res = self.client.get("/api/vehicles/", params)
        self.assertEqual(res.status_code, 200)
        return [row["name"] for row in res.data["results"]]

    def test_confirmed_booking_excludes_vehicle(self):
        self.book(self.car, 5, 8)
        self.assertEqual(self.names(**self.rng(7, 10)), ["Free Car"])

    def test_edge_day_overlap_excludes(self):
        self.book(self.car, 5, 8)
        self.assertEqual(self.names(**self.rng(8, 9)), ["Free Car"])

    def test_adjacent_range_is_free(self):
        self.book(self.car, 5, 8)
        self.assertCountEqual(self.names(**self.rng(9, 10)), ["Busy Car", "Free Car"])

    def test_pending_and_cancelled_do_not_block(self):
        self.book(self.car, 5, 8, status=Booking.Status.PENDING)
        self.book(self.car, 5, 8, status=Booking.Status.CANCELLED)
        self.assertCountEqual(self.names(**self.rng(5, 8)), ["Busy Car", "Free Car"])

    def test_unavailable_flag_excludes(self):
        Vehicle.objects.filter(pk=self.car.pk).update(is_available=False)
        self.assertEqual(self.names(**self.rng(5, 8)), ["Free Car"])

    def test_requires_both_dates(self):
        self.assertEqual(self.client.get("/api/vehicles/", {"start_date": self.base.isoformat()}).status_code, 400)

    def test_end_before_start_and_past_start_rejected(self):
        self.assertEqual(self.client.get("/api/vehicles/", self.rng(8, 5)).status_code, 400)
        yesterday = (timezone.localdate() - timedelta(days=1)).isoformat()
        res = self.client.get("/api/vehicles/", {"start_date": yesterday, "end_date": self.base.isoformat()})
        self.assertEqual(res.status_code, 400)


class PublicDetailAndAvailabilityTests(ApiTestCase):

    def test_detail_has_description_and_features(self):
        make_vehicle(description="Nice car", features=["AC", "USB"], registration_number="DHAKA-9")
        data = self.client.get("/api/vehicles/toyota-axio/").json()
        self.assertEqual(data["description"], "Nice car")
        self.assertEqual(data["features"], ["AC", "USB"])
        self.assertNotIn("registration_number", data)

    def test_archived_and_unknown_are_404(self):
        make_vehicle(is_archived=True)
        self.assertEqual(self.client.get("/api/vehicles/toyota-axio/").status_code, 404)
        self.assertEqual(self.client.get("/api/vehicles/nope/").status_code, 404)

    def test_availability_lists_only_confirmed_future_ranges_without_customer_data(self):
        car = make_vehicle()
        self.book(car, 5, 8)
        self.book(car, 20, 22, status=Booking.Status.PENDING)
        Booking.objects.create(
            customer=self.customer, vehicle=car, status="confirmed",
            start_date=timezone.localdate() - timedelta(days=10), end_date=timezone.localdate() - timedelta(days=8),
        )
        data = self.client.get(f"/api/vehicles/{car.slug}/availability/").json()
        self.assertEqual(len(data["booked_ranges"]), 1)
        self.assertEqual(set(data["booked_ranges"][0]), {"start_date", "end_date"})
        self.assertIsNone(data["requested"])
        self.assertNotIn("c@example.com", json.dumps(data))

    def test_availability_range_check(self):
        car = make_vehicle()
        self.book(car, 5, 8)
        url = f"/api/vehicles/{car.slug}/availability/"
        self.assertFalse(self.client.get(url, self.rng(7, 9)).json()["requested"]["available"])
        self.assertTrue(self.client.get(url, self.rng(9, 11)).json()["requested"]["available"])

    def test_availability_false_when_vehicle_flagged_unavailable(self):
        car = make_vehicle(is_available=False)
        res = self.client.get(f"/api/vehicles/{car.slug}/availability/", self.rng(1, 2)).json()
        self.assertFalse(res["requested"]["available"])

    def test_availability_validation_and_404(self):
        car = make_vehicle()
        self.assertEqual(
            self.client.get(f"/api/vehicles/{car.slug}/availability/", {"start_date": self.base.isoformat()}).status_code, 400
        )
        self.assertEqual(self.client.get("/api/vehicles/nope/availability/").status_code, 404)


class AdminVehicleTests(ApiTestCase):
    payload = {
        "name": "Toyota Premio", "brand": "TOYOTA", "model": "Premio", "category": "Sedan",
        "transmission": "Automatic", "fuel_type": "Hybrid", "seating_capacity": 5,
    }

    def test_permission_matrix(self):
        car = make_vehicle()
        endpoints = [
            ("get", "/api/admin/vehicles/"), ("post", "/api/admin/vehicles/"),
            ("get", f"/api/admin/vehicles/{car.pk}/"), ("patch", f"/api/admin/vehicles/{car.pk}/"),
            ("delete", f"/api/admin/vehicles/{car.pk}/"), ("post", f"/api/admin/vehicles/{car.pk}/restore/"),
            ("get", f"/api/admin/vehicles/{car.pk}/images/"), ("post", f"/api/admin/vehicles/{car.pk}/images/"),
        ]
        for method, url in endpoints:
            self.assertEqual(getattr(APIClient(), method)(url, {}, format="json").status_code, 401, (method, url))
            self.assertEqual(getattr(self.as_customer(), method)(url, {}, format="json").status_code, 403, (method, url))

    def test_create(self):
        res = self.as_admin().post(
            "/api/admin/vehicles/",
            {**self.payload, "daily_price": "4500.50", "monthly_price": "45000.00"},
            format="json",
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["slug"], "toyota-premio")
        self.assertEqual(res.data["images"], [])
        self.assertFalse(res.data["is_archived"])
        created = Vehicle.objects.get()
        self.assertEqual(created.daily_price, Decimal("4500.50"))
        self.assertEqual(created.monthly_price, Decimal("45000.00"))

    def test_create_with_null_price_and_features(self):
        res = self.as_admin().post(
            "/api/admin/vehicles/", {**self.payload, "daily_price": None, "features": ["AC", "USB"]}, format="json"
        )
        self.assertEqual(res.status_code, 201)
        self.assertIsNone(res.data["daily_price"])
        self.assertIsNone(res.data["monthly_price"])
        self.assertEqual(res.data["features"], ["AC", "USB"])

    def test_invalid_input_rejected(self):
        admin = self.as_admin()
        bad = [
            {**self.payload, "category": "Spaceship"},
            {**self.payload, "daily_price": "-5"},
            {**self.payload, "monthly_price": "-5"},
            {**self.payload, "seating_capacity": 0},
            {**self.payload, "year": 1900},
            {**self.payload, "features": "not-a-list"},
            {**self.payload, "features": ["x" * 101]},
            {**self.payload, "name": ""},
        ]
        for body in bad:
            self.assertEqual(admin.post("/api/admin/vehicles/", body, format="json").status_code, 400, body)
        self.assertEqual(Vehicle.objects.count(), 0)

    def test_registration_number_normalised_and_unique(self):
        admin = self.as_admin()
        res = admin.post("/api/admin/vehicles/", {**self.payload, "registration_number": " dhaka-1 "}, format="json")
        self.assertEqual(res.data["registration_number"], "DHAKA-1")
        dup = admin.post(
            "/api/admin/vehicles/", {**self.payload, "model": "Other", "registration_number": "DHAKA-1"}, format="json"
        )
        self.assertEqual(dup.status_code, 400)
        self.assertIn("registration_number", dup.data)
        # blank values are allowed repeatedly
        for model in ("A", "B"):
            self.assertEqual(
                admin.post("/api/admin/vehicles/", {**self.payload, "model": model, "registration_number": ""},
                           format="json").status_code, 201)

    def test_update_toggle_availability_and_slug_stable(self):
        car = make_vehicle()
        res = self.as_admin().patch(
            f"/api/admin/vehicles/{car.pk}/", {"is_available": False, "name": "Renamed", "slug": "hacked"}, format="json"
        )
        self.assertEqual(res.status_code, 200)
        car.refresh_from_db()
        self.assertFalse(car.is_available)
        self.assertEqual(car.name, "Renamed")
        self.assertEqual(car.slug, "toyota-axio")

    def test_cannot_set_archived_flag_directly(self):
        car = make_vehicle()
        self.as_admin().patch(f"/api/admin/vehicles/{car.pk}/", {"is_archived": True}, format="json")
        car.refresh_from_db()
        self.assertFalse(car.is_archived)

    def test_list_hides_archived_by_default_and_search(self):
        make_vehicle(name="Live", brand="A", model="A")
        make_vehicle(name="Old", brand="B", model="B", is_archived=True, registration_number="REG-77")
        admin = self.as_admin()
        self.assertEqual([r["name"] for r in admin.get("/api/admin/vehicles/").data["results"]], ["Live"])
        self.assertEqual([r["name"] for r in admin.get("/api/admin/vehicles/?is_archived=true").data["results"]], ["Old"])
        self.assertEqual(admin.get("/api/admin/vehicles/?is_archived=true&search=REG-77").data["count"], 1)

    def test_admin_list_exposes_registration_number(self):
        make_vehicle(registration_number="DHAKA-1")
        row = self.as_admin().get("/api/admin/vehicles/").data["results"][0]
        self.assertEqual(row["registration_number"], "DHAKA-1")

    def test_delete_archives_and_restore_brings_back(self):
        car = make_vehicle()
        self.book(car, 5, 8)  # a vehicle with booking history can still be removed from the site
        admin = self.as_admin()
        self.assertEqual(admin.delete(f"/api/admin/vehicles/{car.pk}/").status_code, 204)
        self.assertTrue(Vehicle.objects.get(pk=car.pk).is_archived)
        self.assertEqual(Booking.objects.count(), 1)
        self.assertEqual(self.client.get(f"/api/vehicles/{car.slug}/").status_code, 404)
        self.assertEqual(admin.get(f"/api/admin/vehicles/{car.pk}/").status_code, 200)
        res = admin.post(f"/api/admin/vehicles/{car.pk}/restore/")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data["is_archived"])
        self.assertEqual(self.client.get(f"/api/vehicles/{car.slug}/").status_code, 200)


class AdminImageTests(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.car = make_vehicle()
        self.admin_client = self.as_admin()
        self.url = f"/api/admin/vehicles/{self.car.pk}/images/"

    def post_image(self, **extra):
        return self.admin_client.post(self.url, {"image": upload(), **extra}, format="multipart")

    def test_first_upload_becomes_primary_and_is_stored_as_jpeg(self):
        res = self.post_image(alt_text="Front")
        self.assertEqual(res.status_code, 201)
        self.assertTrue(res.data["is_primary"])
        self.assertEqual(res.data["alt_text"], "Front")
        stored = VehicleImage.objects.get()
        self.assertTrue(stored.image.name.endswith(".jpg"))
        with Image.open(stored.image.open("rb")) as img:
            self.assertEqual(img.format, "JPEG")

    def test_large_image_is_downsized_and_rgba_flattened(self):
        res = self.admin_client.post(
            self.url, {"image": upload("big.png", image_bytes(size=(3200, 2000), mode="RGBA", color=(1, 2, 3, 0)))},
            format="multipart",
        )
        self.assertEqual(res.status_code, 201)
        with Image.open(VehicleImage.objects.get().image.open("rb")) as img:
            self.assertLessEqual(max(img.size), 1600)
            self.assertEqual(img.mode, "RGB")

    def test_second_upload_not_primary_and_new_primary_replaces_old(self):
        self.post_image()
        second = self.post_image()
        self.assertFalse(second.data["is_primary"])
        third = self.post_image(is_primary="true")
        self.assertTrue(third.data["is_primary"])
        self.assertEqual(VehicleImage.objects.filter(vehicle=self.car, is_primary=True).count(), 1)

    def test_invalid_files_rejected(self):
        bad = [
            upload("fake.png", b"<?php echo 1; ?>"),
            upload("pic.gif", image_bytes(fmt="GIF"), "image/gif"),
            upload("doc.pdf", b"%PDF-1.4", "application/pdf"),
            upload("huge.png", b"\x89PNG\r\n\x1a\n" + b"0" * (5 * 1024 * 1024 + 10)),
        ]
        for file in bad:
            res = self.admin_client.post(self.url, {"image": file}, format="multipart")
            self.assertEqual(res.status_code, 400, file.name)
        self.assertEqual(VehicleImage.objects.count(), 0)

    def test_missing_file_rejected(self):
        self.assertEqual(self.admin_client.post(self.url, {}, format="multipart").status_code, 400)

    def test_image_limit(self):
        for i in range(12):
            VehicleImage.objects.create(vehicle=self.car, image=f"vehicles/1/{i}.jpg", sort_order=i)
        self.assertEqual(self.post_image().status_code, 400)

    def test_unknown_vehicle_is_404(self):
        self.assertEqual(self.admin_client.get("/api/admin/vehicles/99999/images/").status_code, 404)

    def test_patch_alt_text_and_sort_order(self):
        image_id = self.post_image().data["id"]
        res = self.admin_client.patch(f"{self.url}{image_id}/", {"alt_text": "Side", "sort_order": 7}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual((res.data["alt_text"], res.data["sort_order"]), ("Side", 7))

    def test_cannot_unset_only_primary_or_replace_file(self):
        image_id = self.post_image().data["id"]
        res = self.admin_client.patch(f"{self.url}{image_id}/", {"is_primary": False}, format="json")
        self.assertEqual(res.status_code, 400)
        res = self.admin_client.patch(f"{self.url}{image_id}/", {"image": upload()}, format="multipart")
        self.assertEqual(res.status_code, 400)

    def test_set_other_image_primary(self):
        first = self.post_image().data["id"]
        second = self.post_image().data["id"]
        res = self.admin_client.patch(f"{self.url}{second}/", {"is_primary": True}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(VehicleImage.objects.get(pk=first).is_primary)
        self.assertTrue(VehicleImage.objects.get(pk=second).is_primary)

    def test_delete_primary_promotes_next_and_removes_file(self):
        first = self.post_image().data["id"]
        second = self.post_image().data["id"]
        stored = VehicleImage.objects.get(pk=first)
        storage, name = stored.image.storage, stored.image.name
        with self.captureOnCommitCallbacks(execute=True):
            res = self.admin_client.delete(f"{self.url}{first}/")
        self.assertEqual(res.status_code, 204)
        self.assertTrue(VehicleImage.objects.get(pk=second).is_primary)
        self.assertFalse(storage.exists(name))

    def test_delete_last_image(self):
        only = self.post_image().data["id"]
        self.assertEqual(self.admin_client.delete(f"{self.url}{only}/").status_code, 204)
        self.assertEqual(VehicleImage.objects.count(), 0)

    def test_reorder(self):
        ids = [self.post_image().data["id"] for _ in range(3)]
        res = self.admin_client.post(f"{self.url}reorder/", {"ids": list(reversed(ids))}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(
            list(VehicleImage.objects.filter(vehicle=self.car).order_by("sort_order").values_list("id", flat=True)),
            list(reversed(ids)),
        )

    def test_reorder_requires_exact_id_set(self):
        ids = [self.post_image().data["id"] for _ in range(2)]
        for bad in ([ids[0]], ids + [ids[0]], ids + [999999], []):
            res = self.admin_client.post(f"{self.url}reorder/", {"ids": bad}, format="json")
            self.assertEqual(res.status_code, 400, bad)

    def test_image_of_another_vehicle_is_404(self):
        other = make_vehicle(name="Other", brand="Z", model="Z")
        other_image = VehicleImage.objects.create(vehicle=other, image="vehicles/9/a.jpg", is_primary=True)
        self.assertEqual(self.admin_client.patch(f"{self.url}{other_image.pk}/", {"alt_text": "x"}, format="json").status_code, 404)
        self.assertEqual(self.admin_client.delete(f"{self.url}{other_image.pk}/").status_code, 404)

    def test_uploaded_photo_appears_in_public_api(self):
        self.post_image(alt_text="Front")
        images = self.client.get("/api/vehicles/").data["results"][0]["images"]
        self.assertEqual(len(images), 1)
        self.assertTrue(images[0]["image"].startswith("http"))
        self.assertTrue(images[0]["image"].endswith(".jpg"))


class SeedCommandTests(TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="khaza-seed-"))
        (self.tmp / "cars_model" / "demo").mkdir(parents=True)
        for n in (1, 2):
            (self.tmp / "cars_model" / "demo" / f"demo_{n}.png").write_bytes(image_bytes(size=(80, 60)))
        self.data = self.tmp / "vehicles.json"
        self.data.write_text(json.dumps([
            {"legacy_id": 1, "group": "Economy Sedan", "brand": "TOYOTA", "model": "Demo", "category": "Sedan",
             "fuel_type": "Hybrid", "doors": 4, "seating_capacity": 5, "transmission": "Automatic",
             "images": ["cars_model/demo/demo_1.png", "cars_model/demo/demo_2.png", "cars_model/demo/missing.png"],
             "price": 0, "is_featured": True, "description": "Demo car", "features": ["AC"]},
        ]), encoding="utf-8")

    def run_seed(self):
        call_command("seed_vehicles", "--data", str(self.data), "--images-dir", str(self.tmp), verbosity=0)

    def test_seed_creates_vehicle_with_photos_and_price_on_request(self):
        self.run_seed()
        vehicle = Vehicle.objects.get()
        self.assertEqual(vehicle.name, "Toyota Demo")
        self.assertIsNone(vehicle.daily_price)
        self.assertTrue(vehicle.is_featured and vehicle.is_available)
        images = list(vehicle.images.order_by("sort_order"))
        self.assertEqual(len(images), 2)  # the missing file is skipped, not fatal
        self.assertEqual([i.is_primary for i in images], [True, False])

    def test_seed_is_idempotent_and_never_overwrites_admin_edits(self):
        self.run_seed()
        Vehicle.objects.update(description="Edited by admin")
        self.run_seed()
        self.assertEqual(Vehicle.objects.count(), 1)
        self.assertEqual(VehicleImage.objects.count(), 2)
        self.assertEqual(Vehicle.objects.get().description, "Edited by admin")

    def test_bundled_seed_file_is_valid(self):
        from vehicles.management.commands.seed_vehicles import DEFAULT_DATA

        records = json.loads(Path(DEFAULT_DATA).read_text(encoding="utf-8"))
        self.assertEqual(len(records), 20)
        valid = {
            "category": {c for c, _ in Vehicle.Category.choices},
            "fuel_type": {c for c, _ in Vehicle.FuelType.choices},
            "transmission": {c for c, _ in Vehicle.Transmission.choices},
        }
        for rec in records:
            for field, choices in valid.items():
                self.assertIn(rec[field], choices, (rec["model"], field))
            self.assertTrue(rec["images"])
