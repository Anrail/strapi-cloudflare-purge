export const CONFIG_UID = 'plugin::cloudflare-purge';

export interface PluginConfig {
  apiBaseUrl: string;
  requestTimeoutMs: number;
  retryDelaysMs: number[];
  maxRuns: number;
}

const positiveInt = (value: unknown) => Number.isInteger(value) && (value as number) > 0;

export default {
  default: {
    apiBaseUrl: 'https://api.cloudflare.com/client/v4',
    requestTimeoutMs: 10000,
    retryDelaysMs: [15000, 60000, 300000],
    maxRuns: 200,
  } as PluginConfig,
  validator(config: PluginConfig) {
    if (typeof config.apiBaseUrl !== 'string' || !/^https?:\/\//.test(config.apiBaseUrl)) {
      throw new Error('cloudflare-purge: apiBaseUrl must be an http(s) URL');
    }
    if (!positiveInt(config.requestTimeoutMs)) throw new Error('cloudflare-purge: requestTimeoutMs must be a positive integer');
    if (!positiveInt(config.maxRuns)) throw new Error('cloudflare-purge: maxRuns must be a positive integer');
    if (!Array.isArray(config.retryDelaysMs) || config.retryDelaysMs.some((n) => !Number.isInteger(n) || n < 0)) {
      throw new Error('cloudflare-purge: retryDelaysMs must be an array of non-negative integers');
    }
  },
};
