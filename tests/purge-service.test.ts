import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotReadyError, ValidationError } from '../server/src/errors';
import { purge } from '../server/src/services/purge';
import { settings } from '../server/src/services/settings';
import { makeStrapi } from './helpers/strapi';

const ZONE = '0123456789abcdef0123456789abcdef';

const setup = async (overrides: Record<string, unknown> = {}) => {
  const fake = makeStrapi({
    pluginConfig: { apiBaseUrl: 'https://cf.test', retryDelaysMs: [] },
    contentTypes: {
      'api::article.article': { options: { draftAndPublish: true } },
      'api::setting.setting': { options: { draftAndPublish: false } },
    },
  });
  const calls: Array<{ url: string; body: any }> = [];
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(init.body as string) });
    return new Response(JSON.stringify({ success: true, errors: [] }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  let nextId = 1;
  fake.services.runs = { create: vi.fn(async () => ({ id: nextId++ })), update: vi.fn(async () => undefined) };
  fake.services.settings = settings({ strapi: fake.strapi });
  await (fake.services.settings as any).update({
    enabled: true,
    zoneId: ZONE,
    apiToken: 'cf-token',
    hostnames: ['hilight.design'],
    prePurgeUrls: ['https://hilight.design/purge'],
    prePurgeToken: 'nitro',
    debounceSeconds: 5,
    ...overrides,
  });
  const service = purge({ strapi: fake.strapi });
  service.subscribe();
  return { ...fake, service, calls, fetchMock };
};

describe('purge service', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('subscribes to the entry and media events', async () => {
    const { strapi } = await setup();
    expect(strapi.eventHub.on.mock.calls.map((c: any[]) => c[0]).sort()).toEqual(
      [
        'cloudflare-purge.content-changed',
        'entry.create',
        'entry.delete',
        'entry.publish',
        'entry.unpublish',
        'entry.update',
        'media.delete',
        'media.update',
      ].sort()
    );
  });

  it('publish -> frontend first, then hosts, after the debounce', async () => {
    const { emit, calls } = await setup();
    await emit('entry.publish', { uid: 'api::article.article', entry: { id: 1 } });
    expect(calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls.map((c) => c.url)).toEqual(['https://hilight.design/purge', `https://cf.test/zones/${ZONE}/purge_cache`]);
    expect(calls[1].body).toEqual({ hosts: ['hilight.design'] });
  });

  it('a draft save does nothing', async () => {
    const { emit, calls } = await setup();
    await emit('entry.update', { uid: 'api::article.article', entry: { id: 1 } });
    await vi.advanceTimersByTimeAsync(60000);
    expect(calls).toHaveLength(0);
  });

  it('an update of a type without draft & publish purges', async () => {
    const { emit, calls } = await setup();
    await emit('entry.update', { uid: 'api::setting.setting', entry: { id: 1 } });
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(2);
  });

  it('a media update purges content and the file URLs', async () => {
    const { emit, calls } = await setup();
    await emit('media.update', { media: { url: 'https://cdn.hilight.design/a.jpg', formats: { small: { url: 'https://cdn.hilight.design/small_a.jpg' } } } });
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls.map((c) => Object.keys(c.body)[0])).toEqual([undefined, 'hosts', 'files']);
    expect(calls[2].body.files).toEqual(['https://cdn.hilight.design/a.jpg', 'https://cdn.hilight.design/small_a.jpg']);
  });

  it('a content-changed request of another plugin purges content and names its source', async () => {
    const { emit, calls, services } = await setup();
    await emit('cloudflare-purge.content-changed', { source: 'sequences-video-kit', reason: 'sequence.publish', slug: 'about' });
    await emit('cloudflare-purge.content-changed', { source: 'sequences-video-kit', reason: 'sequence.publish', slug: 'home' });
    expect(calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls.map((c) => c.url)).toEqual(['https://hilight.design/purge', `https://cf.test/zones/${ZONE}/purge_cache`]);
    expect(calls[1].body).toEqual({ hosts: ['hilight.design'] });
    expect((services.runs as any).create).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({ events: { 'sequences-video-kit:sequence.publish': 2 } }),
      })
    );
  });

  it('a content-changed request follows the content entries switch', async () => {
    const noEntries = await setup({ events: { entries: false, media: true } });
    await noEntries.emit('cloudflare-purge.content-changed', { source: 'x' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(noEntries.calls).toHaveLength(0);
  });

  it('respects enabled and the per-group switches', async () => {
    const off = await setup({ enabled: false });
    await off.emit('entry.publish', { uid: 'api::article.article' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(off.calls).toHaveLength(0);

    const noMedia = await setup({ events: { entries: true, media: false } });
    await noMedia.emit('media.update', { media: { url: 'https://cdn.hilight.design/a.jpg' } });
    await vi.advanceTimersByTimeAsync(5000);
    expect(noMedia.calls).toHaveLength(0);
  });

  it('a listener never throws', async () => {
    const { emit, services, strapi } = await setup();
    (services.settings as any).get = vi.fn(async () => {
      throw new Error('store down');
    });
    await expect(emit('entry.publish', { uid: 'api::article.article' })).resolves.toBeUndefined();
    expect(strapi.log.error).toHaveBeenCalledWith(expect.stringContaining('store down'));
  });

  it('manual purge runs at once and records the actor', async () => {
    const { service, services, calls } = await setup({ enabled: false });
    const result = await service.manual({ scope: 'everything', confirm: true }, 'editor@hilight.design');
    expect(result).toEqual({ runId: 1, status: 'success', error: null });
    expect(calls[1].body).toEqual({ purge_everything: true });
    expect((services.runs as any).create).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'manual', actor: 'editor@hilight.design', scope: 'everything' }));
  });

  it('manual purge validates the input and the settings', async () => {
    const { service, state } = await setup();
    await expect(service.manual({ scope: 'everything' }, null)).rejects.toThrow(ValidationError);
    state.encryptionKey = 'k2';
    await expect(service.manual({ scope: 'content' }, null)).rejects.toThrow(NotReadyError);
  });

  it('deploy purges content', async () => {
    const { service, services, calls } = await setup();
    expect(await service.deploy()).toMatchObject({ status: 'success' });
    expect(calls[1].body).toEqual({ hosts: ['hilight.design'] });
    expect((services.runs as any).create).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'deploy' }));
  });

  it('test() purges a harmless URL and writes no log row', async () => {
    const { service, services, calls } = await setup();
    expect(await service.test()).toEqual({ ok: true, status: 200, error: null });
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({ files: ['https://hilight.design/__cloudflare-purge-test'] });
    expect((services.runs as any).create).not.toHaveBeenCalled();
  });

  it('stop() unsubscribes', async () => {
    const { service, emit, calls } = await setup();
    service.stop();
    await emit('entry.publish', { uid: 'api::article.article' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(0);
  });
});
