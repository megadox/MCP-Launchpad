"""Result helpers shared by every tool — the Python twin of ts-server/src/tools/helpers.ts.

Tools return `CallToolResult` directly instead of raising `ToolError`, so the model sees exactly the
same text from both templates (the SDK would otherwise prefix "Error executing tool <name>: ").
"""

from __future__ import annotations

import functools
import json
import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any, ParamSpec

from mcp.types import CallToolResult, TextContent

log = logging.getLogger("mcp_launchpad.tools")

P = ParamSpec("P")


def ok(data: dict[str, Any], text: str | None = None) -> CallToolResult:
    """Successful result carrying both human-readable text and machine-readable JSON."""
    body = text if text is not None else json.dumps(data, indent=2, ensure_ascii=False)
    return CallToolResult(content=[TextContent(type="text", text=body)], structured_content=data)


def fail(message: str) -> CallToolResult:
    """A tool-level error the model can read and recover from."""
    return CallToolResult(content=[TextContent(type="text", text=message)], is_error=True)


def instrument(
    name: str,
) -> Callable[[Callable[P, Awaitable[CallToolResult]]], Callable[P, Awaitable[CallToolResult]]]:
    """Times every call, and turns unexpected exceptions into a generic error result.

    Internal details stay in the server log rather than leaking to the client.
    """

    def decorate(fn: Callable[P, Awaitable[CallToolResult]]) -> Callable[P, Awaitable[CallToolResult]]:
        @functools.wraps(fn)
        async def wrapper(*args: P.args, **kwargs: P.kwargs) -> CallToolResult:
            started = time.perf_counter()
            try:
                result = await fn(*args, **kwargs)
            except Exception:
                ms = round((time.perf_counter() - started) * 1000)
                log.exception("tool call failed", extra={"tool": name, "ms": ms})
                return fail(f'Tool "{name}" failed unexpectedly. Check the server log for details.')
            ms = round((time.perf_counter() - started) * 1000)
            log.info("tool call", extra={"tool": name, "ms": ms, "isError": bool(result.is_error)})
            return result

        return wrapper

    return decorate
