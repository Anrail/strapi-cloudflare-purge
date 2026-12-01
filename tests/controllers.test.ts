import { describe, expect, it, vi } from 'vitest';

import { admin } from '../server/src/controllers/admin';
import { deploy } from '../server/src/controllers/deploy';
import { NotReadyError, ValidationError } from '../server/src/errors';

const makeStrapi = (services: Record<string, any>) => ({ plugin: vi.fn(() => ({ service: (name: string) => services[name] })) }) as any;

const makeCtx = (over: Record<string, unknown> = {}) => ({
  query: {},
  request: { body: {} },
  state: { user: { email: 'editor@hilight.design' } },
  body: undefined as unknown,
  status: 200,
  badRequest: vi.fn((message: string) => {
    throw new Error(`400 ${message}`);
  }),
  conflict: vi.fn((message: string) => {
    throw new Error(`409 ${message}`);
  }),
  ...over,
});

describe('admin controller', () => {
  it('getSettings returns the public view', async () => {
    const view = { enabled: false };
    const ctx = makeCtx();
    await admin({ strapi: makeStrapi({ settings: { getPublic: vi.fn(async () => view) } }) }).getSettings(ctx as any);
    expect(ctx.body).toBe(view);
  });

  it('updateSettings passes the body and maps a ValidationError to 400', async () => {
    const update = vi.fn(async () => ({ enabled: true }));
    const controller = admin({ strapi: makeStrapi({ settings: { update } }) });
    const ctx = makeCtx({ request: { body: { enabled: true } } });
    await controller.updateSettings(ctx as any);
    expect(update).toHaveBeenCalledWith({ enabled: true });
    update.mockRejectedValueOnce(new ValidationError('zoneId must be empty or 32 hexadecimal characters'));
    await expect(controller.updateSettings(makeCtx() as any)).rejects.toThrow(/400 zoneId/);
  });

  it('purge passes the actor and maps NotReadyError to 409', async () => {
    const manual = vi.fn(async () => ({ runId: 1, status: 'success', error: null }));
    const controller = admin({ strapi: makeStrapi({ purge: { manual } }) });
    const ctx = makeCtx({ request: { body: { scope: 'content' } } });
    await controller.purge(ctx as any);
    expect(manual).toHaveBeenCalledWith({ scope: 'content' }, 'editor@hilight.design');
    expect(ctx.body).toEqual({ runId: 1, status: 'success', error: null });
    manual.mockRejectedValueOnce(new NotReadyError('Settings are incomplete'));
    await expect(controller.purge(makeCtx() as any)).rejects.toThrow(/409 Settings/);
  });

  it('test returns the probe result', async () => {
    const ctx = makeCtx();
    await admin({ strapi: makeStrapi({ purge: { test: vi.fn(async () => ({ ok: true, status: 200, error: null })) } }) }).test(ctx as any);
    expect(ctx.body).toEqual({ ok: true, status: 200, error: null });
  });

  it('runs parses the paging query', async () => {
    const find = vi.fn(async () => ({ results: [], pagination: {} }));
    await admin({ strapi: makeStrapi({ runs: { find } }) }).runs(makeCtx({ query: { page: '2', pageSize: '50' } }) as any);
    expect(find).toHaveBeenCalledWith({ page: 2, pageSize: 50 });
  });

  it('rethrows unknown errors', async () => {
    const controller = admin({ strapi: makeStrapi({ settings: { getPublic: vi.fn(async () => { throw new Error('db down'); }) } }) });
    await expect(controller.getSettings(makeCtx() as any)).rejects.toThrow('db down');
  });
});

describe('deploy controller', () => {
  it('answers 200 on success', async () => {
    const ctx = makeCtx();
    await deploy({ strapi: makeStrapi({ purge: { deploy: vi.fn(async () => ({ runId: 7, status: 'success', error: null })) } }) }).purge(ctx as any);
    expect(ctx.status).toBe(200);
    expect(ctx.body).toEqual({ status: 'success', runId: 7, error: null });
  });

  it('answers 502 when the first attempt failed', async () => {
    const ctx = makeCtx();
    await deploy({ strapi: makeStrapi({ purge: { deploy: vi.fn(async () => ({ runId: 7, status: 'retrying', error: 'pre-purge https://h/p: HTTP 500' })) } }) }).purge(ctx as any);
    expect(ctx.status).toBe(502);
    expect(ctx.body).toMatchObject({ status: 'retrying', error: 'pre-purge https://h/p: HTTP 500' });
  });

  it('answers 409 when the settings are incomplete', async () => {
    const controller = deploy({ strapi: makeStrapi({ purge: { deploy: vi.fn(async () => { throw new NotReadyError('Settings are incomplete'); }) } }) });
    await expect(controller.purge(makeCtx() as any)).rejects.toThrow(/409/);
  });
});
