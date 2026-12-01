export const SETTINGS_URL = '/cloudflare-purge/settings';
export const TEST_URL = '/cloudflare-purge/test';
export const PURGE_URL = '/cloudflare-purge/purge';
export const RUNS_URL = '/cloudflare-purge/runs';

export const ACTION_SETTINGS = 'plugin::cloudflare-purge.settings';
export const ACTION_PURGE = 'plugin::cloudflare-purge.purge';

export interface SecretView {
  set: boolean;
  readable: boolean;
  last4: string | null;
}

export interface PublicSettings {
  enabled: boolean;
  zoneId: string;
  apiToken: SecretView;
  hostnames: string[];
  prePurgeUrls: string[];
  prePurgeToken: SecretView;
  debounceSeconds: number;
  events: { entries: boolean; media: boolean };
  ready: boolean;
  encryptionAvailable: boolean;
}

export interface Step {
  name: string;
  target: string;
  ok: boolean;
  status: number | null;
  ms: number;
  error: string | null;
}

export interface Run {
  id: number;
  startedAt: string;
  trigger: string;
  scope: string;
  status: 'success' | 'retrying' | 'failed';
  attempts: number;
  durationMs: number | null;
  actor: string | null;
  error: string | null;
  details: { events: Record<string, number>; fileCount: number; files: string[]; steps: Step[] } | null;
}

export interface Pagination {
  page: number;
  pageSize: number;
  pageCount: number;
  total: number;
}

export type PurgeScope = 'content' | 'urls' | 'everything';

export const lines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

export const errorMessage = (err: unknown, fallback: string): string =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? fallback;

const STALE_AFTER_MS = 10 * 60 * 1000;

/** A `retrying` row whose process restarted never finishes; show it as stale. */
export const isStale = (run: Pick<Run, 'status' | 'startedAt'>, now: number): boolean =>
  run.status === 'retrying' && now - Date.parse(run.startedAt) > STALE_AFTER_MS;
