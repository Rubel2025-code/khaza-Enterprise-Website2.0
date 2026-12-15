from django.urls import path
from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("admin/inquiries", views.AdminInquiryViewSet, basename="admin-inquiry")

urlpatterns = [path("contact/", views.ContactView.as_view(), name="contact")] + router.urls
