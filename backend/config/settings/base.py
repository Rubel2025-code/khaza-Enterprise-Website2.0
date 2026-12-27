"""Settings shared by every environment. Secrets come from the environment only."""
from datetime import timedelta
from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent.parent

env = environ.Env()
environ.Env.read_env(BASE_DIR / ".env")  # no-op when the file does not exist

# Required: there is deliberately no default, so a missing key fails loudly.
SECRET_KEY = env("DJANGO_SECRET_KEY")

DEBUG = False
ALLOWED_HOSTS: list[str] = []

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.postgres",
    # Third party
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "django_filters",
    # Project apps
    "core",
    "accounts",
    "vehicles",
    "bookings",
    "payments",
    "inquiries",
    "faqs",
    "dashboard",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# DATABASE_URL, e.g. postgres://user:pass@host:5432/dbname
DATABASES = {"default": env.db("DATABASE_URL")}
# Persistent connections are reused for DB_CONN_MAX_AGE seconds. Health checks drop a
# connection that went stale (e.g. Neon suspends idle compute) instead of failing a request.
DATABASES["default"]["CONN_MAX_AGE"] = env.int("DB_CONN_MAX_AGE", default=60)
DATABASES["default"]["CONN_HEALTH_CHECKS"] = True
# Only if DATABASE_URL points at a connection POOLER (PgBouncer, transaction mode):
if env.bool("DB_DISABLE_SERVER_SIDE_CURSORS", default=False):
    DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] = True
# Every request runs in a transaction: a failed request never leaves partial data.
DATABASES["default"]["ATOMIC_REQUESTS"] = True

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
     "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Asia/Dhaka"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

# Vehicle media is stored in ImageKit when its credentials are configured.
# Keep local FileSystemStorage as the development/test fallback.
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}

IMAGEKIT_PRIVATE_KEY = env("IMAGEKIT_PRIVATE_KEY", default="")
IMAGEKIT_URL_ENDPOINT = env("IMAGEKIT_URL_ENDPOINT", default="").rstrip("/")

if IMAGEKIT_PRIVATE_KEY and IMAGEKIT_URL_ENDPOINT:
    STORAGES["default"] = {"BACKEND": "vehicles.storage.ImageKitStorage"}
elif env("MEDIA_BUCKET_NAME", default=""):
    STORAGES["default"] = {
        "BACKEND": "storages.backends.s3.S3Storage",
        "OPTIONS": {
            "bucket_name": env("MEDIA_BUCKET_NAME"),
            "access_key": env("MEDIA_ACCESS_KEY_ID"),
            "secret_key": env("MEDIA_SECRET_ACCESS_KEY"),
            "endpoint_url": env("MEDIA_ENDPOINT_URL", default=None),
            "region_name": env("MEDIA_REGION", default="auto"),
            "custom_domain": env("MEDIA_PUBLIC_DOMAIN", default=None),
            "signature_version": "s3v4",
            "querystring_auth": False,  # photos are public, served from the bucket's public URL
            "file_overwrite": False,
            "default_acl": None,
            # File names are random UUIDs, so they can be cached forever.
            "object_parameters": {"CacheControl": "public, max-age=31536000, immutable"},
        },
    }

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Uploads: reject oversized request bodies early (images are further limited per file).
DATA_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024

ADMIN_URL = env("DJANGO_ADMIN_URL", default="admin/")

# CORS: explicit allow-list only. Credentials allowed for the httpOnly refresh cookie (Phase 3).
CORS_ALLOWED_ORIGINS = env.list("CORS_ALLOWED_ORIGINS", default=[])
CORS_ALLOW_CREDENTIALS = True
CSRF_TRUSTED_ORIGINS = env.list("CSRF_TRUSTED_ORIGINS", default=[])

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ],
    # Secure by default: public endpoints must opt in with AllowAny.
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 12,
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "60/min",
        "user": "240/min",
        "auth": "10/min",       # login / refresh / logout, per client IP
        "register": "10/hour",  # account creation, per client IP
        "booking_create": "20/hour",  # booking requests, per customer
        "payment_submit": "30/hour",  # payment submissions, per customer
        "contact": "10/hour",  # public contact form, per client IP
    },
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
}

# --- JWT authentication -------------------------------------------------------------
# Access token: short-lived, kept in memory by the frontend, sent as "Authorization: Bearer".
# Refresh token: httpOnly cookie scoped to /api/auth/, rotated on every use.
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
    "AUTH_HEADER_TYPES": ("Bearer",),
}
JWT_REFRESH_COOKIE_NAME = "khaza_refresh"
JWT_REFRESH_COOKIE_PATH = "/api/auth/"
# "Lax" works when the API shares a site with the frontend (e.g. api.khazaenterprise.com).
# A different registrable domain (e.g. *.onrender.com) needs "None" (+ Secure) and is
# increasingly blocked by browsers as a third-party cookie.
JWT_REFRESH_COOKIE_SAMESITE = env("JWT_REFRESH_COOKIE_SAMESITE", default="Lax")
JWT_REFRESH_COOKIE_SECURE = env.bool("JWT_REFRESH_COOKIE_SECURE", default=False)

# --- Booking policy ------------------------------------------------------------------
# Customers may cancel Pending/Confirmed bookings until this many hours before pick-up.
BOOKING_CANCELLATION_HOURS = env.int("BOOKING_CANCELLATION_HOURS", default=24)
# Longest rental accepted online (inclusive days); longer rentals go through the office.
BOOKING_MAX_RENTAL_DAYS = env.int("BOOKING_MAX_RENTAL_DAYS", default=90)
# Monthly bookings are capped by calendar anniversaries, not a fixed day count.
BOOKING_MAX_RENTAL_MONTHS = env.int("BOOKING_MAX_RENTAL_MONTHS", default=12)
