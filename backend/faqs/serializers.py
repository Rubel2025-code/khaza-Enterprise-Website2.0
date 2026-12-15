from rest_framework import serializers

from .models import FAQ


class FAQPublicSerializer(serializers.ModelSerializer):
    class Meta:
        model = FAQ
        fields = ["id", "question", "answer"]
        read_only_fields = fields


class AdminFAQSerializer(serializers.ModelSerializer):
    question = serializers.CharField(min_length=5, max_length=300)
    answer = serializers.CharField(max_length=5000)

    class Meta:
        model = FAQ
        fields = ["id", "question", "answer", "sort_order", "is_active", "created_at", "updated_at"]
        # Position is changed only through the reorder endpoint, so two FAQs never tie.
        read_only_fields = ["id", "sort_order", "created_at", "updated_at"]


class ReorderFAQsSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.IntegerField(), allow_empty=False)
