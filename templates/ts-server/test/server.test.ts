import { afterEach, describe, expect, it } from 'vitest';
import { connect, textOf } from './helpers.js';

describe('system tools', () => {
  let close: (() => Promise<void>) | undefined;
  afterEach(async () => close?.());

  it('lists the built-in tools, but no db tools without a database', async () => {
    const c = await connect();
    close = c.close;
    const { tools } = await c.client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual(['current_time', 'server_info']);
  });

  it('server_info returns structured metadata', async () => {
    const c = await connect();
    close = c.close;
    const res = await c.client.callTool({ name: 'server_info', arguments: {} });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toMatchObject({ name: 'mcp-launchpad', transport: 'stdio' });
  });

  it('current_time accepts a time zone and rejects an unknown one', async () => {
    const c = await connect();
    close = c.close;
    const good = await c.client.callTool({ name: 'current_time', arguments: { timeZone: 'Asia/Seoul' } });
    expect(good.isError).toBeFalsy();
    expect(textOf(good)).toContain('Asia/Seoul');

    const bad = await c.client.callTool({ name: 'current_time', arguments: { timeZone: 'Mars/Olympus' } });
    expect(bad.isError).toBe(true);
    expect(textOf(bad)).toContain('Unknown time zone');
  });

  it('validates arguments before the handler runs', async () => {
    const c = await connect();
    close = c.close;
    const res = await c.client.callTool({ name: 'current_time', arguments: { timeZone: 42 } });
    expect(res.isError).toBe(true);
  });

  it('exposes the about resource and the explore prompt', async () => {
    const c = await connect();
    close = c.close;
    const about = await c.client.readResource({ uri: 'launchpad://about' });
    expect(JSON.stringify(about.contents)).toContain('mcp-launchpad');

    const prompt = await c.client.getPrompt({ name: 'explore_database', arguments: { topic: 'orders' } });
    expect(JSON.stringify(prompt.messages)).toContain('orders');
  });
});
