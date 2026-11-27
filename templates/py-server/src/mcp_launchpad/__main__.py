"""Entry point: `mcp-launchpad [--transport stdio|http] [--host H] [--port N]` or `python -m mcp_launchpad`."""

from __future__ import annotations

import asyncio
import logging
import sys
import time

from pydantic import ValidationError

from .config import LOOPBACK, Settings, load_settings
from .connectors.postgres import PostgresDb
from .log import setup_logging
from .server import create_server

log = logging.getLogger("mcp_launchpad")


async def _serve(settings: Settings) -> None:
    db = None
    if settings.database_url:
        db = PostgresDb(settings.database_url, settings.db_statement_timeout_ms)
        log.info("postgres connector enabled", extra={"maxRows": settings.db_max_rows})

    server = create_server(
        transport=settings.mcp_transport, db=db, max_rows=settings.db_max_rows, started_at=time.monotonic()
    )
    try:
        if settings.mcp_transport == "http":
            import uvicorn

            from .http_app import build_http_app

            app = build_http_app(server, settings)
            log.info(
                "listening on http",
                extra={
                    "url": f"http://{settings.host}:{settings.port}{settings.mcp_path}",
                    "auth": "bearer" if settings.mcp_auth_token else "none",
                },
            )
            if not settings.mcp_auth_token and settings.host not in LOOPBACK:
                log.warning("HTTP server is reachable from the network without MCP_AUTH_TOKEN")
            config = uvicorn.Config(app, host=settings.host, port=settings.port, log_config=None, access_log=False)
            await uvicorn.Server(config).serve()
        else:
            log.info("listening on stdio")
            await server.run_stdio_async()
    finally:
        if db is not None:
            await db.close()


def main(argv: list[str] | None = None) -> None:
    try:
        settings = load_settings(sys.argv[1:] if argv is None else argv)
    except ValidationError as exc:
        details = "\n".join(f"  - {'.'.join(map(str, e['loc'])) or '(root)'}: {e['msg']}" for e in exc.errors())
        sys.stderr.write(f"Invalid configuration:\n{details}\n")
        raise SystemExit(1) from None
    setup_logging(settings.log_level)
    try:
        asyncio.run(_serve(settings))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
