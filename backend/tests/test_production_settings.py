import runpy

import pytest
from django.core.exceptions import ImproperlyConfigured
from django.db.utils import ConnectionHandler
from django.http import HttpResponse
from django.middleware.security import SecurityMiddleware
from django.test import RequestFactory, override_settings


@pytest.fixture
def production_env(monkeypatch: pytest.MonkeyPatch) -> pytest.MonkeyPatch:
    for variable in ("PGHOSTADDR", "PGSERVICE", "POSTGRES_HOSTADDR", "TRUST_PROXY_HTTPS"):
        monkeypatch.delenv(variable, raising=False)
    env = {
        "SECRET_KEY": "a" * 50,
        "FOODCALC_PUBLIC_HOST": "foodcalc.example.test",
        "POSTGRES_DB": "catalog_example",
        "POSTGRES_USER": "catalog_role",
        "POSTGRES_PASSWORD": "placeholder",
        "POSTGRES_HOST": "db.example.test",
        "POSTGRES_PORT": "5433",
        "POSTGRES_SSLROOTCERT": "/run/ca/example.pem",
        "USE_SQLITE": "True",
    }
    for variable, value in env.items():
        monkeypatch.setenv(variable, value)
    return monkeypatch


@pytest.mark.parametrize("address", [None, "192.0.2.17"])
def test_managed_postgres_parameters_without_provider_specific_options(
    production_env: pytest.MonkeyPatch, address: str | None
) -> None:
    if address:
        production_env.setenv("POSTGRES_HOSTADDR", address)

    production = runpy.run_module("core.production")
    db = ConnectionHandler(production["DATABASES"])["default"]
    params = db.get_connection_params()

    assert db.vendor == "postgresql"
    assert params["host"] == "db.example.test"
    assert params.get("hostaddr") == address
    assert params["port"] == "5433"
    assert params["dbname"] == "catalog_example"
    assert params["user"] == "catalog_role"
    assert params["sslmode"] == "verify-full"
    assert params["sslrootcert"] == "/run/ca/example.pem"
    assert params["gssencmode"] == "disable"
    assert params["channel_binding"] == "prefer"
    assert {"keepalives", "tcp_user_timeout"}.isdisjoint(params)


@pytest.mark.parametrize(
    ("variable", "value"),
    [
        ("PGHOSTADDR", "192.0.2.18"),
        ("PGSERVICE", "unknown"),
        ("POSTGRES_HOSTADDR", "db.example.test"),
    ],
)
def test_rejects_unexpected_database_route_overrides(
    production_env: pytest.MonkeyPatch, variable: str, value: str
) -> None:
    production_env.setenv(variable, value)

    with pytest.raises(ImproperlyConfigured, match=variable):
        runpy.run_module("core.production")


@pytest.mark.parametrize("host", ["/var/run/postgresql", "@postgres", "db.example.test,/tmp"])
def test_production_rejects_socket_hosts(production_env: pytest.MonkeyPatch, host: str) -> None:
    production_env.setenv("POSTGRES_HOST", host)

    with pytest.raises(ImproperlyConfigured, match="POSTGRES_HOST"):
        runpy.run_module("core.production")


@pytest.mark.parametrize(("trust_proxy", "status"), [("false", 301), ("true", 200)])
def test_https_redirect_requires_configured_proxy_trust(
    production_env: pytest.MonkeyPatch, rf: RequestFactory, trust_proxy: str, status: int
) -> None:
    production_env.setenv("TRUST_PROXY_HTTPS", trust_proxy)
    production = runpy.run_module("core.production")

    with override_settings(
        ALLOWED_HOSTS=production["ALLOWED_HOSTS"],
        SECURE_SSL_REDIRECT=production["SECURE_SSL_REDIRECT"],
        SECURE_PROXY_SSL_HEADER=production["SECURE_PROXY_SSL_HEADER"],
    ):
        request = rf.get(
            "/api/openapi.json", HTTP_HOST="foodcalc.example.test", HTTP_X_FORWARDED_PROTO="https"
        )
        response = SecurityMiddleware(lambda _: HttpResponse())(request)

    assert response.status_code == status
