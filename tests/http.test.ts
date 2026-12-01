import { describe, expect, it, vi } from 'vitest';

import { cloudflarePurge, prePurge } from '../server/src/purge/http';

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const deps = (response: Response | Error) => ({
  fetch: vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  }) as unknown as typeof fetch,
  timeoutMs: 1000,
});
const cf = { apiBaseUrl: 'https://api.cloudflare.com/client/v4', zoneId: 'z1', apiToken: 'cf-secret' };

describe('prePurge', () => {
  it('POSTs with the bearer token and reports success', async () => {
    const d = deps(json({ success: true, purged: 3 }));
    const step = await prePurge(d, 'https://hilight.design/purge', 'nitro');
    expect(step).toMatchObject({ name: 'pre-purge', target: 'https://hilight.design/purge', ok: true, status: 200, error: null });
    const [url, init] = (d.fetch as any).mock.calls[0];
    expect(url).toBe('https://hilight.design/purge');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer nitro' });
    expect(init.body).toBe('{}');
  });

  it('sends no Authorization header without a token', async () => {
    const d = deps(json({}));
    await prePurge(d, 'https://hilight.design/purge', null);
    expect((d.fetch as any).mock.calls[0][1].headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it.each([
    [401, false],
    [404, false],
    [408, true],
    [429, true],
    [500, true],
    [503, true],
  ])('HTTP %i -> retryable %s', async (status, retryable) => {
    const step = await prePurge(deps(json({}, status)), 'https://h/p', 't');
    expect(step).toMatchObject({ ok: false, retryable, status, error: `HTTP ${status}` });
  });

  it('a network error is retryable', async () => {
    const step = await prePurge(deps(new Error('ECONNREFUSED')), 'https://h/p', 't');
    expect(step).toMatchObject({ ok: false, retryable: true, status: null, error: 'ECONNREFUSED' });
  });

  it('a timeout is reported as such', async () => {
    const error = Object.assign(new Error('The operation was aborted'), { name: 'TimeoutError' });
    const step = await prePurge(deps(error), 'https://h/p', 't');
    expect(step.error).toBe('timeout after 1000 ms');
  });
});

describe('cloudflarePurge', () => {
  it('POSTs the body to the zone endpoint', async () => {
    const d = deps(json({ success: true, errors: [], result: { id: 'z1' } }));
    const step = await cloudflarePurge(d, cf, { hosts: ['hilight.design'] }, 'hosts: hilight.design');
    expect(step).toMatchObject({ name: 'cloudflare', target: 'hosts: hilight.design', ok: true, status: 200 });
    const [url, init] = (d.fetch as any).mock.calls[0];
    expect(url).toBe('https://api.cloudflare.com/client/v4/zones/z1/purge_cache');
    expect(init.headers.Authorization).toBe('Bearer cf-secret');
    expect(JSON.parse(init.body)).toEqual({ hosts: ['hilight.design'] });
  });

  it('reports Cloudflare errors and never the token', async () => {
    const d = deps(json({ success: false, errors: [{ code: 10000, message: 'Authentication error' }] }, 403));
    const step = await cloudflarePurge(d, cf, { purge_everything: true }, 'everything');
    expect(step).toMatchObject({ ok: false, retryable: false, status: 403, error: '10000: Authentication error' });
    expect(JSON.stringify(step)).not.toContain('cf-secret');
  });

  it('treats 429 as retryable and reads Retry-After', async () => {
    const d = deps(json({ success: false, errors: [{ code: 971, message: 'rate limited' }] }, 429, { 'retry-after': '30' }));
    const step = await cloudflarePurge(d, cf, { hosts: ['h.example.com'] }, 'hosts');
    expect(step).toMatchObject({ ok: false, retryable: true, retryAfterMs: 30000 });
  });

  it('a 200 without success: true is a failure', async () => {
    const step = await cloudflarePurge(deps(json({ success: false, errors: [] })), cf, { hosts: ['h.example.com'] }, 'hosts');
    expect(step).toMatchObject({ ok: false, retryable: false, error: 'Cloudflare answered success: false' });
  });

  it('a non-JSON 502 is retryable', async () => {
    const step = await cloudflarePurge(deps(new Response('<html>bad gateway</html>', { status: 502 })), cf, { hosts: ['h.example.com'] }, 'hosts');
    expect(step).toMatchObject({ ok: false, retryable: true, status: 502, error: 'response is not JSON' });
  });
});
