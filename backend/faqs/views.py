from django.db import transaction
from django.db.models import Max
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.generics import ListAPIView
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.viewsets import ModelViewSet

from accounts.permissions import IsAdminRole

from .models import FAQ
from .serializers import AdminFAQSerializer, FAQPublicSerializer, ReorderFAQsSerializer


class FAQListView(ListAPIView):
    """Active FAQs in display order (what the public Questions page shows)."""

    authentication_classes: list = []
    permission_classes = [AllowAny]
    serializer_class = FAQPublicSerializer
    pagination_class = None
    queryset = FAQ.objects.filter(is_active=True)  # model ordering: sort_order, id


class AdminFAQViewSet(ModelViewSet):
    permission_classes = [IsAdminRole]
    serializer_class = AdminFAQSerializer
    queryset = FAQ.objects.all()
    filterset_fields = ["is_active"]
    search_fields = ["question", "answer"]
    pagination_class = None  # a FAQ list is short; the admin UI needs all of it to reorder

    def perform_create(self, serializer):
        # New FAQs go to the end. (No row lock: PostgreSQL forbids FOR UPDATE with aggregates, and two
        # simultaneous creates tying on position is harmless because ties are ordered by id.)
        last = FAQ.objects.aggregate(m=Max("sort_order"))["m"] or 0
        serializer.save(sort_order=last + 1)

    @action(detail=False, methods=["post"])
    def reorder(self, request):
        """{"ids": [3, 1, 2]}: the complete list of FAQ ids (active and hidden) in the new order."""
        serializer = ReorderFAQsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ids = serializer.validated_data["ids"]
        with transaction.atomic():
            faqs = {faq.pk: faq for faq in FAQ.objects.select_for_update()}
            if len(ids) != len(set(ids)) or set(ids) != set(faqs):
                return Response(
                    {"ids": ["Send every FAQ id exactly once."]}, status=status.HTTP_400_BAD_REQUEST
                )
            for position, pk in enumerate(ids, start=1):
                faqs[pk].sort_order = position
            FAQ.objects.bulk_update(faqs.values(), ["sort_order"])
        return Response(AdminFAQSerializer(FAQ.objects.all(), many=True).data)
