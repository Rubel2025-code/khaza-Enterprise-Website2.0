from django.db.models import Q
from django_filters import rest_framework as filters

from .models import Payment
from .services import CLOSED_BOOKING


class PaymentFilter(filters.FilterSet):
    status = filters.MultipleChoiceFilter(choices=Payment.Status.choices)
    method = filters.CharFilter(field_name="method__code")
    booking = filters.CharFilter(field_name="booking__reference")
    created_from = filters.DateFilter(field_name="created_at", lookup_expr="date__gte")
    created_to = filters.DateFilter(field_name="created_at", lookup_expr="date__lte")
    needs_refund = filters.BooleanFilter(method="filter_needs_refund")

    class Meta:
        model = Payment
        fields: list[str] = []

    def filter_needs_refund(self, queryset, name, value):
        """Paid, but the booking was cancelled or rejected: money may need to go back."""
        condition = Q(status=Payment.Status.PAID, booking__status__in=CLOSED_BOOKING)
        return queryset.filter(condition) if value else queryset.exclude(condition)
