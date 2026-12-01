import { describe, expect, it, vi } from 'vitest';

import { emptyBatch } from '../server/src/purge/batch';
import { executeBatch } from '../server/src/purge/execute';

const resolved = {
  zoneId: 'z1',
  apiToken: 'cf',
  hostnames: ['hilight.design', 'www.hilight.design'],
  prePurgeUrls: ['https://hilight.design/purge', 'https://stage.hilight.design/purge'],
  prePurgeToken: 'nitro',
};

/** `answers` maps a URL substring to a status; anything else answers 200 success. */
const makeDeps = (answers: Record<string, number> = {}) => {
  const calls: Array<{ url: string; body: unknown }> = [];
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(init.body as string) });
    const status = Object.entries(answers).find(([part]) => url.includes(part))?.[1] ?? 200;
    return new Response(JSON.stringify({ success: status === 200, errors: status === 200 ? [] : [{ code: status, message: 'nope' }] }), { status });
  });
  return { deps: { fetch: fetchMock as unknown as typeof fetch, timeoutMs: 1000, apiBaseUrl: 'https://cf.test' }, calls };
};

describe('executeBatch', () => {
  it('content: every pre-purge URL first, then hosts', async () => {
    const { deps, calls } = makeDeps();
    const outcome = await executeBatch({ ...emptyBatch(), content: true }, resolved, deps);
    expect(outcome).toMatchObject({ ok: true, error: null });
    expect(calls.map((c) => c.url)).toEqual([
      'https://hilight.design/purge',
      'https://stage.hilight.design/purge',
      'https://cf.test/zones/z1/purge_cache',
    ]);
    expect(calls[2].body).toEqual({ hosts: ['hilight.design', 'www.hilight.design'] });
  });

  it('a failed pre-purge stops before Cloudflare', async () => {
    const { deps, calls } = makeDeps({ 'stage.hilight.design': 500 });
    const outcome = await executeBatch({ ...emptyBatch(), content: true }, resolved, deps);
    expect(outcome).toMatchObject({ ok: false, retryable: true });
    expect(outcome.error).toBe('pre-purge https://stage.hilight.design/purge: HTTP 500');
    expect(calls.some((c) => c.url.includes('cf.test'))).toBe(false);
  });

  it('a 401 from the frontend is permanent', async () => {
    const { deps } = makeDeps({ 'hilight.design/purge': 401 });
    expect(await executeBatch({ ...emptyBatch(), content: true }, resolved, deps)).toMatchObject({ ok: false, retryable: false });
  });

  it('files only: no pre-purge, chunks of 100', async () => {
    const { deps, calls } = makeDeps();
    const files = Array.from({ length: 150 }, (_, i) => `https://cdn.hilight.design/${i}.jpg`);
    const outcome = await executeBatch({ ...emptyBatch(), files }, resolved, deps);
    expect(outcome.ok).toBe(true);
    expect(calls).toHaveLength(2);
    expect((calls[0].body as any).files).toHaveLength(100);
    expect((calls[1].body as any).files).toHaveLength(50);
  });

  it('content + files: pre-purge, hosts, then files', async () => {
    const { deps, calls } = makeDeps();
    await executeBatch({ ...emptyBatch(), content: true, files: ['https://cdn.hilight.design/a.jpg'] }, resolved, deps);
    expect(calls.slice(2).map((c) => Object.keys(c.body as object)[0])).toEqual(['hosts', 'files']);
  });

  it('everything: pre-purge, then a single purge_everything', async () => {
    const { deps, calls } = makeDeps();
    await executeBatch({ ...emptyBatch(), everything: true, content: true, files: ['https://cdn.hilight.design/a.jpg'] }, resolved, deps);
    expect(calls).toHaveLength(3);
    expect(calls[2].body).toEqual({ purge_everything: true });
  });

  it('a Cloudflare 403 is permanent and names the step', async () => {
    const { deps } = makeDeps({ 'cf.test': 403 });
    const outcome = await executeBatch({ ...emptyBatch(), content: true }, resolved, deps);
    expect(outcome).toMatchObject({ ok: false, retryable: false });
    expect(outcome.error).toMatch(/^cloudflare hosts: .*403: nope$/);
  });

  it('works without pre-purge URLs', async () => {
    const { deps, calls } = makeDeps();
    await executeBatch({ ...emptyBatch(), content: true }, { ...resolved, prePurgeUrls: [] }, deps);
    expect(calls).toHaveLength(1);
  });
});
