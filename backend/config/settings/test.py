"""Used automatically by `python manage.py test`."""
from .dev import *  # noqa: F401,F403

# Real hashers (PBKDF2, ~1M iterations) make every created user slow; tests don't need them.
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]

import tempfile  # noqa: E402

# Tests never touch real object storage: always a throw-away local folder.
STORAGES = {**STORAGES, "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"}}  # noqa: F405
MEDIA_ROOT = tempfile.mkdtemp(prefix="khaza-test-media-")
