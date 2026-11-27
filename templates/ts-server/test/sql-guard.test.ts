import { describe, expect, it } from 'vitest';
import { checkReadOnlySql } from '../src/connectors/sql-guard.js';

describe('checkReadOnlySql', () => {
  it.each([
    'SELECT 1',
    'select * from orders where note = \'drop table x; delete\'',
    'WITH t AS (SELECT 1 AS a) SELECT a FROM t',
    'SELECT "comment", "lock" FROM posts',
    'SELECT comment FROM posts -- delete everything',
    'SELECT $$; insert $$ AS s',
    'VALUES (1), (2)',
    'TABLE orders',
    'SELECT 1;',
  ])('allows %s', (sql) => {
    expect(checkReadOnlySql(sql).ok).toBe(true);
  });

  it.each([
    ['', 'empty'],
    ['DELETE FROM orders', 'Only read queries'],
    ['SELECT 1; DROP TABLE orders', 'single statement'],
    ['WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d', 'DELETE'],
    ['SELECT * INTO backup FROM orders', 'INTO'],
    ['SELECT * FROM orders FOR UPDATE', 'Row-locking'],
    ['/* hi */ UPDATE orders SET a = 1', 'Only read queries'],
  ])('rejects %s', (sql, reason) => {
    const res = checkReadOnlySql(sql);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toContain(reason);
  });
});
