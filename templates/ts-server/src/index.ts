#!/usr/bin/env node
import { loadConfig } from './config.js';
import { createLogger } from './logger.js';
import { createServer } from './server.js';
import { createPostgresDb, type ReadOnlyDb } from './connectors/postgres.js';
import { startStdio } from './transport/stdio.js';
import { startHttp } from './transport/http.js';

async function main() {
  const config = loadConfig();
  const log = createLogger(config.LOG_LEVEL, { transport: config.MCP_TRANSPORT });
  const startedAt = new Date();

  let db: ReadOnlyDb | undefined;
  if (config.DATABASE_URL) {
    db = createPostgresDb({ url: config.DATABASE_URL, statementTimeoutMs: config.DB_STATEMENT_TIMEOUT_MS, log });
    log.info('postgres connector enabled', { maxRows: config.DB_MAX_ROWS });
  }

  const build = () => createServer({ config, log, db, startedAt });

  let stop: () => Promise<void>;
  if (config.MCP_TRANSPORT === 'http') {
    ({ stop } = await startHttp(build, config, log));
  } else {
    stop = await startStdio(build(), log);
  }

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info('shutting down', { signal });
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    await stop().catch((err) => log.error('error during shutdown', { err }));
    await db?.close().catch((err) => log.error('error closing database', { err }));
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  // In stdio mode the client closing our stdin means it is done with us.
  if (config.MCP_TRANSPORT === 'stdio') process.stdin.on('end', () => void shutdown('stdin closed'));
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
