import * as z from 'zod';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

const csv = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const ConfigSchema = z
  .object({
    MCP_TRANSPORT: z.enum(['stdio', 'http']).default('stdio'),
    HOST: z.string().default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    MCP_PATH: z.string().startsWith('/').default('/mcp'),
    ALLOWED_HOSTS: csv,
    MCP_AUTH_TOKEN: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    DATABASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    DB_MAX_ROWS: z.coerce.number().int().min(1).max(10_000).default(200),
    DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(100).max(600_000).default(5000),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.MCP_TRANSPORT === 'http' && !LOOPBACK.has(cfg.HOST) && cfg.ALLOWED_HOSTS.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['ALLOWED_HOSTS'],
        message: `HOST=${cfg.HOST} is not a loopback address; set ALLOWED_HOSTS to protect against DNS rebinding.`,
      });
    }
  });

export type Config = z.infer<typeof ConfigSchema>;

/** Reads `--transport <stdio|http>` / `--port <n>` style flags so the same build can be launched either way. */
function argvOverrides(argv: string[]): Record<string, string> {
  const map: Record<string, string> = { '--transport': 'MCP_TRANSPORT', '--port': 'PORT', '--host': 'HOST' };
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const [flag, inline] = arg.split('=', 2);
    const key = map[flag!];
    if (!key) continue;
    const value = inline ?? argv[++i];
    if (value !== undefined) out[key] = value;
  }
  return out;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, argv: string[] = process.argv.slice(2)): Config {
  const result = ConfigSchema.safeParse({ ...env, ...argvOverrides(argv) });
  if (!result.success) {
    const details = result.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');
    throw new Error(`Invalid configuration:\n${details}`);
  }
  return result.data;
}
