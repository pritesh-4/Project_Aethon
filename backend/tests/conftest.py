"""Pytest fixtures for AETHON backend test suite."""

import os
import socket
import tempfile
from collections.abc import Generator
from pathlib import Path

import httpx
import pytest

# Storage must point away from backend/data before app.core.config builds its global settings.
_SESSION_DIR = tempfile.TemporaryDirectory(prefix="aethon-tests-", ignore_cleanup_errors=True)


def _storage_env(root: Path) -> dict[str, str]:
    return {
        "DATA_DIR": str(root),
        "OBSERVATIONS_DIR": str(root / "observations"),
        "TEMP_UPLOAD_DIR": str(root / "tmp"),
        "DB_PATH": str(root / "aethon.db"),
    }


os.environ.update(_storage_env(Path(_SESSION_DIR.name)))

# ruff: noqa: E402
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture(autouse=True)
def isolated_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Give every test its own storage; no test may touch the developer's data."""
    for key, value in _storage_env(tmp_path / "storage").items():
        monkeypatch.setenv(key, value)


@pytest.fixture(autouse=True)
def offline_dns(monkeypatch: pytest.MonkeyPatch) -> None:
    """Resolve every hostname to a public address so tests never wait on real DNS."""
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda host, port, *a, **k: [(socket.AF_INET, 0, 0, "", ("128.32.18.1", port))],
    )


@pytest.fixture(autouse=True)
def offline_http(monkeypatch: pytest.MonkeyPatch) -> None:
    """The archive has a real default address; a test without a mock transport must not use it."""

    async def refuse(self: httpx.AsyncHTTPTransport, request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(f"Tests are offline, but asked for {request.url}")

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", refuse)


@pytest.fixture
def test_settings() -> Settings:
    """Return an isolated test settings instance."""
    return Settings(
        app_name="AETHON Radio Signal Discovery Test API",
        app_version="0.1.0-test",
        environment="test",
        debug=True,
        api_prefix="/api",
        cors_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        log_level="DEBUG",
    )


@pytest.fixture
def client(test_settings: Settings) -> Generator[TestClient, None, None]:
    """Provide a TestClient instance configured with test settings."""
    app = create_app(custom_settings=test_settings)
    with TestClient(app) as test_client:
        yield test_client
