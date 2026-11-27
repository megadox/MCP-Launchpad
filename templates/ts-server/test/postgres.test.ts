import { afterEach, describe, expect, it } from 'vitest';
import { parseInt8, type QueryResult, type ReadOnlyDb } from '../src/connectors/postgres.js';
import { connect, textOf } from './helpers.js';

/** Records every SQL statement and returns canned rows. */
function fakeDb(rows: Record<string, unknown>[] = [], fail?: string) {
  const calls: { sql: string; params?: unknown[] }[] = [];
  const db: ReadOnlyDb = {
    async query(sql, params): Promise<QueryResult> {
      calls.push({ sql, params });
      if (fail) throw new Error(fail);
      return { rows, columns: rows[0] ? Object.keys(rows[0]) : [] };
    },
    async close() {},
  };
  return { db, calls };
}

describe('postgres tools', () => {
  let close: (() => Promise<void>) | undefined;
  afterEach(async () => close?.());

  it('registers db tools when a database is configured', async () => {
    const c = await connect({ db: fakeDb().db });
    close = c.close;
    const names = (await c.client.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['db_list_tables', 'db_describe_table', 'db_query']));
  });

  it('db_query wraps the statement with a row cap and passes params', async () => {
    const { db, calls } = fakeDb([{ id: 1 }]);
    const c = await connect({ db, maxRows: 10 });
    close = c.close;
    const res = await c.client.callTool({
      name: 'db_query',
      arguments: { sql: 'SELECT id FROM orders WHERE status = $1;', params: ['paid'] },
    });
    expect(res.isError).toBeFalsy();
    expect(calls[0]!.sql).toBe('SELECT * FROM (SELECT id FROM orders WHERE status = $1) AS launchpad_q LIMIT 11');
    expect(calls[0]!.params).toEqual(['paid']);
    expect(res.structuredContent).toMatchObject({ rowCount: 1, truncated: false });
  });

  it('db_query reports truncation', async () => {
    const rows = Array.from({ length: 4 }, (_, i) => ({ id: i }));
    const c = await connect({ db: fakeDb(rows).db, maxRows: 3 });
    close = c.close;
    const res = await c.client.callTool({ name: 'db_query', arguments: { sql: 'SELECT id FROM t' } });
    expect(res.structuredContent).toMatchObject({ rowCount: 3, truncated: true });
  });

  it('db_query refuses writes without touching the database', async () => {
    const { db, calls } = fakeDb();
    const c = await connect({ db });
    close = c.close;
    const res = await c.client.callTool({ name: 'db_query', arguments: { sql: 'DELETE FROM orders' } });
    expect(res.isError).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('db_query returns database errors to the model as tool errors', async () => {
    const c = await connect({ db: fakeDb([], 'column "nope" does not exist').db });
    close = c.close;
    const res = await c.client.callTool({ name: 'db_query', arguments: { sql: 'SELECT nope FROM t' } });
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain('column "nope" does not exist');
  });

  it('db_describe_table rejects identifiers that are not plain names', async () => {
    const { db, calls } = fakeDb();
    const c = await connect({ db });
    close = c.close;
    const res = await c.client.callTool({ name: 'db_describe_table', arguments: { table: 'x; drop table y' } });
    expect(res.isError).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('unexpected exceptions in list tools do not leak details', async () => {
    const c = await connect({ db: fakeDb([], 'password authentication failed for user "admin"').db });
    close = c.close;
    const res = await c.client.callTool({ name: 'db_list_tables', arguments: {} });
    expect(res.isError).toBe(true);
    expect(textOf(res)).not.toContain('password');
  });

  it('guard error text matches the Python template', async () => {
    const c = await connect({ db: fakeDb().db });
    close = c.close;
    const res = await c.client.callTool({ name: 'db_query', arguments: { sql: 'DELETE FROM orders' } });
    expect(textOf(res)).toBe('Only read queries are allowed (SELECT / WITH / VALUES / TABLE), got "DELETE".');
  });

  it('unexpected error text matches the Python template', async () => {
    const c = await connect({ db: fakeDb([], 'boom').db });
    close = c.close;
    const res = await c.client.callTool({ name: 'db_list_tables', arguments: {} });
    expect(textOf(res)).toBe('Tool "db_list_tables" failed unexpectedly. Check the server log for details.');
  });

  it('int8 values become numbers when safe, strings otherwise (like Python)', () => {
    expect(parseInt8('2')).toBe(2);
    expect(parseInt8(String(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER);
    expect(parseInt8('9007199254740992')).toBe('9007199254740992');
    expect(parseInt8('-9007199254740992')).toBe('-9007199254740992');
  });
});
