import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { silentLogger } from '../src/logger.js';
import { createServer } from '../src/server.js';
import type { ReadOnlyDb } from '../src/connectors/postgres.js';

/** Connects a real MCP client to a server in-process — no network, no subprocess. */
export async function connect(opts: { db?: ReadOnlyDb; maxRows?: number } = {}) {
  const server = createServer({
    config: { MCP_TRANSPORT: 'stdio', DB_MAX_ROWS: opts.maxRows ?? 200 },
    log: silentLogger,
    db: opts.db,
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  await client.connect(clientSide);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

export function textOf(result: unknown): string {
  const content = (result as { content?: { type: string; text?: string }[] }).content ?? [];
  return content.map((c) => c.text ?? '').join('');
}
