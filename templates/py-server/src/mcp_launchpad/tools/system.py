"""Example tools, resource and prompt. Replace or extend them with your own."""

from __future__ import annotations

import platform
import time
from datetime import UTC, datetime
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from mcp.server.mcpserver import MCPServer
from mcp.types import CallToolResult, ToolAnnotations
from pydantic import Field

from .. import SERVER_NAME, SERVER_VERSION
from .helpers import fail, instrument, ok

READ_ONLY = ToolAnnotations(read_only_hint=True, open_world_hint=False)


def register_system_tools(server: MCPServer, transport: str, started_at: float) -> None:
    @server.tool(title="Server info", annotations=READ_ONLY)
    @instrument("server_info")
    async def server_info() -> CallToolResult:
        """Returns the name, version, transport and uptime of this MCP server."""
        return ok({
            "name": SERVER_NAME,
            "version": SERVER_VERSION,
            "transport": transport,
            "uptimeSeconds": round(time.monotonic() - started_at),
            "python": platform.python_version(),
        })

    @server.tool(title="Current time", annotations=READ_ONLY)
    @instrument("current_time")
    async def current_time(
        # camelCase on purpose: the argument name is part of the tool's public schema,
        # and it matches the TypeScript template.
        timeZone: Annotated[  # noqa: N803
            str, Field(description='IANA time zone, e.g. "Asia/Seoul" or "America/New_York"')
        ] = "UTC",
    ) -> CallToolResult:
        """Returns the current date and time in the given IANA time zone (default UTC)."""
        try:
            tz = ZoneInfo(timeZone)
        except (ZoneInfoNotFoundError, ValueError):
            return fail(f'Unknown time zone "{timeZone}". Use an IANA name such as "Asia/Seoul".')
        now = datetime.now(UTC)
        local = now.astimezone(tz).strftime("%Y-%m-%d %H:%M:%S")
        iso = now.isoformat(timespec="milliseconds").replace("+00:00", "Z")
        return ok({"timeZone": timeZone, "localTime": local, "iso": iso}, f"{local} ({timeZone})")

    @server.resource("launchpad://about", name="about", title="About this server", mime_type="text/markdown")
    def about() -> str:
        """What this server is and which tools it exposes."""
        return "\n".join(
            [
                f"# {SERVER_NAME} {SERVER_VERSION}",
                "",
                "Built from the MCP Launchpad template.",
                "",
                "- `server_info` — server metadata",
                "- `current_time` — time in any time zone",
                "- `db_*` — read-only Postgres tools (when DATABASE_URL is set)",
            ]
        )

    @server.prompt(title="Explore the database")
    def explore_database(topic: str) -> str:
        """Guides the model through listing tables, describing one, and sampling rows."""
        return (
            f"I want to learn about: {topic}\n\n"
            "Use db_list_tables first, then db_describe_table on the relevant tables, "
            "then db_query with a LIMIT to look at sample rows. Explain what you find."
        )

    del server_info, current_time, about, explore_database
