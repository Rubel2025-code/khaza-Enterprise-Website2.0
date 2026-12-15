from django.apps import AppConfig
from django.db import connections
from django.db.models.signals import pre_migrate


def ensure_btree_gist(sender, using, **kwargs):
    """The booking-overlap exclusion constraint needs the btree_gist extension.

    Creating it here (before any migration runs, including for the test database)
    keeps the auto-generated migrations free of ordering problems.
    """
    connection = connections[using]
    if connection.vendor != "postgresql":
        return
    with connection.cursor() as cursor:
        cursor.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")


class CoreConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "core"

    def ready(self):
        pre_migrate.connect(ensure_btree_gist, sender=self, dispatch_uid="core.ensure_btree_gist")
