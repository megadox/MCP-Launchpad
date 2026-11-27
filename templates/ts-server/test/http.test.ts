import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { silentLogger } from '../src/logger.js';
import { createServer } from '../src/server.js';
import { createHttpApp, type HttpConfig } from '../src/transport/http.js';

const TOKEN = 'test-token-0123456789abcdef';

async function listen(cfg: Partial<HttpConfig> = {}) {
  const full: HttpConfig = { HOST: '127.0.0.1', PORT: 0, MCP_PATH: '/mcp', ALLOWED_HOSTS: [], ...cfg };
  const app = createHttpApp(
    () => createServer({ config: { MCP_TRANSPORT: 'http', DB_MAX_ROWS: 10 }, log: silentLogger }),
    full,
    silentLogger,
  );
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${port}` };
}

describe('streamable HTTP transport', () => {
  let server: Server | undefined;
  afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

  it('serves /healthz', async () => {
    const s = await listen();
    server = s.server;
    const res = await fetch(`${s.base}/healthz`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok' });
  });

  it('handles MCP calls end to end', async () => {
    const s = await listen();
    server = s.server;
    const client = new Client({ name: 'http-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${s.base}/mcp`)));
    const res = await client.callTool({ name: 'server_info', arguments: {} });
    expect(res.structuredContent).toMatchObject({ transport: 'http' });
    await client.close();
  });

  it('rejects requests without the bearer token when one is configured', async () => {
    const s = await listen({ MCP_AUTH_TOKEN: TOKEN });
    server = s.server;
    const res = await fetch(`${s.base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(401);
  });

  it('accepts requests with the bearer token', async () => {
    const s = await listen({ MCP_AUTH_TOKEN: TOKEN });
    server = s.server;
    const client = new Client({ name: 'http-test', version: '0.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${s.base}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } },
      }),
    );
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(0);
    await client.close();
  });

  it('returns 405 for GET in stateless mode', async () => {
    const s = await listen();
    server = s.server;
    const res = await fetch(`${s.base}/mcp`, { headers: { accept: 'text/event-stream' } });
    expect(res.status).toBe(405);
  });
});
