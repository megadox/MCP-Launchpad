"""Builds a fully configured MCP server.

➜ Add your own tools: write a `register_xxx_tools(server, ...)` function under tools/ or connectors/
  and call it in `create_server` below.
"""

from __future__ import annotations

import time

from mcp.server.mcpserver import MCPServer

from . import SERVER_NAME, SERVER_VERSION
from .connectors.postgres import ReadOnlyDb, register_postgres_tools
from .tools.system import register_system_tools

INSTRUCTIONS = (
    "Tools from the MCP Launchpad template. db_* tools are read-only; prefer db_list_tables and "
    "db_describe_table before writing a db_query."
)


def create_server(
    *,
    transport: str = "stdio",
    db: ReadOnlyDb | None = None,
    max_rows: int = 200,
    started_at: float | None = None,
) -> MCPServer:
    server = MCPServer(SERVER_NAME, version=SERVER_VERSION, instructions=INSTRUCTIONS)
    register_system_tools(server, transport=transport, started_at=started_at or time.monotonic())
    if db is not None:
        register_postgres_tools(server, db=db, max_rows=max_rows)
    return server
