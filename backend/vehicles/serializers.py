from django.db import transaction
from django.db.models import Max, Prefetch
from rest_framework import serializers

from .images import process_uploaded_image
from .models import Vehicle, VehicleImage

MAX_IMAGES_PER_VEHICLE = 12
ALLOWED_EXTENSIONS = {"jpg", "jpeg", "png", "webp"}

PUBLIC_FIELDS = [
    "id", "slug", "name", "brand", "model", "group", "year", "category", "transmission",
    "fuel_type", "seating_capacity", "doors", "daily_price", "monthly_price", "is_available", "is_featured", "images",
]


def ordered_images():
    """Primary photo first, so images[0] is always the card image."""
    return Prefetch("images", queryset=VehicleImage.objects.order_by("-is_primary", "sort_order", "id"))


class VehicleImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = VehicleImage
        fields = ["id", "image", "alt_text", "is_primary", "sort_order"]
        read_only_fields = fields


class VehicleListSerializer(serializers.ModelSerializer):
    # Numbers, not strings; null means "price on request".
    daily_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, coerce_to_string=False, allow_null=True, read_only=True
    )
    monthly_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, coerce_to_string=False, allow_null=True, read_only=True
    )
    images = VehicleImageSerializer(many=True, read_only=True)

    class Meta:
        model = Vehicle
        fields = PUBLIC_FIELDS
        read_only_fields = PUBLIC_FIELDS


class VehicleDetailSerializer(VehicleListSerializer):
    class Meta(VehicleListSerializer.Meta):
        fields = PUBLIC_FIELDS + ["description", "features"]
        read_only_fields = fields


class AdminVehicleSerializer(serializers.ModelSerializer):
    daily_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=0, coerce_to_string=False, required=False, allow_null=True
    )
    monthly_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=0, coerce_to_string=False, required=False, allow_null=True
    )
    registration_number = serializers.CharField(max_length=50, required=False, allow_null=True, allow_blank=True)
    features = serializers.ListField(
        child=serializers.CharField(max_length=100), required=False, max_length=30
    )
    images = VehicleImageSerializer(many=True, read_only=True)

    class Meta:
        model = Vehicle
        fields = [
            "id", "slug", "name", "brand", "model", "group", "year", "category", "transmission",
            "fuel_type", "seating_capacity", "doors", "registration_number", "daily_price", "monthly_price",
            "description", "features", "is_available", "is_featured", "is_archived", "images",
            "created_at", "updated_at",
        ]
        read_only_fields = ["id", "slug", "is_archived", "created_at", "updated_at"]

    def validate_registration_number(self, value):
        value = (value or "").strip().upper()
        if not value:
            return None
        clash = Vehicle.objects.filter(registration_number=value)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError("A vehicle with this registration number already exists.")
        return value


class AdminVehicleImageSerializer(serializers.ModelSerializer):
    image = serializers.ImageField()
    sort_order = serializers.IntegerField(required=False, min_value=0)

    class Meta:
        model = VehicleImage
        fields = ["id", "image", "alt_text", "is_primary", "sort_order"]
        read_only_fields = ["id"]

    def validate_image(self, value):
        extension = value.name.rsplit(".", 1)[-1].lower() if "." in value.name else ""
        if extension not in ALLOWED_EXTENSIONS:
            raise serializers.ValidationError("Allowed file types: JPG, PNG, WebP.")
        return value

    def validate(self, attrs):
        if self.instance is not None:
            if "image" in attrs:
                raise serializers.ValidationError({"image": ["The file cannot be replaced. Delete and re-upload."]})
            if attrs.get("is_primary") is False and self.instance.is_primary:
                raise serializers.ValidationError(
                    {"is_primary": ["Choose another image as primary instead."]}
                )
        return attrs

    def create(self, validated_data):
        vehicle = self.context["vehicle"]
        processed = process_uploaded_image(validated_data.pop("image"))
        with transaction.atomic():
            # Lock the vehicle row so concurrent uploads cannot break the image limit or primary rule.
            Vehicle.objects.select_for_update().get(pk=vehicle.pk)
            existing = VehicleImage.objects.filter(vehicle=vehicle)
            if existing.count() >= MAX_IMAGES_PER_VEHICLE:
                raise serializers.ValidationError(
                    {"image": [f"A vehicle can have at most {MAX_IMAGES_PER_VEHICLE} images."]}
                )
            make_primary = validated_data.get("is_primary", False) or not existing.exists()
            if make_primary:
                existing.filter(is_primary=True).update(is_primary=False)
            if "sort_order" not in validated_data:
                validated_data["sort_order"] = (existing.aggregate(m=Max("sort_order"))["m"] or 0) + 1
            validated_data["is_primary"] = make_primary
            return VehicleImage.objects.create(vehicle=vehicle, image=processed, **validated_data)

    def update(self, instance, validated_data):
        with transaction.atomic():
            Vehicle.objects.select_for_update().get(pk=instance.vehicle_id)
            if validated_data.get("is_primary") and not instance.is_primary:
                VehicleImage.objects.filter(vehicle_id=instance.vehicle_id, is_primary=True).update(is_primary=False)
            for attr, value in validated_data.items():
                setattr(instance, attr, value)
            instance.save()
        return instance


class ReorderImagesSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.IntegerField(), allow_empty=False)
