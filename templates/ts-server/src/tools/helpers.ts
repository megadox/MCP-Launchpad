import type { Logger } from '../logger.js';

export type TextResult = {
  content: { type: 'text'; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

/** Successful result carrying both human-readable text and machine-readable JSON. */
export function ok(data: Record<string, unknown>, text?: string): TextResult {
  return {
    content: [{ type: 'text', text: text ?? JSON.stringify(data, null, 2) }],
    structuredContent: data,
  };
}

/**
 * A tool-level error. The model sees the message and can recover (fix arguments, try something else);
 * protocol errors are reserved for genuinely broken requests.
 */
export function fail(message: string): TextResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

/**
 * Wraps a tool handler with timing + error logging so every tool behaves the same way:
 * unexpected exceptions become `isError` results instead of crashing the request,
 * and internal details stay in the server log rather than leaking to the client.
 */
export function instrument<A extends unknown[]>(
  name: string,
  log: Logger,
  handler: (...args: A) => Promise<TextResult>,
): (...args: A) => Promise<TextResult> {
  return async (...args: A) => {
    const started = performance.now();
    try {
      const result = await handler(...args);
      log.info('tool call', { tool: name, ms: Math.round(performance.now() - started), isError: !!result.isError });
      return result;
    } catch (err) {
      log.error('tool call failed', { tool: name, ms: Math.round(performance.now() - started), err });
      return fail(`Tool "${name}" failed unexpectedly. Check the server log for details.`);
    }
  };
}
