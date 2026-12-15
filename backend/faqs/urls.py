from django.urls import path
from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("admin/faqs", views.AdminFAQViewSet, basename="admin-faq")

urlpatterns = [path("faqs/", views.FAQListView.as_view(), name="faq-list")] + router.urls
