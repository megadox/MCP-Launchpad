import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import type { McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../logger.js';

/** Local mode: the client launches this process and talks over stdin/stdout. */
export async function startStdio(server: McpServer, log: Logger): Promise<() => Promise<void>> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log.info('listening on stdio');
  return () => server.close();
}
