import { McpServer } from '@modelcontextprotocol/server';
import type { Config } from './config.js';
import type { Logger } from './logger.js';
import type { ReadOnlyDb } from './connectors/postgres.js';
import { registerPostgresTools } from './connectors/postgres.js';
import { registerSystemTools } from './tools/system.js';
import { SERVER_NAME, SERVER_VERSION } from './version.js';

export interface ServerDeps {
  config: Pick<Config, 'MCP_TRANSPORT' | 'DB_MAX_ROWS'>;
  log: Logger;
  /** Shared across requests; created once at startup when DATABASE_URL is set. */
  db?: ReadOnlyDb;
  startedAt?: Date;
}

/**
 * Builds a fully configured MCP server.
 *
 * This is a factory on purpose: in stateless HTTP mode a fresh server is created per request,
 * so anything expensive (DB pools, API clients) lives in `deps` and is shared.
 *
 * ➜ Add your own tools here: write a `registerXxxTools(server, deps)` function under src/tools
 *   or src/connectors and call it below.
 */
export function createServer(deps: ServerDeps): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        'Tools from the MCP Launchpad template. db_* tools are read-only; prefer db_list_tables and ' +
        'db_describe_table before writing a db_query.',
    },
  );

  registerSystemTools(server, {
    transport: deps.config.MCP_TRANSPORT,
    startedAt: deps.startedAt ?? new Date(),
    log: deps.log,
  });

  if (deps.db) {
    registerPostgresTools(server, { db: deps.db, maxRows: deps.config.DB_MAX_ROWS, log: deps.log });
  }

  return server;
}
