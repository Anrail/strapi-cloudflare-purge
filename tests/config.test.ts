import { describe, expect, it } from 'vitest';

import config, { CONFIG_UID } from '../server/src/config';

describe('config', () => {
  it('has the documented defaults', () => {
    expect(CONFIG_UID).toBe('plugin::cloudflare-purge');
    expect(config.default).toEqual({
      apiBaseUrl: 'https://api.cloudflare.com/client/v4',
      requestTimeoutMs: 10000,
      retryDelaysMs: [15000, 60000, 300000],
      maxRuns: 200,
    });
  });

  it('accepts the defaults and an empty retry list', () => {
    expect(() => config.validator(config.default)).not.toThrow();
    expect(() => config.validator({ ...config.default, retryDelaysMs: [] })).not.toThrow();
  });

  it.each([
    [{ apiBaseUrl: 'api.cloudflare.com' }, /apiBaseUrl/],
    [{ requestTimeoutMs: 0 }, /requestTimeoutMs/],
    [{ maxRuns: 1.5 }, /maxRuns/],
    [{ retryDelaysMs: [1000, -1] }, /retryDelaysMs/],
    [{ retryDelaysMs: 'soon' }, /retryDelaysMs/],
  ])('rejects %j', (override, message) => {
    expect(() => config.validator({ ...config.default, ...(override as object) } as never)).toThrow(message);
  });
});
