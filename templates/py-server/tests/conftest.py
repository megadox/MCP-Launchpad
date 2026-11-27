from __future__ import annotations

from typing import Any

import pytest

from mcp_launchpad.connectors.postgres import DbQueryError, QueryResult


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


class FakeDb:
    """Records every SQL statement and returns canned rows."""

    def __init__(self, rows: list[dict[str, Any]] | None = None, fail: Exception | None = None) -> None:
        self.rows = rows or []
        self.fail = fail
        self.calls: list[tuple[str, list[Any] | None]] = []

    async def query(self, sql: str, params: list[Any] | None = None) -> QueryResult:
        self.calls.append((sql, params))
        if self.fail:
            raise self.fail
        return QueryResult(columns=list(self.rows[0]) if self.rows else [], rows=self.rows)

    async def close(self) -> None:
        pass


__all__ = ["FakeDb", "DbQueryError"]
