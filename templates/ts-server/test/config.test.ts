import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('defaults to stdio on loopback', () => {
    const cfg = loadConfig({}, []);
    expect(cfg).toMatchObject({ MCP_TRANSPORT: 'stdio', HOST: '127.0.0.1', PORT: 3000, MCP_PATH: '/mcp' });
    expect(cfg.DATABASE_URL).toBeUndefined();
  });

  it('lets CLI flags override the environment', () => {
    const cfg = loadConfig({ MCP_TRANSPORT: 'stdio', PORT: '3000' }, ['--transport', 'http', '--port=8080']);
    expect(cfg).toMatchObject({ MCP_TRANSPORT: 'http', PORT: 8080 });
  });

  it('treats empty strings as unset', () => {
    const cfg = loadConfig({ DATABASE_URL: '', MCP_AUTH_TOKEN: '' }, []);
    expect(cfg.DATABASE_URL).toBeUndefined();
    expect(cfg.MCP_AUTH_TOKEN).toBeUndefined();
  });

  it('requires ALLOWED_HOSTS when binding to a public interface', () => {
    expect(() => loadConfig({ MCP_TRANSPORT: 'http', HOST: '0.0.0.0' }, [])).toThrow(/ALLOWED_HOSTS/);
    expect(loadConfig({ MCP_TRANSPORT: 'http', HOST: '0.0.0.0', ALLOWED_HOSTS: 'mcp.example.com, localhost' }, []).ALLOWED_HOSTS).toEqual([
      'mcp.example.com',
      'localhost',
    ]);
  });

  it('rejects a weak auth token', () => {
    expect(() => loadConfig({ MCP_AUTH_TOKEN: 'short' }, [])).toThrow(/MCP_AUTH_TOKEN/);
  });
});
