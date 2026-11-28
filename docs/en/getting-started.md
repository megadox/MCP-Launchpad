# Getting started

## Requirements

- TypeScript template: Node.js 22.12 or later
- Python template: Python 3.11 or later and [uv](https://docs.astral.sh/uv/)
- Optional: Docker, PostgreSQL

## 1. Run the tests

```bash
cd templates/ts-server && npm install && npm test
cd templates/py-server && uv sync --extra postgres && uv run pytest
```

## 2. Connect a client over stdio

Build the TypeScript server (`npm run build`), then add it to your client.

**Claude Desktop** — edit `claude_desktop_config.json` (see [`examples/clients`](../../examples/clients)):

```json
{
  "mcpServers": {
    "launchpad": { "command": "node", "args": ["/absolute/path/to/templates/ts-server/dist/index.js"] }
  }
}
```

**VS Code** — copy [`examples/clients/vscode-mcp.json`](../../examples/clients/vscode-mcp.json) to `.vscode/mcp.json`.

For the Python server use `uv --directory /absolute/path/to/templates/py-server run mcp-launchpad`.

## 3. Run over HTTP

```bash
node dist/index.js --transport http          # TypeScript
uv run mcp-launchpad --transport http        # Python
curl http://127.0.0.1:3000/healthz
```

Inspect it interactively with `npx @modelcontextprotocol/inspector` and connect to `http://127.0.0.1:3000/mcp`.

## 4. Turn on the database tools

```bash
cp .env.example .env
# set DATABASE_URL=postgresql://mcp_reader:mcp_reader@localhost:5433/launchpad
```

No database handy? `docker compose -f deploy/docker/docker-compose.yml up postgres` starts one with sample data
and a SELECT-only `mcp_reader` role.

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| Client shows "connection closed" right after start | Something wrote to **stdout**. Log to stderr only. |
| `Invalid configuration: ALLOWED_HOSTS` | You bound HTTP to a non-loopback `HOST`. List the hostnames clients use. |
| HTTP `403` / `421` | The request's `Host` or `Origin` is not in `ALLOWED_HOSTS`. |
| HTTP `401` | `MCP_AUTH_TOKEN` is set and the client did not send `Authorization: Bearer …`. |
| `db_*` tools missing | `DATABASE_URL` is empty (Python: also run `uv sync --extra postgres`). |
