"""Configuration from environment variables (and an optional .env file), validated at startup."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

LOOPBACK = {"127.0.0.1", "localhost", "::1"}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    mcp_transport: Literal["stdio", "http"] = "stdio"

    host: str = "127.0.0.1"
    port: int = Field(default=3000, ge=1, le=65535)
    mcp_path: str = "/mcp"
    allowed_hosts: Annotated[list[str], NoDecode] = Field(default_factory=list)
    mcp_auth_token: str | None = Field(default=None, min_length=16)

    log_level: Literal["debug", "info", "warn", "error"] = "info"

    database_url: str | None = None
    db_max_rows: int = Field(default=200, ge=1, le=10_000)
    db_statement_timeout_ms: int = Field(default=5000, ge=100, le=600_000)

    @field_validator("mcp_auth_token", "database_url", mode="before")
    @classmethod
    def _empty_is_none(cls, v: object) -> object:
        return None if isinstance(v, str) and not v.strip() else v

    @field_validator("allowed_hosts", mode="before")
    @classmethod
    def _split_csv(cls, v: object) -> object:
        if isinstance(v, str):
            return [part.strip() for part in v.split(",") if part.strip()]
        return v

    @field_validator("mcp_path")
    @classmethod
    def _leading_slash(cls, v: str) -> str:
        if not v.startswith("/"):
            raise ValueError("must start with '/'")
        return v

    @model_validator(mode="after")
    def _public_bind_needs_allowed_hosts(self) -> Settings:
        if self.mcp_transport == "http" and self.host not in LOOPBACK and not self.allowed_hosts:
            raise ValueError(
                f"HOST={self.host} is not a loopback address; set ALLOWED_HOSTS to protect against DNS rebinding."
            )
        return self


def load_settings(argv: list[str] | None = None, **overrides: object) -> Settings:
    """Reads env/.env, then applies `--transport`, `--host`, `--port` flags."""
    flags = {"--transport": "mcp_transport", "--host": "host", "--port": "port"}
    args = list(argv or [])
    i = 0
    while i < len(args):
        flag, _, inline = args[i].partition("=")
        key = flags.get(flag)
        if key:
            value = inline or (args[i + 1] if i + 1 < len(args) else None)
            if not inline:
                i += 1
            if value is not None:
                overrides[key] = value
        i += 1
    return Settings(**overrides)  # type: ignore[arg-type]
