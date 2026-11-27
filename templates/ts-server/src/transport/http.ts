import { createHash, timingSafeEqual } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import type { NextFunction, Request, Response } from 'express';
import { createMcpExpressApp } from '@modelcontextprotocol/express';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import type { McpServer } from '@modelcontextprotocol/server';
import type { Config } from '../config.js';
import type { Logger } from '../logger.js';
import { SERVER_NAME, SERVER_VERSION } from '../version.js';

export type HttpConfig = Pick<Config, 'HOST' | 'PORT' | 'MCP_PATH' | 'ALLOWED_HOSTS' | 'MCP_AUTH_TOKEN'>;

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Optional shared-secret check. Constant-time comparison; never logs the token. */
function bearerAuth(token: string, log: Logger) {
  const expected = digest(token);
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization ?? '';
    const presented = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (presented && timingSafeEqual(digest(presented), expected)) return next();
    log.warn('unauthorized request', { ip: req.ip, path: req.path });
    res
      .status(401)
      .set('WWW-Authenticate', 'Bearer')
      .json({ jsonrpc: '2.0', error: { code: -32001, message: 'Unauthorized' }, id: null });
  };
}

/**
 * Remote mode: Streamable HTTP, stateless (a fresh server + transport per request).
 * Stateless servers scale horizontally behind any load balancer with no sticky sessions.
 */
export function createHttpApp(createServer: () => McpServer, cfg: HttpConfig, log: Logger) {
  const app = createMcpExpressApp({
    host: cfg.HOST,
    ...(cfg.ALLOWED_HOSTS.length ? { allowedHosts: cfg.ALLOWED_HOSTS } : {}),
  });

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok', name: SERVER_NAME, version: SERVER_VERSION });
  });

  if (cfg.MCP_AUTH_TOKEN) app.use(cfg.MCP_PATH, bearerAuth(cfg.MCP_AUTH_TOKEN, log));

  app.post(cfg.MCP_PATH, async (req, res) => {
    const server = createServer();
    const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      log.error('error handling MCP request', { err });
      if (!res.headersSent) {
        res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
      }
    }
  });

  // Stateless mode keeps no sessions, so there is no SSE stream to open and nothing to delete.
  const methodNotAllowed = (_req: Request, res: Response) => {
    res
      .status(405)
      .set('Allow', 'POST')
      .json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
  };
  app.get(cfg.MCP_PATH, methodNotAllowed);
  app.delete(cfg.MCP_PATH, methodNotAllowed);

  return app;
}

export async function startHttp(
  createServer: () => McpServer,
  cfg: HttpConfig,
  log: Logger,
): Promise<{ server: HttpServer; stop: () => Promise<void> }> {
  const app = createHttpApp(createServer, cfg, log);
  const server = await new Promise<HttpServer>((resolve, reject) => {
    const s = app.listen(cfg.PORT, cfg.HOST, () => resolve(s));
    s.once('error', reject);
  });
  log.info('listening on http', {
    url: `http://${cfg.HOST}:${cfg.PORT}${cfg.MCP_PATH}`,
    auth: cfg.MCP_AUTH_TOKEN ? 'bearer' : 'none',
  });
  if (!cfg.MCP_AUTH_TOKEN && !['127.0.0.1', 'localhost', '::1'].includes(cfg.HOST)) {
    log.warn('HTTP server is reachable from the network without MCP_AUTH_TOKEN');
  }
  return {
    server,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
