import os
import re
from ipaddress import ip_address

from django.core.exceptions import ImproperlyConfigured

from core.config import BASE_DIR
from core.settings import *  # noqa: F403

DEBUG = False
SECRET_KEY = os.environ.get("SECRET_KEY", "")
if len(SECRET_KEY) < 50 or SECRET_KEY.startswith("django-insecure-"):
    raise ImproperlyConfigured("Set a production SECRET_KEY")

hostname_pattern = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?")
public_host = os.environ.get("FOODCALC_PUBLIC_HOST", "")
if not hostname_pattern.fullmatch(public_host):
    raise ImproperlyConfigured("Set FOODCALC_PUBLIC_HOST to the public DNS name")

for variable in ("POSTGRES_DB", "POSTGRES_USER", "POSTGRES_PASSWORD", "POSTGRES_HOST"):
    if not os.environ.get(variable):
        raise ImproperlyConfigured(f"Set {variable} in the production environment")
db_host = os.environ["POSTGRES_HOST"]
if not hostname_pattern.fullmatch(db_host):
    try:
        ip_address(db_host)
    except ValueError as exc:
        raise ImproperlyConfigured("POSTGRES_HOST must be a single DNS name or IP address") from exc

for variable in ("PGHOSTADDR", "PGSERVICE"):
    if os.environ.get(variable):
        raise ImproperlyConfigured(f"Unset {variable} for production PostgreSQL")

ALLOWED_HOSTS = [public_host]
CORS_ALLOWED_ORIGINS = []
CSRF_TRUSTED_ORIGINS = [f"https://{public_host}"]
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_SSL_REDIRECT = True
SECURE_HSTS_SECONDS = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_PROXY_SSL_HEADER = (
    ("HTTP_X_FORWARDED_PROTO", "https") if os.environ.get("TRUST_PROXY_HTTPS") == "true" else None
)

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ["POSTGRES_DB"],
        "USER": os.environ["POSTGRES_USER"],
        "PASSWORD": os.environ["POSTGRES_PASSWORD"],
        "HOST": db_host,
        "PORT": os.environ.get("POSTGRES_PORT", "5432"),
        "OPTIONS": {
            "sslmode": "verify-full",
            "sslrootcert": os.environ.get("POSTGRES_SSLROOTCERT", "system"),
            "channel_binding": "prefer",
            "gssencmode": "disable",
        },
    }
}

hostaddr = os.environ.get("POSTGRES_HOSTADDR")
if hostaddr:
    try:
        DATABASES["default"]["OPTIONS"]["hostaddr"] = str(ip_address(hostaddr))
    except ValueError as exc:
        raise ImproperlyConfigured("POSTGRES_HOSTADDR must be an IP address") from exc
