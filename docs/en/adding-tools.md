# Adding your own tools

Keep each group of tools in its own module with a single `register…` function, and call it from the server
factory. Tools get their dependencies (DB pools, API clients) passed in — never create them per call.

## TypeScript

`src/tools/weather.ts`:

```ts
import * as z from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../logger.js';
import { fail, instrument, ok } from './helpers.js';

export function registerWeatherTools(server: McpServer, deps: { log: Logger; apiKey: string }) {
  server.registerTool(
    'get_forecast',
    {
      title: 'Weather forecast',
      description: 'Daily forecast for a city. Use when the user asks about upcoming weather.',
      inputSchema: z.object({
        city: z.string().min(1).describe('City name, e.g. "Seoul"'),
        days: z.number().int().min(1).max(7).default(3),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    instrument('get_forecast', deps.log, async ({ city, days }) => {
      const res = await fetch(`https://api.example.com/forecast?q=${encodeURIComponent(city)}&days=${days}`, {
        headers: { authorization: `Bearer ${deps.apiKey}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 404) return fail(`No forecast for "${city}". Check the spelling.`);
      if (!res.ok) throw new Error(`forecast API ${res.status}`);
      return ok((await res.json()) as Record<string, unknown>);
    }),
  );
}
```

Register it in `src/server.ts`: `registerWeatherTools(server, { log: deps.log, apiKey: … })`.

## Python

`src/mcp_launchpad/tools/weather.py`:

```python
from typing import Annotated, Any

import httpx
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import Field


def register_weather_tools(server: MCPServer, api_key: str) -> None:
    @server.tool(title="Weather forecast", annotations=ToolAnnotations(read_only_hint=True))
    async def get_forecast(
        city: Annotated[str, Field(min_length=1, description='City name, e.g. "Seoul"')],
        days: Annotated[int, Field(ge=1, le=7)] = 3,
    ) -> dict[str, Any]:
        """Daily forecast for a city. Use when the user asks about upcoming weather."""
        async with httpx.AsyncClient(timeout=10) as http:
            r = await http.get("https://api.example.com/forecast", params={"q": city, "days": days},
                               headers={"authorization": f"Bearer {api_key}"})
        if r.status_code == 404:
            raise ToolError(f'No forecast for "{city}". Check the spelling.')
        r.raise_for_status()
        return r.json()
```

## Rules of thumb

- **Description = when to use it.** The model picks tools by their descriptions.
- **Validate in the schema**, not in the handler: ranges, patterns, enums.
- **Anticipated failures → tool errors** (`fail(...)` / `ToolError`) with a message the model can act on.
  Unexpected exceptions are caught for you and their details stay in the server log.
- **Return structured data.** Both templates send JSON as `structuredContent` plus readable text.
- **Annotate** read-only tools with `readOnlyHint` so clients can skip confirmation prompts.
- **Test through a client.** Copy a test from `test/` or `tests/`: it connects a real MCP client in-memory.
