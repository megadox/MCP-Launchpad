from __future__ import annotations

import pytest
from mcp import Client

from mcp_launchpad.server import create_server

from .conftest import DbQueryError, FakeDb

pytestmark = pytest.mark.anyio


def text_of(result) -> str:
    return "".join(getattr(c, "text", "") for c in result.content)


async def test_registers_db_tools() -> None:
    async with Client(create_server(db=FakeDb())) as client:
        names = {t.name for t in (await client.list_tools()).tools}
    assert {"db_list_tables", "db_describe_table", "db_query"} <= names


async def test_query_wraps_with_row_cap_and_params() -> None:
    db = FakeDb([{"id": 1}])
    async with Client(create_server(db=db, max_rows=10)) as client:
        res = await client.call_tool(
            "db_query", {"sql": "SELECT id FROM orders WHERE status = $1;", "params": ["paid"]}
        )
    assert not res.is_error
    sql, params = db.calls[0]
    assert sql == "SELECT * FROM (SELECT id FROM orders WHERE status = $1) AS launchpad_q LIMIT 11"
    assert params == ["paid"]
    assert res.structured_content["rowCount"] == 1
    assert res.structured_content["truncated"] is False


async def test_query_reports_truncation() -> None:
    db = FakeDb([{"id": i} for i in range(4)])
    async with Client(create_server(db=db, max_rows=3)) as client:
        res = await client.call_tool("db_query", {"sql": "SELECT id FROM t"})
    assert res.structured_content["rowCount"] == 3
    assert res.structured_content["truncated"] is True


async def test_query_refuses_writes_without_touching_db() -> None:
    db = FakeDb()
    async with Client(create_server(db=db)) as client:
        res = await client.call_tool("db_query", {"sql": "DELETE FROM orders"})
    assert res.is_error
    assert db.calls == []


async def test_query_returns_db_errors_to_model() -> None:
    db = FakeDb(fail=DbQueryError('column "nope" does not exist'))
    async with Client(create_server(db=db)) as client:
        res = await client.call_tool("db_query", {"sql": "SELECT nope FROM t"})
    assert res.is_error
    assert 'column "nope" does not exist' in text_of(res)


async def test_describe_rejects_non_identifiers() -> None:
    db = FakeDb()
    async with Client(create_server(db=db)) as client:
        res = await client.call_tool("db_describe_table", {"table": "x; drop table y"})
    assert res.is_error
    assert db.calls == []


async def test_unexpected_errors_do_not_leak() -> None:
    db = FakeDb(fail=RuntimeError('password authentication failed for user "admin"'))
    async with Client(create_server(db=db)) as client:
        res = await client.call_tool("db_list_tables", {})
    assert res.is_error
    assert "password" not in text_of(res)
