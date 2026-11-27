# MCP Launchpad — TypeScript server

```bash
npm install
npm run build
npm test
node dist/index.js                     # stdio
node dist/index.js --transport http    # http://127.0.0.1:3000/mcp
npm run dev                            # watch mode (tsx)
npm run inspect                        # open MCP Inspector against the build
```

| Path | What it is |
| --- | --- |
| `src/index.ts` | Entry point: config → logger → DB → transport, graceful shutdown |
| `src/server.ts` | Server factory — **register your tools here** |
| `src/tools/` | Example tools (`system.ts`) and helpers (`ok`, `fail`, `instrument`) |
| `src/connectors/` | Read-only Postgres tools and the SQL guard |
| `src/transport/` | stdio and Streamable HTTP (auth, host checks, `/healthz`) |
| `test/` | Vitest suites using an in-memory MCP client and a real HTTP server |

See the [repository README](../../README.md) for configuration and [docs](../../docs) for guides.
