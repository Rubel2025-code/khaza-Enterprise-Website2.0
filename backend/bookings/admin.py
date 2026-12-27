from django.contrib import admin

from .models import Booking


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = (
        "reference", "customer", "vehicle", "booking_type", "start_date", "end_date", "status", "total_amount"
    )
    list_filter = ("booking_type", "status")
    search_fields = ("reference", "customer__email", "customer__full_name", "vehicle__name")
    readonly_fields = ("reference", "created_at", "updated_at")
    date_hierarchy = "start_date"
