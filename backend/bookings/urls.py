from django.urls import path

from . import views

urlpatterns = [
    path("bookings/", views.BookingListCreateView.as_view(), name="booking-list"),
    path("bookings/<str:reference>/", views.BookingDetailView.as_view(), name="booking-detail"),
    path("bookings/<str:reference>/cancel/", views.BookingCancelView.as_view(), name="booking-cancel"),
    path("admin/bookings/", views.AdminBookingListView.as_view(), name="admin-booking-list"),
    path("admin/bookings/<str:reference>/", views.AdminBookingDetailView.as_view(), name="admin-booking-detail"),
    path("admin/bookings/<str:reference>/status/", views.AdminBookingStatusView.as_view(), name="admin-booking-status"),
]
