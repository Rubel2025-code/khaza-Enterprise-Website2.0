from rest_framework import serializers

from accounts.serializers import PhoneField

from .models import ContactInquiry


class ContactSerializer(serializers.Serializer):
    """The public contact form. Field names match the existing website form."""

    name = serializers.CharField(min_length=2, max_length=150)
    phone = PhoneField(max_length=30)
    email = serializers.EmailField(required=False, allow_blank=True, max_length=254)
    message = serializers.CharField(min_length=10, max_length=3000)
    # Honeypot: hidden from people in the form, filled in by bots. Never shown in errors or stored.
    website = serializers.CharField(required=False, allow_blank=True, write_only=True, max_length=500)


class AdminInquirySerializer(serializers.ModelSerializer):
    """The visitor's words are read-only; the administrator manages status and private notes."""

    admin_note = serializers.CharField(required=False, allow_blank=True, max_length=2000)

    class Meta:
        model = ContactInquiry
        fields = ["id", "name", "phone", "email", "message", "status", "admin_note", "created_at", "updated_at"]
        read_only_fields = ["id", "name", "phone", "email", "message", "created_at", "updated_at"]
