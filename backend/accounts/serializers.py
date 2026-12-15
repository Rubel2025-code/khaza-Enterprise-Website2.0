import re

from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed

from .models import CustomerProfile, User, phone_validator


def normalize_phone(value):
    """'+880 1712-345 678' -> '+8801712345678' (the UI placeholder includes spaces)."""
    return re.sub(r"[\s\-()]", "", value or "")


class PhoneField(serializers.CharField):
    default_validators = [phone_validator]

    def to_internal_value(self, data):
        return normalize_phone(super().to_internal_value(data))


def _check_password(password, user, field="password"):
    try:
        validate_password(password, user=user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError({field: list(exc.messages)})


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "full_name", "phone", "role", "created_at"]
        read_only_fields = fields


class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomerProfile
        fields = ["address", "city", "driving_license_number"]


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    full_name = serializers.CharField(max_length=150)
    phone = PhoneField(max_length=30)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    password_confirm = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    accepted_terms = serializers.BooleanField()

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return value

    def validate_accepted_terms(self, value):
        if not value:
            raise serializers.ValidationError("You must accept the terms and conditions.")
        return value

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError({"password_confirm": ["Passwords do not match."]})
        _check_password(attrs["password"], User(email=attrs["email"], full_name=attrs["full_name"]))
        return attrs

    def create(self, validated_data):
        try:
            with transaction.atomic():  # savepoint: a race on the unique email stays recoverable
                return User.objects.create_user(
                    email=validated_data["email"],
                    password=validated_data["password"],
                    full_name=validated_data["full_name"],
                    phone=validated_data["phone"],
                )
        except IntegrityError:
            raise serializers.ValidationError({"email": ["An account with this email already exists."]})


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        user = authenticate(
            request=self.context.get("request"),
            email=attrs["email"].strip().lower(),
            password=attrs["password"],
        )
        # One message for unknown email, wrong password and deactivated account:
        # the response never reveals which accounts exist.
        if user is None:
            raise AuthenticationFailed("Invalid email or password.")
        attrs["user"] = user
        return attrs


def _update_user_and_profile(instance, validated_data):
    profile_data = validated_data.pop("profile", None)
    for attr, value in validated_data.items():
        setattr(instance, attr, value)
    instance.save()
    if profile_data is not None and instance.role == User.Role.CUSTOMER:
        profile, _ = CustomerProfile.objects.get_or_create(user=instance)
        for attr, value in profile_data.items():
            setattr(profile, attr, value)
        profile.save()
    return instance


class MeSerializer(serializers.ModelSerializer):
    """Own account. Email and role can never be changed here."""

    phone = PhoneField(max_length=30, required=False, allow_blank=True)
    profile = ProfileSerializer(required=False)

    class Meta:
        model = User
        fields = ["id", "email", "full_name", "phone", "role", "created_at", "profile"]
        read_only_fields = ["id", "email", "role", "created_at"]

    def update(self, instance, validated_data):
        return _update_user_and_profile(instance, validated_data)


class AdminCustomerSerializer(serializers.ModelSerializer):
    """Administrator's view of a customer: contact details and active flag are editable."""

    phone = PhoneField(max_length=30, required=False, allow_blank=True)
    profile = ProfileSerializer(required=False)
    bookings_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = User
        fields = [
            "id", "email", "full_name", "phone", "is_active", "created_at", "last_login",
            "bookings_count", "profile",
        ]
        read_only_fields = ["id", "email", "created_at", "last_login", "bookings_count"]

    def update(self, instance, validated_data):
        return _update_user_and_profile(instance, validated_data)


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)

    def validate_old_password(self, value):
        if not self.context["request"].user.check_password(value):
            raise serializers.ValidationError("Current password is incorrect.")
        return value

    def validate(self, attrs):
        _check_password(attrs["new_password"], self.context["request"].user, field="new_password")
        return attrs
