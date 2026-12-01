import type { Core } from '@strapi/strapi';

import { PLUGIN_ID } from '../constants';
import { NotReadyError, ValidationError } from '../errors';
import {
  DEFAULT_SETTINGS,
  assertCanEnable,
  parseSettingsInput,
  type PlainSettings,
  type StoredSettings,
} from '../settings/validate';

export interface SecretView {
  set: boolean;
  /** false = stored but cannot be decrypted with the current ENCRYPTION_KEY */
  readable: boolean;
  last4: string | null;
}

export interface PublicSettings extends PlainSettings {
  apiToken: SecretView;
  prePurgeToken: SecretView;
  /** A purge can run: zone, readable token, at least one hostname. */
  ready: boolean;
  encryptionAvailable: boolean;
}

export interface Resolved {
  zoneId: string;
  apiToken: string;
  hostnames: string[];
  prePurgeUrls: string[];
  prePurgeToken: string | null;
}

interface Encryption {
  encrypt(value: string): string | null;
  decrypt(value: string): string | null;
}

export const settings = ({ strapi }: { strapi: Core.Strapi }) => {
  let cache: StoredSettings | null = null;

  const store = () => strapi.store({ type: 'plugin', name: PLUGIN_ID });
  const encryption = () => strapi.service('admin::encryption') as unknown as Encryption;

  const decrypt = (value: string | null): string | null => {
    if (!value) return null;
    try {
      return encryption().decrypt(value);
    } catch {
      return null;
    }
  };

  const encrypt = (value: string): string => {
    const encrypted = encryption().encrypt(value);
    if (!encrypted) throw new ValidationError('ENCRYPTION_KEY is not set, so a token cannot be stored');
    return encrypted;
  };

  const view = (stored: string | null): SecretView => {
    const plain = decrypt(stored);
    return { set: Boolean(stored), readable: plain !== null, last4: plain ? plain.slice(-4) : null };
  };

  const get = async (): Promise<StoredSettings> => {
    if (!cache) {
      const saved = ((await store().get({ key: 'settings' })) ?? {}) as Partial<StoredSettings>;
      cache = { ...DEFAULT_SETTINGS, ...saved, events: { ...DEFAULT_SETTINGS.events, ...saved.events } };
    }
    return cache;
  };

  const getPublic = async (): Promise<PublicSettings> => {
    const { apiToken, prePurgeToken, ...plain } = await get();
    const api = view(apiToken);
    const pre = view(prePurgeToken);
    return {
      ...plain,
      apiToken: api,
      prePurgeToken: pre,
      ready: Boolean(plain.zoneId) && api.readable && plain.hostnames.length > 0 && (!pre.set || pre.readable),
      encryptionAvailable: Boolean(strapi.config.get('admin.secrets.encryptionKey')),
    };
  };

  const update = async (input: unknown): Promise<PublicSettings> => {
    const { apiToken, prePurgeToken, ...current } = await get();
    const patch = parseSettingsInput(current, input);
    const next: StoredSettings = {
      ...patch.plain,
      apiToken: patch.apiToken === undefined ? apiToken : patch.apiToken === null ? null : encrypt(patch.apiToken),
      prePurgeToken:
        patch.prePurgeToken === undefined ? prePurgeToken : patch.prePurgeToken === null ? null : encrypt(patch.prePurgeToken),
    };
    assertCanEnable(next, Boolean(next.apiToken));
    await store().set({ key: 'settings', value: next });
    cache = next;
    return getPublic();
  };

  const resolve = async (): Promise<Resolved> => {
    const stored = await get();
    if (!stored.zoneId || !stored.apiToken || stored.hostnames.length === 0) {
      throw new NotReadyError('Settings are incomplete: zone id, API token and at least one hostname are required');
    }
    const apiToken = decrypt(stored.apiToken);
    if (!apiToken) throw new NotReadyError('The stored API token cannot be decrypted: enter the API token again');
    const prePurgeToken = decrypt(stored.prePurgeToken);
    if (stored.prePurgeToken && !prePurgeToken) {
      throw new NotReadyError('The stored pre-purge token cannot be decrypted: enter the pre-purge token again');
    }
    return { zoneId: stored.zoneId, apiToken, hostnames: stored.hostnames, prePurgeUrls: stored.prePurgeUrls, prePurgeToken };
  };

  return { get, getPublic, update, resolve };
};

export type SettingsService = ReturnType<typeof settings>;
