from __future__ import annotations

import pytest
from mcp import Client

from mcp_launchpad.server import create_server

pytestmark = pytest.mark.anyio


def text_of(result) -> str:
    return "".join(getattr(c, "text", "") for c in result.content)


async def test_lists_builtin_tools_without_db() -> None:
    async with Client(create_server()) as client:
        names = sorted(t.name for t in (await client.list_tools()).tools)
    assert names == ["current_time", "server_info"]


async def test_server_info_structured() -> None:
    async with Client(create_server(transport="stdio")) as client:
        res = await client.call_tool("server_info", {})
    assert not res.is_error
    assert res.structured_content["name"] == "mcp-launchpad"
    assert res.structured_content["transport"] == "stdio"


async def test_current_time_good_and_bad_zone() -> None:
    async with Client(create_server()) as client:
        good = await client.call_tool("current_time", {"timeZone": "Asia/Seoul"})
        bad = await client.call_tool("current_time", {"timeZone": "Mars/Olympus"})
    assert not good.is_error
    assert good.structured_content["timeZone"] == "Asia/Seoul"
    assert bad.is_error
    assert "Unknown time zone" in text_of(bad)


async def test_argument_validation() -> None:
    async with Client(create_server()) as client:
        res = await client.call_tool("current_time", {"timeZone": 42})
    assert res.is_error


async def test_resource_and_prompt() -> None:
    async with Client(create_server()) as client:
        about = await client.read_resource("launchpad://about")
        prompt = await client.get_prompt("explore_database", {"topic": "orders"})
    assert "mcp-launchpad" in about.contents[0].text
    assert "orders" in str(prompt.messages)
