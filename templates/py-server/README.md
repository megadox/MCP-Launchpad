# MCP Launchpad — Python server

```bash
uv sync --extra postgres
uv run pytest
uv run mcp-launchpad                     # stdio
uv run mcp-launchpad --transport http    # http://127.0.0.1:3000/mcp
```

| Path | What it is |
| --- | --- |
| `src/mcp_launchpad/__main__.py` | Entry point: config → logging → DB → transport |
| `src/mcp_launchpad/server.py` | Server factory — **register your tools here** |
| `src/mcp_launchpad/tools/` | Example tools, resource and prompt |
| `src/mcp_launchpad/connectors/` | Read-only Postgres tools (asyncpg) and the SQL guard |
| `src/mcp_launchpad/http_app.py` | Streamable HTTP app (auth, host checks, `/healthz`) |
| `tests/` | pytest suites using an in-memory MCP client and a real HTTP server |

See the [repository README](../../README.md) for configuration and [docs](../../docs) for guides.
