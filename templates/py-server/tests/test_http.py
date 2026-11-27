from __future__ import annotations

import socket
import threading
import time
from collections.abc import Iterator

import httpx
import pytest
import uvicorn
from mcp import Client

from mcp_launchpad.config import Settings
from mcp_launchpad.http_app import build_http_app
from mcp_launchpad.server import create_server

TOKEN = "test-token-0123456789abcdef"


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture
def serve() -> Iterator:
    servers: list[uvicorn.Server] = []

    def start(**kw) -> str:
        port = _free_port()
        settings = Settings(mcp_transport="http", host="127.0.0.1", port=port, **kw)
        app = build_http_app(create_server(transport="http"), settings)
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_config=None))
        threading.Thread(target=server.run, daemon=True).start()
        deadline = time.time() + 10
        while not server.started and time.time() < deadline:
            time.sleep(0.05)
        servers.append(server)
        return f"http://127.0.0.1:{port}"

    yield start
    for s in servers:
        s.should_exit = True


def test_healthz(serve) -> None:
    base = serve()
    r = httpx.get(f"{base}/healthz")
    assert r.status_code == 200 and r.json()["status"] == "ok"


@pytest.mark.anyio
async def test_mcp_over_http(serve) -> None:
    base = serve()
    async with Client(f"{base}/mcp") as client:
        res = await client.call_tool("server_info", {})
    assert res.structured_content["transport"] == "http"


def test_rejects_missing_token(serve) -> None:
    base = serve(mcp_auth_token=TOKEN)
    r = httpx.post(
        f"{base}/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
        headers={"accept": "application/json, text/event-stream"},
    )
    assert r.status_code == 401


@pytest.mark.anyio
async def test_accepts_token(serve) -> None:
    base = serve(mcp_auth_token=TOKEN)
    http = httpx.AsyncClient(headers={"Authorization": f"Bearer {TOKEN}"})
    from mcp.client.streamable_http import streamable_http_client

    async with Client(streamable_http_client(f"{base}/mcp", http_client=http)) as client:
        tools = (await client.list_tools()).tools
    assert tools


def test_rejects_foreign_host_header(serve) -> None:
    base = serve()
    r = httpx.post(
        f"{base}/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
        headers={"host": "evil.example", "accept": "application/json, text/event-stream"},
    )
    assert r.status_code in (403, 421)
