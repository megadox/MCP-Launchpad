import * as z from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../logger.js';
import { SERVER_NAME, SERVER_VERSION } from '../version.js';
import { fail, instrument, ok } from './helpers.js';

export interface SystemToolsOptions {
  transport: 'stdio' | 'http';
  startedAt: Date;
  log: Logger;
}

/** Example tools, resource and prompt. Replace or extend them with your own. */
export function registerSystemTools(server: McpServer, opts: SystemToolsOptions): void {
  const { log } = opts;

  server.registerTool(
    'server_info',
    {
      title: 'Server info',
      description: 'Returns the name, version, transport and uptime of this MCP server.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    instrument('server_info', log, async () =>
      ok({
        name: SERVER_NAME,
        version: SERVER_VERSION,
        transport: opts.transport,
        uptimeSeconds: Math.round((Date.now() - opts.startedAt.getTime()) / 1000),
        node: process.version,
      }),
    ),
  );

  server.registerTool(
    'current_time',
    {
      title: 'Current time',
      description: 'Returns the current date and time in the given IANA time zone (default UTC).',
      inputSchema: z.object({
        timeZone: z.string().default('UTC').describe('IANA time zone, e.g. "Asia/Seoul" or "America/New_York"'),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    instrument('current_time', log, async ({ timeZone }) => {
      let formatted: string;
      try {
        formatted = new Intl.DateTimeFormat('sv-SE', {
          timeZone,
          dateStyle: 'short',
          timeStyle: 'medium',
          hourCycle: 'h23',
        }).format(new Date());
      } catch {
        return fail(`Unknown time zone "${timeZone}". Use an IANA name such as "Asia/Seoul".`);
      }
      return ok({ timeZone, localTime: formatted, iso: new Date().toISOString() }, `${formatted} (${timeZone})`);
    }),
  );

  server.registerResource(
    'about',
    'launchpad://about',
    {
      title: 'About this server',
      description: 'What this server is and which tools it exposes.',
      mimeType: 'text/markdown',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: [
            `# ${SERVER_NAME} ${SERVER_VERSION}`,
            '',
            'Built from the MCP Launchpad template.',
            '',
            '- `server_info` — server metadata',
            '- `current_time` — time in any time zone',
            '- `db_*` — read-only Postgres tools (when DATABASE_URL is set)',
          ].join('\n'),
        },
      ],
    }),
  );

  server.registerPrompt(
    'explore_database',
    {
      title: 'Explore the database',
      description: 'Guides the model through listing tables, describing one, and sampling rows.',
      argsSchema: z.object({ topic: z.string().describe('What you want to find out') }),
    },
    ({ topic }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `I want to learn about: ${topic}\n\n` +
              'Use db_list_tables first, then db_describe_table on the relevant tables, ' +
              'then db_query with a LIMIT to look at sample rows. Explain what you find.',
          },
        },
      ],
    }),
  );
}
