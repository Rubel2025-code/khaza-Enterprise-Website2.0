from django.conf import settings
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole

from . import services


class ChartQuerySerializer(serializers.Serializer):
    months = serializers.IntegerField(min_value=1, max_value=24, default=6)
    top = serializers.IntegerField(min_value=1, max_value=20, default=5)


class AdminDashboardView(APIView):
    permission_classes = [IsAdminRole]


class DashboardOverviewView(AdminDashboardView):
    def get(self, request):
        return Response(services.overview())


class DashboardChartsView(AdminDashboardView):
    def get(self, request):
        params = ChartQuerySerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        return Response(services.charts(**params.validated_data))


class DashboardActivityView(AdminDashboardView):
    def get(self, request):
        return Response(services.activity())


class PoliciesView(APIView):
    """Public: the booking rules the website should show (they are configured on the server)."""

    authentication_classes: list = []
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({
            "booking": {
                "cancellation_hours": settings.BOOKING_CANCELLATION_HOURS,
                "max_rental_days": settings.BOOKING_MAX_RENTAL_DAYS,
            },
            "timezone": settings.TIME_ZONE,
        })
