"""Streamable HTTP mode: stateless, JSON responses, optional bearer token, /healthz."""

from __future__ import annotations

import hashlib
import hmac
import json
import logging

from mcp.server.mcpserver import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from . import SERVER_NAME, SERVER_VERSION
from .config import LOOPBACK, Settings

log = logging.getLogger(__name__)


def _security(settings: Settings) -> TransportSecuritySettings:
    """Host/Origin validation (DNS rebinding protection). Hostnames are expanded to also match any port."""
    hosts = settings.allowed_hosts or (sorted(LOOPBACK | {"[::1]"}) if settings.host in LOOPBACK else [])
    allowed_hosts = [p for h in hosts for p in (h, f"{h}:*")]
    allowed_origins = [p for h in hosts for scheme in ("http", "https") for p in (f"{scheme}://{h}", f"{scheme}://{h}:*")]
    return TransportSecuritySettings(
        enable_dns_rebinding_protection=True, allowed_hosts=allowed_hosts, allowed_origins=allowed_origins
    )


class BearerAuth:
    """Optional shared-secret check on the MCP path. Constant-time comparison; never logs the token."""

    def __init__(self, app: ASGIApp, token: str, path: str) -> None:
        self.app = app
        self.expected = hashlib.sha256(token.encode()).digest()
        self.path = path.rstrip("/")

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["path"].rstrip("/") == self.path:
            headers = dict(scope["headers"])
            value = headers.get(b"authorization", b"").decode("latin-1")
            presented = value[7:] if value.startswith("Bearer ") else ""
            if not (presented and hmac.compare_digest(hashlib.sha256(presented.encode()).digest(), self.expected)):
                client = scope.get("client") or ("?", 0)
                log.warning("unauthorized request", extra={"ip": client[0], "path": scope["path"]})
                body = json.dumps(
                    {"jsonrpc": "2.0", "error": {"code": -32001, "message": "Unauthorized"}, "id": None}
                ).encode()
                await send(
                    {
                        "type": "http.response.start",
                        "status": 401,
                        "headers": [(b"content-type", b"application/json"), (b"www-authenticate", b"Bearer")],
                    }
                )
                await send({"type": "http.response.body", "body": body})
                return
        await self.app(scope, receive, send)


def build_http_app(server: MCPServer, settings: Settings) -> ASGIApp:
    @server.custom_route("/healthz", methods=["GET"], include_in_schema=False)
    async def healthz(_request: Request) -> JSONResponse:
        return JSONResponse({"status": "ok", "name": SERVER_NAME, "version": SERVER_VERSION})

    app: ASGIApp = server.streamable_http_app(
        streamable_http_path=settings.mcp_path,
        stateless_http=True,  # no sessions: scales horizontally behind any load balancer
        json_response=True,
        transport_security=_security(settings),
        host=settings.host,
    )
    if settings.mcp_auth_token:
        app = BearerAuth(app, settings.mcp_auth_token, settings.mcp_path)
    return app
