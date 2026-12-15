from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.generics import (
    GenericAPIView,
    ListAPIView,
    ListCreateAPIView,
    RetrieveAPIView,
    RetrieveUpdateDestroyAPIView,
)
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import ModelViewSet

from accounts.permissions import IsAdminRole

from .availability import DateRangeQuerySerializer, confirmed_bookings_overlapping
from .filters import AdminVehicleFilter, VehicleFilter
from .models import Vehicle, VehicleImage
from .pagination import StandardPagination
from .serializers import (
    AdminVehicleImageSerializer,
    AdminVehicleSerializer,
    ReorderImagesSerializer,
    VehicleDetailSerializer,
    VehicleListSerializer,
    ordered_images,
)

SEARCH_FIELDS = ["name", "brand", "model", "group", "description"]
ORDERING_FIELDS = ["daily_price", "year", "seating_capacity", "name", "created_at"]


# --- public ----------------------------------------------------------------------------
class PublicVehicleMixin:
    authentication_classes: list = []  # browsing never fails because of a stale token
    permission_classes = [AllowAny]

    def get_queryset(self):
        return Vehicle.objects.filter(is_archived=False).prefetch_related(ordered_images())


class VehicleListView(PublicVehicleMixin, ListAPIView):
    serializer_class = VehicleListSerializer
    filterset_class = VehicleFilter
    search_fields = SEARCH_FIELDS
    ordering_fields = ORDERING_FIELDS
    pagination_class = StandardPagination


class VehicleDetailView(PublicVehicleMixin, RetrieveAPIView):
    serializer_class = VehicleDetailSerializer
    lookup_field = "slug"


class VehicleAvailabilityView(APIView):
    """Booked date ranges for a vehicle (no customer data) and an optional range check."""

    authentication_classes: list = []
    permission_classes = [AllowAny]

    def get(self, request, slug):
        vehicle = get_object_or_404(Vehicle, slug=slug, is_archived=False)
        rng = DateRangeQuerySerializer(data=request.query_params)
        rng.is_valid(raise_exception=True)
        start, end = rng.validated_data.get("start_date"), rng.validated_data.get("end_date")

        booked = (
            vehicle.bookings.filter(status="confirmed", end_date__gte=timezone.localdate())
            .order_by("start_date")
            .values("start_date", "end_date")
        )
        requested = None
        if start and end:
            free = vehicle.is_available and not confirmed_bookings_overlapping(start, end).filter(vehicle=vehicle).exists()
            requested = {"start_date": start, "end_date": end, "available": free}
        return Response(
            {
                "vehicle": vehicle.slug,
                "is_available": vehicle.is_available,
                "booked_ranges": list(booked),
                "requested": requested,
            }
        )


# --- administrator: vehicles -----------------------------------------------------------
class AdminVehicleViewSet(ModelViewSet):
    permission_classes = [IsAdminRole]
    serializer_class = AdminVehicleSerializer
    filterset_class = AdminVehicleFilter
    search_fields = SEARCH_FIELDS + ["registration_number"]
    ordering_fields = ORDERING_FIELDS
    pagination_class = StandardPagination

    def get_queryset(self):
        queryset = Vehicle.objects.prefetch_related(ordered_images())
        if self.action == "list" and "is_archived" not in self.request.query_params:
            queryset = queryset.filter(is_archived=False)  # archived ones only on request
        return queryset

    def destroy(self, request, *args, **kwargs):
        """'Delete' archives: the vehicle disappears from the site but booking history stays intact."""
        vehicle = self.get_object()
        vehicle.is_archived = True
        vehicle.save(update_fields=["is_archived", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def restore(self, request, pk=None):
        vehicle = self.get_object()
        vehicle.is_archived = False
        vehicle.save(update_fields=["is_archived", "updated_at"])
        return Response(self.get_serializer(vehicle).data)


# --- administrator: vehicle images -----------------------------------------------------
class VehicleImageAdminMixin:
    permission_classes = [IsAdminRole]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    serializer_class = AdminVehicleImageSerializer

    def get_vehicle(self):
        if not hasattr(self, "_vehicle"):
            self._vehicle = get_object_or_404(Vehicle, pk=self.kwargs["vehicle_id"])
        return self._vehicle

    def get_queryset(self):
        return VehicleImage.objects.filter(vehicle=self.get_vehicle()).order_by("-is_primary", "sort_order", "id")

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["vehicle"] = self.get_vehicle()
        return context


class AdminVehicleImageListCreateView(VehicleImageAdminMixin, ListCreateAPIView):
    pagination_class = None


class AdminVehicleImageDetailView(VehicleImageAdminMixin, RetrieveUpdateDestroyAPIView):
    http_method_names = ["get", "patch", "delete", "head", "options"]

    def perform_destroy(self, image):
        storage, name, vehicle_id, was_primary = image.image.storage, image.image.name, image.vehicle_id, image.is_primary
        with transaction.atomic():
            Vehicle.objects.select_for_update().get(pk=vehicle_id)
            image.delete()
            if was_primary:  # keep exactly one primary: promote the next image
                nxt = VehicleImage.objects.filter(vehicle_id=vehicle_id).order_by("sort_order", "id").first()
                if nxt:
                    nxt.is_primary = True
                    nxt.save(update_fields=["is_primary", "updated_at"])
        # Remove the stored file only once the database change has committed.
        transaction.on_commit(lambda: storage.delete(name))


class AdminVehicleImageReorderView(VehicleImageAdminMixin, GenericAPIView):
    pagination_class = None

    def post(self, request, vehicle_id):
        vehicle = self.get_vehicle()
        serializer = ReorderImagesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ids = serializer.validated_data["ids"]
        with transaction.atomic():
            Vehicle.objects.select_for_update().get(pk=vehicle.pk)
            images = {img.pk: img for img in VehicleImage.objects.filter(vehicle=vehicle)}
            if len(ids) != len(set(ids)) or set(ids) != set(images):
                return Response(
                    {"ids": ["Send every image id of this vehicle exactly once."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            for position, pk in enumerate(ids):
                images[pk].sort_order = position
            VehicleImage.objects.bulk_update(images.values(), ["sort_order"])
        return Response(AdminVehicleImageSerializer(
            self.get_queryset(), many=True, context=self.get_serializer_context()
        ).data)
