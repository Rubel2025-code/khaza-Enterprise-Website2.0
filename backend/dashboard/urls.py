from django.urls import path

from . import views

urlpatterns = [
    path("admin/dashboard/", views.DashboardOverviewView.as_view(), name="dashboard-overview"),
    path("admin/dashboard/charts/", views.DashboardChartsView.as_view(), name="dashboard-charts"),
    path("admin/dashboard/activity/", views.DashboardActivityView.as_view(), name="dashboard-activity"),
    path("policies/", views.PoliciesView.as_view(), name="policies"),
]
