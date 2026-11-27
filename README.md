# MCP Launchpad

**Ship a production-ready MCP server in an afternoon.**
TypeScript and Python templates for [Model Context Protocol](https://modelcontextprotocol.io) servers that are
meant to run in real environments — not just on your laptop.

[한국어 README](README.ko.md) · [Getting started](docs/en/getting-started.md) · [Adding tools](docs/en/adding-tools.md) · [Deployment](docs/en/deployment.md)

---

## What you get (Lite, MIT)

| | TypeScript | Python |
| --- | --- | --- |
| Official SDK | `@modelcontextprotocol/server` v2 | `mcp` v2 (`MCPServer`) |
| Transports | stdio **and** Streamable HTTP (stateless) — one flag | same |
| Config | validated env / `.env`, fails fast with clear messages | same (pydantic-settings) |
| HTTP hardening | Host/Origin checks (DNS rebinding), optional bearer token, `/healthz` | same |
| Logging | JSON lines on **stderr** (never corrupts stdio) | same |
| Example tools | `server_info`, `current_time`, a resource and a prompt | same |
| Postgres connector | `db_list_tables`, `db_describe_table`, `db_query` — read-only | same (asyncpg) |
| Tests | Vitest, in-memory client + real HTTP | pytest, in-memory client + real HTTP |
| Deploy | Dockerfile, docker-compose with sample DB, GitHub Actions CI | same |

Both templates expose **the same tools with the same argument names**, so clients and docs work with either.

### The read-only database connector, done properly

`db_query` is layered so a single mistake does not become a data incident:

1. **SQL guard** — single statement, must start with `SELECT` / `WITH` / `VALUES` / `TABLE`, rejects
   data-modifying CTEs, `SELECT … INTO`, `FOR UPDATE`. Comments and string literals are stripped first,
   so `'drop table'` inside a string is not a false positive.
2. **`BEGIN READ ONLY`** — every query runs in a read-only transaction that is always rolled back.
3. **`statement_timeout`** — runaway queries are cancelled (default 5 s).
4. **Row cap enforced by the database** — `LIMIT max_rows + 1`, and the result says whether it was truncated.
5. **SELECT-only role** — `deploy/docker/seed.sql` shows how to create one. Use it.

Database errors (syntax, missing column, timeout) are returned to the model so it can fix its query;
anything unexpected is logged server-side and the client gets a generic message.

## Quick start

### TypeScript

```bash
cd templates/ts-server
npm install
npm run build
npm test

# stdio (for Claude Desktop, VS Code, Cursor …)
node dist/index.js

# Streamable HTTP on http://127.0.0.1:3000/mcp
node dist/index.js --transport http
```

### Python

```bash
cd templates/py-server
uv sync --extra postgres
uv run pytest

uv run mcp-launchpad                     # stdio
uv run mcp-launchpad --transport http    # Streamable HTTP
```

### Try it against a sample database

```bash
docker compose -f deploy/docker/docker-compose.yml up --build
# TypeScript → http://localhost:3001/mcp     Python → http://localhost:3002/mcp
npx @modelcontextprotocol/inspector        # connect to either URL
```

Client config examples: [`examples/clients`](examples/clients).

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `MCP_TRANSPORT` | `stdio` | `stdio` or `http` (or `--transport`) |
| `HOST` / `PORT` | `127.0.0.1` / `3000` | HTTP only |
| `MCP_PATH` | `/mcp` | HTTP endpoint path |
| `ALLOWED_HOSTS` | — | **Required** when `HOST` is not loopback. Comma-separated hostnames |
| `MCP_AUTH_TOKEN` | — | ≥ 16 chars. Clients send `Authorization: Bearer <token>` |
| `LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` |
| `DATABASE_URL` | — | Enables the `db_*` tools |
| `DB_MAX_ROWS` | `200` | Row cap for `db_query` |
| `DB_STATEMENT_TIMEOUT_MS` | `5000` | Per-statement timeout |

## Repository layout

```
templates/
  ts-server/        TypeScript template (src/, test/, Dockerfile)
  py-server/        Python template (src/mcp_launchpad/, tests/, Dockerfile)
deploy/docker/      docker-compose.yml + seed.sql (sample data, SELECT-only role)
examples/clients/   Claude Desktop and VS Code configuration
docs/               English and Korean guides
```

## Lite vs Pro

Lite is everything above, free and MIT-licensed. **Pro** adds what you need to pass a security review and
run it for a team: OAuth integration, per-tool role-based permissions, audit logging with field masking,
rate limits, REST and document connectors, Cloudflare Workers and on-prem deployment guides, and video
walkthroughs. *(Coming soon.)*

## License

[MIT](LICENSE)
