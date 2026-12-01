import { vi } from 'vitest';

import config, { CONFIG_UID, type PluginConfig } from '../../server/src/config';

export interface FakeOptions {
  encryptionKey?: string | null;
  pluginConfig?: Partial<PluginConfig>;
  serverUrl?: string;
  contentTypes?: Record<string, { options?: { draftAndPublish?: boolean } }>;
}

/**
 * A fake strapi covering what the services touch. `state.encryptionKey` is mutable so a test can
 * simulate a changed ENCRYPTION_KEY; the fake cipher is `enc(<key>):<value>`.
 */
export const makeStrapi = (options: FakeOptions = {}) => {
  const state = { encryptionKey: options.encryptionKey === undefined ? 'k1' : options.encryptionKey };
  const storeData: Record<string, unknown> = {};
  const services: Record<string, unknown> = {};
  const listeners = new Map<string, Array<(payload: unknown) => unknown>>();

  const encryption = {
    encrypt: vi.fn((value: string) => (state.encryptionKey ? `enc(${state.encryptionKey}):${value}` : null)),
    decrypt: vi.fn((value: string) => {
      const prefix = `enc(${state.encryptionKey}):`;
      return state.encryptionKey && value.startsWith(prefix) ? value.slice(prefix.length) : null;
    }),
  };

  const configValues: Record<string, unknown> = {
    [CONFIG_UID]: { ...config.default, ...options.pluginConfig },
    'server.url': options.serverUrl,
  };

  const strapi = {
    store: vi.fn(() => ({
      get: vi.fn(async ({ key }: { key: string }) => storeData[key] ?? null),
      set: vi.fn(async ({ key, value }: { key: string; value: unknown }) => {
        storeData[key] = value;
      }),
    })),
    service: vi.fn((uid: string) => {
      if (uid === 'admin::encryption') return encryption;
      throw new Error(`unexpected service ${uid}`);
    }),
    config: {
      get: vi.fn((path: string) => (path === 'admin.secrets.encryptionKey' ? state.encryptionKey : configValues[path])),
    },
    log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
    plugin: vi.fn(() => ({ service: (name: string) => services[name] })),
    contentTypes: options.contentTypes ?? {},
    eventHub: {
      on: vi.fn((event: string, listener: (payload: unknown) => unknown) => {
        listeners.set(event, [...(listeners.get(event) ?? []), listener]);
        return () => listeners.set(event, (listeners.get(event) ?? []).filter((l) => l !== listener));
      }),
    },
  } as any;

  const emit = async (event: string, payload: unknown) => {
    for (const listener of listeners.get(event) ?? []) await listener(payload);
  };

  return { strapi, state, storeData, services, listeners, emit, encryption };
};
