from django.contrib import admin

from .models import Payment, PaymentMethodConfig


@admin.register(PaymentMethodConfig)
class PaymentMethodConfigAdmin(admin.ModelAdmin):
    list_display = ("display_name", "code", "kind", "is_active", "sort_order")
    list_filter = ("kind", "is_active")


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ("id", "booking", "method", "amount", "status", "transaction_id", "verified_at", "refunded_at")
    list_filter = ("status", "method")
    search_fields = ("transaction_id", "booking__reference", "sender_number")
