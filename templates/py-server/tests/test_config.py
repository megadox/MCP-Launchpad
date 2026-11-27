import pytest
from pydantic import ValidationError

from mcp_launchpad.config import load_settings


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    monkeypatch.chdir(tmp_path)  # ignore any developer .env
    for key in ("MCP_TRANSPORT", "HOST", "PORT", "ALLOWED_HOSTS", "MCP_AUTH_TOKEN", "DATABASE_URL"):
        monkeypatch.delenv(key, raising=False)


def test_defaults() -> None:
    s = load_settings([])
    assert (s.mcp_transport, s.host, s.port, s.mcp_path) == ("stdio", "127.0.0.1", 3000, "/mcp")
    assert s.database_url is None


def test_flags_override_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MCP_TRANSPORT", "stdio")
    s = load_settings(["--transport", "http", "--port=8080"])
    assert (s.mcp_transport, s.port) == ("http", 8080)


def test_empty_strings_are_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("MCP_AUTH_TOKEN", "")
    s = load_settings([])
    assert s.database_url is None and s.mcp_auth_token is None


def test_public_bind_requires_allowed_hosts(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MCP_TRANSPORT", "http")
    monkeypatch.setenv("HOST", "0.0.0.0")
    with pytest.raises(ValidationError, match="ALLOWED_HOSTS"):
        load_settings([])
    monkeypatch.setenv("ALLOWED_HOSTS", "mcp.example.com, localhost")
    assert load_settings([]).allowed_hosts == ["mcp.example.com", "localhost"]


def test_weak_token_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MCP_AUTH_TOKEN", "short")
    with pytest.raises(ValidationError):
        load_settings([])
