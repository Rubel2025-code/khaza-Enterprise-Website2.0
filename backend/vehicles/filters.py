from django.db.models import Exists, OuterRef
from django_filters import rest_framework as filters

from .availability import DateRangeQuerySerializer, confirmed_bookings_overlapping
from .models import Vehicle


class VehicleFilter(filters.FilterSet):
    category = filters.MultipleChoiceFilter(choices=Vehicle.Category.choices)
    fuel_type = filters.ChoiceFilter(choices=Vehicle.FuelType.choices)
    transmission = filters.ChoiceFilter(choices=Vehicle.Transmission.choices)
    brand = filters.CharFilter(lookup_expr="iexact")
    seats_min = filters.NumberFilter(field_name="seating_capacity", lookup_expr="gte")
    seats_max = filters.NumberFilter(field_name="seating_capacity", lookup_expr="lte")
    price_min = filters.NumberFilter(field_name="daily_price", lookup_expr="gte")
    price_max = filters.NumberFilter(field_name="daily_price", lookup_expr="lte")
    is_featured = filters.BooleanFilter()
    is_available = filters.BooleanFilter()

    class Meta:
        model = Vehicle
        fields: list[str] = []

    def filter_queryset(self, queryset):
        queryset = super().filter_queryset(queryset)
        # ?start_date=&end_date= keeps only vehicles that are free for the whole range.
        rng = DateRangeQuerySerializer(data=self.data)
        rng.is_valid(raise_exception=True)
        start, end = rng.validated_data.get("start_date"), rng.validated_data.get("end_date")
        if start and end:
            clashes = confirmed_bookings_overlapping(start, end).filter(vehicle=OuterRef("pk"))
            queryset = queryset.filter(is_available=True).exclude(Exists(clashes))
        return queryset


class AdminVehicleFilter(VehicleFilter):
    is_archived = filters.BooleanFilter()
