from django_filters import rest_framework as filters

from .models import ContactInquiry


class InquiryFilter(filters.FilterSet):
    status = filters.MultipleChoiceFilter(choices=ContactInquiry.Status.choices)
    created_from = filters.DateFilter(field_name="created_at", lookup_expr="date__gte")
    created_to = filters.DateFilter(field_name="created_at", lookup_expr="date__lte")

    class Meta:
        model = ContactInquiry
        fields: list[str] = []
