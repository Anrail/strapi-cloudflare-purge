import { describe, expect, it } from 'vitest';

import { ACTION_PURGE, ACTION_SETTINGS } from '../server/src/constants';
import policies, { canReadLog } from '../server/src/policies';
import adminRoutes from '../server/src/routes/admin';
import contentApiRoutes from '../server/src/routes/content-api';

const route = (method: string, path: string) => (adminRoutes.routes as any[]).find((r) => r.method === method && r.path === path);
const actionsOf = (r: any) => r.config.policies.find((p: any) => p?.name === 'admin::hasPermissions')?.config.actions;

describe('admin routes', () => {
  it('every route requires an authenticated admin', () => {
    for (const r of adminRoutes.routes as any[]) expect(r.config.policies[0]).toBe('admin::isAuthenticatedAdmin');
  });

  it('guards settings and test with the settings action, purge with the purge action', () => {
    expect(actionsOf(route('GET', '/settings'))).toEqual([ACTION_SETTINGS]);
    expect(actionsOf(route('PUT', '/settings'))).toEqual([ACTION_SETTINGS]);
    expect(actionsOf(route('POST', '/test'))).toEqual([ACTION_SETTINGS]);
    expect(actionsOf(route('POST', '/purge'))).toEqual([ACTION_PURGE]);
  });

  it('lets either action read the log', () => {
    expect(route('GET', '/runs').config.policies[1]).toBe('plugin::cloudflare-purge.can-read-log');
    expect(policies['can-read-log']).toBe(canReadLog);
    const policy = canReadLog;
    const ctx = (allowed: string[]) => ({ state: { userAbility: { can: (action: string) => allowed.includes(action) } } });
    expect(policy(ctx([ACTION_SETTINGS]))).toBe(true);
    expect(policy(ctx([ACTION_PURGE]))).toBe(true);
    expect(policy(ctx([]))).toBe(false);
    expect(policy({ state: {} })).toBe(false);
  });
});

describe('content-api routes', () => {
  it('exposes only the deploy purge and does not disable auth', () => {
    expect(contentApiRoutes.type).toBe('content-api');
    expect(contentApiRoutes.routes).toHaveLength(1);
    const [r] = contentApiRoutes.routes as any[];
    expect(r).toMatchObject({ method: 'POST', path: '/purge', handler: 'deploy.purge' });
    expect(r.config?.auth).not.toBe(false);
  });
});
