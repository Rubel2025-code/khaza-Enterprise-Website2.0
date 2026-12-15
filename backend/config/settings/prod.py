import os

from .base import *  # noqa: F401,F403
from .base import env

DEBUG = False

# Required in production; Render also injects RENDER_EXTERNAL_HOSTNAME.
ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS")
_render_host = os.environ.get("RENDER_EXTERNAL_HOSTNAME")
if _render_host:
    ALLOWED_HOSTS.append(_render_host)

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = True
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_HSTS_SECONDS = env.int("SECURE_HSTS_SECONDS", default=3600)  # raise once HTTPS is proven
SECURE_HSTS_INCLUDE_SUBDOMAINS = False
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"

# The refresh cookie must never travel over plain HTTP in production.
JWT_REFRESH_COOKIE_SECURE = True
