"""Read-only Postgres tools: db_list_tables, db_describe_table, db_query."""

from __future__ import annotations

import asyncio
import datetime as dt
import decimal
import logging
import re
import uuid
from dataclasses import dataclass, field
from typing import Annotated, Any, Protocol

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import Field

from .sql_guard import check_read_only_sql

log = logging.getLogger(__name__)

IDENT = r"^[A-Za-z_][A-Za-z0-9_$]*$"
READ_ONLY = ToolAnnotations(read_only_hint=True, open_world_hint=False)


@dataclass
class QueryResult:
    columns: list[str]
    rows: list[dict[str, Any]] = field(default_factory=list)


class ReadOnlyDb(Protocol):
    """The only thing the tools need from a database. Swap in a fake for tests."""

    async def query(self, sql: str, params: list[Any] | None = None) -> QueryResult: ...

    async def close(self) -> None: ...


class DbQueryError(Exception):
    """A database-side error whose message is safe and useful to show the model (syntax, timeout …)."""


def _jsonable(value: Any) -> Any:
    if isinstance(value, decimal.Decimal):
        return str(value)  # keep exact precision, same as node-postgres
    if isinstance(value, (dt.datetime, dt.date, dt.time)):
        return value.isoformat()
    if isinstance(value, dt.timedelta):
        return str(value)
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, (bytes, memoryview)):
        return bytes(value).hex()
    return value


class PostgresDb:
    """asyncpg pool, created lazily inside the running event loop.

    Every query runs in its own READ ONLY transaction with a statement timeout, then rolls back.
    """

    def __init__(self, url: str, statement_timeout_ms: int) -> None:
        self._url = url
        self._timeout_ms = int(statement_timeout_ms)
        self._pool: Any = None
        self._lock = asyncio.Lock()

    async def _get_pool(self) -> Any:
        if self._pool is None:
            async with self._lock:
                if self._pool is None:
                    import asyncpg  # optional dependency: uv sync --extra postgres

                    self._pool = await asyncpg.create_pool(self._url, min_size=0, max_size=5)
        return self._pool

    async def query(self, sql: str, params: list[Any] | None = None) -> QueryResult:
        import asyncpg

        pool = await self._get_pool()
        async with pool.acquire() as conn:
            tr = conn.transaction(readonly=True)
            await tr.start()
            try:
                await conn.execute(f"SET LOCAL statement_timeout = {self._timeout_ms}")
                stmt = await conn.prepare(sql)
                records = await stmt.fetch(*(params or []))
                columns = [a.name for a in stmt.get_attributes()]
            except asyncpg.PostgresError as exc:
                raise DbQueryError(str(exc)) from exc
            finally:
                await tr.rollback()
        return QueryResult(columns, [{k: _jsonable(v) for k, v in r.items()} for r in records])

    async def close(self) -> None:
        if self._pool is not None:
            await self._pool.close()
            self._pool = None


Scalar = str | int | float | bool | None


def register_postgres_tools(server: MCPServer, db: ReadOnlyDb, max_rows: int) -> None:
    @server.tool(title="List tables", annotations=READ_ONLY)
    async def db_list_tables(
        schema: Annotated[str | None, Field(pattern=IDENT, description='Schema name, e.g. "public". Omit for all.')] = None,
    ) -> dict[str, Any]:
        """Lists tables and views the connected role can read, optionally filtered by schema."""
        res = await db.query(
            """SELECT table_schema AS schema, table_name AS name, table_type AS type
                 FROM information_schema.tables
                WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
                  AND ($1::text IS NULL OR table_schema = $1)
                ORDER BY 1, 2""",
            [schema],
        )
        return {"tables": res.rows}

    @server.tool(title="Describe table", annotations=READ_ONLY)
    async def db_describe_table(
        table: Annotated[str, Field(pattern=IDENT, description="Table name")],
        schema: Annotated[str, Field(pattern=IDENT, description="Schema name")] = "public",
    ) -> dict[str, Any]:
        """Shows the columns, types and nullability of one table."""
        res = await db.query(
            """SELECT column_name AS name, data_type AS type, is_nullable = 'YES' AS nullable,
                      column_default AS "default"
                 FROM information_schema.columns
                WHERE table_schema = $1 AND table_name = $2
                ORDER BY ordinal_position""",
            [schema, table],
        )
        if not res.rows:
            raise ToolError(f'Table "{schema}.{table}" was not found or is not readable.')
        return {"schema": schema, "table": table, "columns": res.rows}

    @server.tool(
        title="Run read-only SQL",
        annotations=READ_ONLY,
        description=(
            f"Runs a single read-only SQL statement (SELECT / WITH / VALUES / TABLE) and returns at most "
            f'{max_rows} rows. Use $1, $2 … placeholders with "params" instead of inlining values.'
        ),
    )
    async def db_query(
        sql: Annotated[str, Field(min_length=1, max_length=20_000, description="A single SELECT statement")],
        params: Annotated[list[Scalar], Field(max_length=100)] = [],  # noqa: B006 - pydantic copies defaults
    ) -> dict[str, Any]:
        guard = check_read_only_sql(sql)
        if not guard.ok:
            raise ToolError(guard.reason)
        try:
            # Wrap so the row cap is enforced by the database, fetching one extra row to detect truncation.
            res = await db.query(f"SELECT * FROM ({guard.sql}) AS launchpad_q LIMIT {max_rows + 1}", list(params))
        except DbQueryError as exc:
            raise ToolError(f"Query failed: {exc}") from exc
        truncated = len(res.rows) > max_rows
        rows = res.rows[:max_rows]
        return {"columns": res.columns, "rows": rows, "rowCount": len(rows), "truncated": truncated}

    # Silence "unused" linters: the decorators register the functions.
    del db_list_tables, db_describe_table, db_query
