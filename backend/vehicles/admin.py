from django.contrib import admin

from .models import Vehicle, VehicleImage


class VehicleImageInline(admin.TabularInline):
    model = VehicleImage
    extra = 1


@admin.register(Vehicle)
class VehicleAdmin(admin.ModelAdmin):
    list_display = ("name", "category", "seating_capacity", "daily_price", "monthly_price", "is_available", "is_featured", "is_archived")
    list_filter = ("category", "fuel_type", "transmission", "is_available", "is_featured", "is_archived")
    search_fields = ("name", "brand", "model", "registration_number")
    prepopulated_fields = {"slug": ("brand", "model")}
    inlines = [VehicleImageInline]
