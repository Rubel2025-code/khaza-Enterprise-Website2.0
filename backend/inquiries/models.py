from django.core.validators import RegexValidator
from django.db import models

from core.models import TimeStampedModel


class ContactInquiry(TimeStampedModel):
    class Status(models.TextChoices):
        NEW = "new", "New"
        IN_PROGRESS = "in_progress", "In progress"
        RESOLVED = "resolved", "Resolved"
        ARCHIVED = "archived", "Archived"

    name = models.CharField(max_length=150)
    phone = models.CharField(
        max_length=20, validators=[RegexValidator(r"^\+?[0-9]{10,15}$", "Enter a valid phone number.")]
    )
    email = models.EmailField(blank=True)
    message = models.TextField(max_length=3000)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.NEW)
    admin_note = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name_plural = "contact inquiries"
        indexes = [models.Index(fields=["status", "-created_at"])]

    def __str__(self):
        return f"{self.name} ({self.status})"
