import * as z from 'zod';
import pg from 'pg';
import type { McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../logger.js';
import { fail, instrument, ok } from '../tools/helpers.js';
import { checkReadOnlySql } from './sql-guard.js';

export interface QueryResult {
  rows: Record<string, unknown>[];
  columns: string[];
}

/** The only thing the tools need from a database. Swap in a fake for tests. */
export interface ReadOnlyDb {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  close(): Promise<void>;
}

export interface PostgresOptions {
  url: string;
  statementTimeoutMs: number;
  log: Logger;
}

const INT8_OID = 20;

/**
 * node-postgres returns int8 (bigint, count(*), sum of ints) as a string. Return a number when it fits
 * in a JavaScript number exactly, and keep the string otherwise. The Python template does the same.
 */
export function parseInt8(value: string): number | string {
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : value;
}

const pgTypes = {
  getTypeParser: ((oid: number, format?: 'text' | 'binary') =>
    oid === INT8_OID && format !== 'binary' ? parseInt8 : pg.types.getTypeParser(oid, format as 'text')) as typeof pg.types.getTypeParser,
};

/** Every query runs in its own READ ONLY transaction with a statement timeout, then rolls back. */
export function createPostgresDb(opts: PostgresOptions): ReadOnlyDb {
  const pool = new pg.Pool({ connectionString: opts.url, max: 5, idleTimeoutMillis: 30_000, types: pgTypes });
  pool.on('error', (err) => opts.log.error('postgres pool error', { err }));

  return {
    async query(sql, params = []) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN READ ONLY');
        await client.query(`SET LOCAL statement_timeout = ${Math.floor(opts.statementTimeoutMs)}`);
        const res = await client.query(sql, params);
        return { rows: res.rows, columns: res.fields.map((f) => f.name) };
      } finally {
        await client.query('ROLLBACK').catch(() => undefined);
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

const IDENT = /^[A-Za-z_][A-Za-z0-9_$]*$/;

export interface PostgresToolsOptions {
  db: ReadOnlyDb;
  maxRows: number;
  log: Logger;
}

export function registerPostgresTools(server: McpServer, { db, maxRows, log }: PostgresToolsOptions): void {
  const readOnly = { readOnlyHint: true, openWorldHint: false } as const;

  server.registerTool(
    'db_list_tables',
    {
      title: 'List tables',
      description: 'Lists tables and views the connected role can read, optionally filtered by schema.',
      inputSchema: z.object({
        schema: z.string().regex(IDENT).optional().describe('Schema name, e.g. "public". Omit for all non-system schemas.'),
      }),
      annotations: readOnly,
    },
    instrument('db_list_tables', log, async ({ schema }) => {
      const { rows } = await db.query(
        `SELECT table_schema AS schema, table_name AS name, table_type AS type
           FROM information_schema.tables
          WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
            AND ($1::text IS NULL OR table_schema = $1)
          ORDER BY 1, 2`,
        [schema ?? null],
      );
      return ok({ tables: rows }, rows.length ? rows.map((r) => `${r.schema}.${r.name} (${r.type})`).join('\n') : 'No tables found.');
    }),
  );

  server.registerTool(
    'db_describe_table',
    {
      title: 'Describe table',
      description: 'Shows the columns, types and nullability of one table.',
      inputSchema: z.object({
        table: z.string().regex(IDENT).describe('Table name'),
        schema: z.string().regex(IDENT).default('public').describe('Schema name'),
      }),
      annotations: readOnly,
    },
    instrument('db_describe_table', log, async ({ table, schema }) => {
      const { rows } = await db.query(
        `SELECT column_name AS name, data_type AS type, is_nullable = 'YES' AS nullable, column_default AS "default"
           FROM information_schema.columns
          WHERE table_schema = $1 AND table_name = $2
          ORDER BY ordinal_position`,
        [schema, table],
      );
      if (rows.length === 0) return fail(`Table "${schema}.${table}" was not found or is not readable.`);
      return ok({ schema, table, columns: rows });
    }),
  );

  server.registerTool(
    'db_query',
    {
      title: 'Run read-only SQL',
      description:
        `Runs a single read-only SQL statement (SELECT / WITH / VALUES / TABLE) and returns at most ${maxRows} rows. ` +
        'Use $1, $2 … placeholders with "params" instead of inlining values.',
      inputSchema: z.object({
        sql: z.string().min(1).max(20_000).describe('A single SELECT statement'),
        params: z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).max(100).default([]),
      }),
      annotations: readOnly,
    },
    instrument('db_query', log, async ({ sql, params }) => {
      const guard = checkReadOnlySql(sql);
      if (!guard.ok) return fail(guard.reason);

      let result: QueryResult;
      try {
        // Wrap so the row cap is enforced by the database, fetching one extra row to detect truncation.
        result = await db.query(`SELECT * FROM (${guard.sql}) AS launchpad_q LIMIT ${maxRows + 1}`, params);
      } catch (err) {
        // Database errors (syntax, missing column, timeout) are useful to the model; pass the message through.
        const message = err instanceof Error ? err.message : String(err);
        return fail(`Query failed: ${message}`);
      }
      const truncated = result.rows.length > maxRows;
      const rows = truncated ? result.rows.slice(0, maxRows) : result.rows;
      return ok({ columns: result.columns, rows, rowCount: rows.length, truncated });
    }),
  );
}
