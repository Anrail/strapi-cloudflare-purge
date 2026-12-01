import { describe, expect, it } from 'vitest';

import { NotReadyError, ValidationError } from '../server/src/errors';
import { settings } from '../server/src/services/settings';
import { makeStrapi } from './helpers/strapi';

const ZONE = '0123456789abcdef0123456789abcdef';
const complete = { zoneId: ZONE, apiToken: 'cf-token-a91f', hostnames: ['hilight.design'] };

describe('settings service', () => {
  it('returns the defaults when nothing is stored', async () => {
    const { strapi } = makeStrapi();
    const view = await settings({ strapi }).getPublic();
    expect(view).toMatchObject({ enabled: false, zoneId: '', hostnames: [], debounceSeconds: 5, ready: false, encryptionAvailable: true });
    expect(view.apiToken).toEqual({ set: false, readable: false, last4: null });
  });

  it('stores secrets encrypted and never returns them', async () => {
    const { strapi, storeData } = makeStrapi();
    const view = await settings({ strapi }).update({ ...complete, prePurgeToken: 'nitro-secret' });
    expect(storeData.settings).toMatchObject({ apiToken: 'enc(k1):cf-token-a91f', prePurgeToken: 'enc(k1):nitro-secret' });
    expect(view.apiToken).toEqual({ set: true, readable: true, last4: 'a91f' });
    expect(view.ready).toBe(true);
    expect(JSON.stringify(view)).not.toContain('cf-token');
    expect(JSON.stringify(view)).not.toContain('nitro-secret');
  });

  it('keeps a secret when the field is absent and clears it on null', async () => {
    const { strapi, storeData } = makeStrapi();
    const service = settings({ strapi });
    await service.update(complete);
    await service.update({ debounceSeconds: 10 });
    expect((storeData.settings as any).apiToken).toBe('enc(k1):cf-token-a91f');
    await service.update({ apiToken: null });
    expect((storeData.settings as any).apiToken).toBeNull();
  });

  it('refuses to store a secret without ENCRYPTION_KEY', async () => {
    const { strapi } = makeStrapi({ encryptionKey: null });
    await expect(settings({ strapi }).update(complete)).rejects.toThrow(/ENCRYPTION_KEY/);
    expect((await settings({ strapi }).getPublic()).encryptionAvailable).toBe(false);
  });

  it('refuses to enable an incomplete setup', async () => {
    const { strapi } = makeStrapi();
    await expect(settings({ strapi }).update({ enabled: true })).rejects.toThrow(ValidationError);
  });

  it('reads the store once and serves later reads from memory', async () => {
    const { strapi } = makeStrapi();
    const service = settings({ strapi });
    await service.get();
    await service.get();
    expect(strapi.store).toHaveBeenCalledTimes(1);
  });

  it('resolve() returns decrypted secrets', async () => {
    const { strapi } = makeStrapi();
    const service = settings({ strapi });
    await service.update({ ...complete, prePurgeUrls: ['https://hilight.design/purge'], prePurgeToken: 'nitro' });
    expect(await service.resolve()).toEqual({
      zoneId: ZONE,
      apiToken: 'cf-token-a91f',
      hostnames: ['hilight.design'],
      prePurgeUrls: ['https://hilight.design/purge'],
      prePurgeToken: 'nitro',
    });
  });

  it('resolve() fails on an incomplete setup', async () => {
    const { strapi } = makeStrapi();
    await expect(settings({ strapi }).resolve()).rejects.toThrow(NotReadyError);
  });

  it('a changed ENCRYPTION_KEY makes the token unreadable, not a crash', async () => {
    const { strapi, state } = makeStrapi();
    const service = settings({ strapi });
    await service.update(complete);
    state.encryptionKey = 'k2';
    const view = await service.getPublic();
    expect(view.apiToken).toEqual({ set: true, readable: false, last4: null });
    expect(view.ready).toBe(false);
    await expect(service.resolve()).rejects.toThrow(/enter the API token again/);
  });
});
