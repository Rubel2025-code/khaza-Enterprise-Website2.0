from django.urls import path
from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("admin/vehicles", views.AdminVehicleViewSet, basename="admin-vehicle")

urlpatterns = [
    path("vehicles/", views.VehicleListView.as_view(), name="vehicle-list"),
    path("vehicles/<slug:slug>/", views.VehicleDetailView.as_view(), name="vehicle-detail"),
    path("vehicles/<slug:slug>/availability/", views.VehicleAvailabilityView.as_view(), name="vehicle-availability"),
    path("admin/vehicles/<int:vehicle_id>/images/", views.AdminVehicleImageListCreateView.as_view(), name="admin-vehicle-images"),
    path("admin/vehicles/<int:vehicle_id>/images/reorder/", views.AdminVehicleImageReorderView.as_view(), name="admin-vehicle-images-reorder"),
    path("admin/vehicles/<int:vehicle_id>/images/<int:pk>/", views.AdminVehicleImageDetailView.as_view(), name="admin-vehicle-image"),
] + router.urls
