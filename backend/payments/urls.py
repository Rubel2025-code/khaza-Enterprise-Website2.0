from django.urls import path
from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("admin/payment-methods", views.AdminPaymentMethodViewSet, basename="admin-payment-method")

urlpatterns = [
    path("payment-methods/", views.PaymentMethodListView.as_view(), name="payment-method-list"),
    path("bookings/<str:reference>/payments/", views.BookingPaymentsView.as_view(), name="booking-payments"),
    path("admin/payments/", views.AdminPaymentListCreateView.as_view(), name="admin-payment-list"),
    path("admin/payments/<int:pk>/", views.AdminPaymentDetailView.as_view(), name="admin-payment-detail"),
    path("admin/payments/<int:pk>/verify/", views.AdminPaymentVerifyView.as_view(), name="admin-payment-verify"),
    path("admin/payments/<int:pk>/reject/", views.AdminPaymentRejectView.as_view(), name="admin-payment-reject"),
    path("admin/payments/<int:pk>/refund/", views.AdminPaymentRefundView.as_view(), name="admin-payment-refund"),
] + router.urls
