import { describe, expect, it } from 'vitest';

import { ValidationError } from '../server/src/errors';
import { DEFAULT_SETTINGS, assertCanEnable, parseSettingsInput } from '../server/src/settings/validate';

const { apiToken: _a, prePurgeToken: _p, ...plain } = DEFAULT_SETTINGS;

describe('parseSettingsInput', () => {
  it('keeps the current values for absent fields', () => {
    expect(parseSettingsInput(plain, {})).toEqual({ plain, apiToken: undefined, prePurgeToken: undefined });
  });

  it('normalizes hostnames and URLs', () => {
    const patch = parseSettingsInput(plain, {
      zoneId: ' 0123456789ABCDEF0123456789abcdef ',
      hostnames: [' Hilight.Design ', 'www.hilight.design', 'hilight.design', ''],
      prePurgeUrls: ['https://hilight.design/api/webhooks/strapi-purge'],
      debounceSeconds: 10,
      events: { entries: true, media: false },
    });
    expect(patch.plain.zoneId).toBe('0123456789abcdef0123456789abcdef');
    expect(patch.plain.hostnames).toEqual(['hilight.design', 'www.hilight.design']);
    expect(patch.plain.prePurgeUrls).toEqual(['https://hilight.design/api/webhooks/strapi-purge']);
    expect(patch.plain.debounceSeconds).toBe(10);
    expect(patch.plain.events).toEqual({ entries: true, media: false });
  });

  it('reads secrets: absent keeps, null and empty clear, a string replaces', () => {
    expect(parseSettingsInput(plain, { apiToken: ' abc ' }).apiToken).toBe('abc');
    expect(parseSettingsInput(plain, { apiToken: null }).apiToken).toBeNull();
    expect(parseSettingsInput(plain, { prePurgeToken: '' }).prePurgeToken).toBeNull();
    expect(parseSettingsInput(plain, {}).prePurgeToken).toBeUndefined();
  });

  it('strips a pasted "Bearer " prefix from both secrets', () => {
    expect(parseSettingsInput(plain, { apiToken: 'Bearer abc' }).apiToken).toBe('abc');
    expect(parseSettingsInput(plain, { prePurgeToken: '  bearer   xyz ' }).prePurgeToken).toBe('xyz');
    expect(parseSettingsInput(plain, { prePurgeToken: 'Bearer ' }).prePurgeToken).toBeNull();
    expect(parseSettingsInput(plain, { apiToken: 'Bearerabc' }).apiToken).toBe('Bearerabc');
  });

  it.each([
    [null, /object/],
    [{ zoneId: 'abc' }, /zoneId/],
    [{ hostnames: ['https://hilight.design'] }, /hostname/],
    [{ hostnames: ['hilight.design/path'] }, /hostname/],
    [{ hostnames: 'hilight.design' }, /hostnames/],
    [{ hostnames: Array.from({ length: 21 }, (_, i) => `h${i}.example.com`) }, /at most 20/],
    [{ prePurgeUrls: ['ftp://hilight.design/x'] }, /prePurgeUrls/],
    [{ prePurgeUrls: ['not a url'] }, /prePurgeUrls/],
    [{ debounceSeconds: 0 }, /debounceSeconds/],
    [{ debounceSeconds: 61 }, /debounceSeconds/],
    [{ debounceSeconds: 2.5 }, /debounceSeconds/],
    [{ enabled: 'yes' }, /enabled/],
    [{ events: { entries: 1, media: true } }, /events/],
    [{ apiToken: 42 }, /apiToken/],
  ])('rejects %j', (input, message) => {
    expect(() => parseSettingsInput(plain, input)).toThrow(ValidationError);
    expect(() => parseSettingsInput(plain, input)).toThrow(message);
  });
});

describe('assertCanEnable', () => {
  const ready = { ...plain, enabled: true, zoneId: '0123456789abcdef0123456789abcdef', hostnames: ['hilight.design'] };

  it('passes when disabled or complete', () => {
    expect(() => assertCanEnable(plain, false)).not.toThrow();
    expect(() => assertCanEnable(ready, true)).not.toThrow();
  });

  it.each([
    [{ ...ready, zoneId: '' }, true],
    [{ ...ready, hostnames: [] }, true],
    [ready, false],
  ])('rejects enabling an incomplete setup', (settings, hasToken) => {
    expect(() => assertCanEnable(settings, hasToken)).toThrow(ValidationError);
  });
});
