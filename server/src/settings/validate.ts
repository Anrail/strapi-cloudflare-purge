import { ValidationError } from '../errors';

export interface PlainSettings {
  enabled: boolean;
  zoneId: string;
  hostnames: string[];
  prePurgeUrls: string[];
  debounceSeconds: number;
  events: { entries: boolean; media: boolean };
}

/** What the plugin store holds. The two secrets are ciphertext or null. */
export interface StoredSettings extends PlainSettings {
  apiToken: string | null;
  prePurgeToken: string | null;
}

export const DEFAULT_SETTINGS: StoredSettings = {
  enabled: false,
  zoneId: '',
  apiToken: null,
  hostnames: [],
  prePurgeUrls: [],
  prePurgeToken: null,
  debounceSeconds: 5,
  events: { entries: true, media: true },
};

/** `undefined` = keep the stored secret, `null` = clear it, a string = replace it. */
export interface SettingsPatch {
  plain: PlainSettings;
  apiToken: string | null | undefined;
  prePurgeToken: string | null | undefined;
}

const MAX_HOSTNAMES = 20;
const MAX_URLS = 10;
const HOSTNAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

const strings = (value: unknown, field: string): string[] => {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new ValidationError(`${field} must be an array of strings`);
  }
  return (value as string[]).map((item) => item.trim()).filter(Boolean);
};

const unique = (items: string[]) => [...new Set(items)];

const hostnames = (value: unknown): string[] => {
  const list = unique(strings(value, 'hostnames').map((item) => item.toLowerCase()));
  for (const item of list) {
    if (!HOSTNAME.test(item)) throw new ValidationError(`"${item}" is not a hostname (no scheme, no path)`);
  }
  if (list.length > MAX_HOSTNAMES) throw new ValidationError(`hostnames: at most ${MAX_HOSTNAMES}`);
  return list;
};

export const httpUrls = (value: unknown, field: string, max: number): string[] => {
  const list = unique(
    strings(value, field).map((item) => {
      let url: URL;
      try {
        url = new URL(item);
      } catch {
        throw new ValidationError(`${field}: "${item}" is not an absolute URL`);
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new ValidationError(`${field}: "${item}" must be http or https`);
      }
      return url.toString();
    })
  );
  if (list.length > max) throw new ValidationError(`${field}: at most ${max}`);
  return list;
};

const bool = (value: unknown, field: string): boolean => {
  if (typeof value !== 'boolean') throw new ValidationError(`${field} must be a boolean`);
  return value;
};

const secret = (value: unknown, field: string): string | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') throw new ValidationError(`${field} must be a string or null`);
  // Tokens are sent as `Authorization: Bearer <token>`; a pasted header value would double the prefix.
  return value.replace(/^\s*bearer\s+/i, '').trim() || null;
};

export const parseSettingsInput = (current: PlainSettings, input: unknown): SettingsPatch => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ValidationError('settings must be an object');
  const body = input as Record<string, unknown>;
  const plain: PlainSettings = { ...current, events: { ...current.events } };

  if (body.enabled !== undefined) plain.enabled = bool(body.enabled, 'enabled');
  if (body.zoneId !== undefined) {
    const zoneId = typeof body.zoneId === 'string' ? body.zoneId.trim().toLowerCase() : null;
    if (zoneId === null || (zoneId !== '' && !/^[0-9a-f]{32}$/.test(zoneId))) {
      throw new ValidationError('zoneId must be empty or 32 hexadecimal characters');
    }
    plain.zoneId = zoneId;
  }
  if (body.hostnames !== undefined) plain.hostnames = hostnames(body.hostnames);
  if (body.prePurgeUrls !== undefined) plain.prePurgeUrls = httpUrls(body.prePurgeUrls, 'prePurgeUrls', MAX_URLS);
  if (body.debounceSeconds !== undefined) {
    const seconds = body.debounceSeconds;
    if (!Number.isInteger(seconds) || (seconds as number) < 1 || (seconds as number) > 60) {
      throw new ValidationError('debounceSeconds must be an integer from 1 to 60');
    }
    plain.debounceSeconds = seconds as number;
  }
  if (body.events !== undefined) {
    const events = body.events as Record<string, unknown> | null;
    if (!events || typeof events !== 'object') throw new ValidationError('events must be an object');
    plain.events = { entries: bool(events.entries, 'events.entries'), media: bool(events.media, 'events.media') };
  }

  return { plain, apiToken: secret(body.apiToken, 'apiToken'), prePurgeToken: secret(body.prePurgeToken, 'prePurgeToken') };
};

export const assertCanEnable = (plain: PlainSettings, hasApiToken: boolean): void => {
  if (!plain.enabled) return;
  if (!plain.zoneId || !hasApiToken || plain.hostnames.length === 0) {
    throw new ValidationError('Automatic purge needs a zone id, an API token and at least one hostname');
  }
};
