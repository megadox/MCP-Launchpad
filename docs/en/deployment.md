# Deployment

Both templates serve **stateless Streamable HTTP**: each request gets a fresh server instance, so you can run
any number of replicas behind a load balancer with no sticky sessions.

## Docker

```bash
docker build -t mcp-launchpad-ts templates/ts-server
docker run --rm -p 3000:3000 \
  -e ALLOWED_HOSTS=mcp.example.com,localhost,127.0.0.1 \
  -e MCP_AUTH_TOKEN="$(openssl rand -hex 32)" \
  -e DATABASE_URL=postgresql://mcp_reader:…@db:5432/app \
  mcp-launchpad-ts
```

The images run as a non-root user, listen on `0.0.0.0:3000`, and include a `HEALTHCHECK` on `/healthz`.

## Checklist before exposing a server

- [ ] `MCP_AUTH_TOKEN` set (or put the server behind an authenticating gateway)
- [ ] `ALLOWED_HOSTS` lists exactly the hostnames clients use
- [ ] TLS terminated in front of the server (reverse proxy, load balancer, or platform)
- [ ] Database URL uses a **SELECT-only** role
- [ ] `DB_STATEMENT_TIMEOUT_MS` and `DB_MAX_ROWS` sized for your data
- [ ] Logs (stderr, JSON) shipped to your log platform

## Reverse proxy (nginx)

```nginx
location /mcp {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_http_version 1.1;
    proxy_buffering off;   # let streamed responses through
}
```

Single shared tokens are fine for a team tool. For per-user access, OAuth and per-tool permissions are part of
MCP Launchpad Pro.
