from django.utils import timezone
from rest_framework import serializers

from bookings.models import Booking


class DateRangeQuerySerializer(serializers.Serializer):
    """?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD (both or neither; inclusive dates)."""

    start_date = serializers.DateField(required=False)
    end_date = serializers.DateField(required=False)

    def validate(self, attrs):
        start, end = attrs.get("start_date"), attrs.get("end_date")
        if (start is None) != (end is None):
            missing = "end_date" if end is None else "start_date"
            raise serializers.ValidationError({missing: ["Provide both start_date and end_date."]})
        if start and end:
            if end < start:
                raise serializers.ValidationError({"end_date": ["End date cannot be before start date."]})
            if start < timezone.localdate():
                raise serializers.ValidationError({"start_date": ["Start date cannot be in the past."]})
        return attrs


def confirmed_bookings_overlapping(start, end):
    """Confirmed bookings touching [start, end] (inclusive), the same rule the DB constraint uses."""
    return Booking.objects.filter(status=Booking.Status.CONFIRMED, start_date__lte=end, end_date__gte=start)
