import pytest

from mcp_launchpad.connectors.sql_guard import check_read_only_sql


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT 1",
        "select * from orders where note = 'drop table x; delete'",
        "WITH t AS (SELECT 1 AS a) SELECT a FROM t",
        'SELECT "comment", "lock" FROM posts',
        "SELECT comment FROM posts -- delete everything",
        "SELECT $$; insert $$ AS s",
        "VALUES (1), (2)",
        "TABLE orders",
        "SELECT 1;",
    ],
)
def test_allows(sql: str) -> None:
    assert check_read_only_sql(sql).ok


@pytest.mark.parametrize(
    ("sql", "reason"),
    [
        ("", "empty"),
        ("DELETE FROM orders", "Only read queries"),
        ("SELECT 1; DROP TABLE orders", "single statement"),
        ("WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d", "DELETE"),
        ("SELECT * INTO backup FROM orders", "INTO"),
        ("SELECT * FROM orders FOR UPDATE", "Row-locking"),
        ("/* hi */ UPDATE orders SET a = 1", "Only read queries"),
    ],
)
def test_rejects(sql: str, reason: str) -> None:
    res = check_read_only_sql(sql)
    assert not res.ok
    assert reason in res.reason
