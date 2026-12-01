import type { Resolved } from '../services/settings';
import type { Batch } from './batch';
import { cloudflarePurge, prePurge, type HttpDeps, type StepResult } from './http';

export interface Outcome {
  ok: boolean;
  /** true only when every failed step is worth repeating */
  retryable: boolean;
  steps: StepResult[];
  error: string | null;
  retryAfterMs: number | null;
}

export type ExecuteDeps = HttpDeps & { apiBaseUrl: string };

const FILES_PER_REQUEST = 100;

export const failedOutcome = (message: string): Outcome => ({ ok: false, retryable: false, steps: [], error: message, retryAfterMs: null });

const summarize = (steps: StepResult[]): Outcome => {
  const failed = steps.filter((step) => !step.ok);
  const waits = failed.map((step) => step.retryAfterMs ?? 0);
  return {
    ok: failed.length === 0,
    retryable: failed.length > 0 && failed.every((step) => step.retryable),
    steps,
    error: failed[0] ? `${failed[0].name} ${failed[0].target}: ${failed[0].error}` : null,
    retryAfterMs: waits.some((ms) => ms > 0) ? Math.max(...waits) : null,
  };
};

/**
 * One attempt. The order is the point of the plugin: the frontend drops its cache first, and
 * Cloudflare is purged only after every frontend answered 2xx — otherwise the edge would
 * re-cache a stale render for the whole edge TTL.
 */
export const executeBatch = async (batch: Batch, resolved: Resolved, deps: ExecuteDeps): Promise<Outcome> => {
  const steps: StepResult[] = [];
  const cloudflare = { apiBaseUrl: deps.apiBaseUrl, zoneId: resolved.zoneId, apiToken: resolved.apiToken };
  const purge = async (body: Record<string, unknown>, target: string): Promise<boolean> => {
    const step = await cloudflarePurge(deps, cloudflare, body, target);
    steps.push(step);
    return step.ok;
  };

  if (batch.content || batch.everything) {
    const results = await Promise.all(resolved.prePurgeUrls.map((url) => prePurge(deps, url, resolved.prePurgeToken)));
    steps.push(...results);
    if (results.some((step) => !step.ok)) return summarize(steps);
  }

  if (batch.everything) {
    await purge({ purge_everything: true }, 'everything');
    return summarize(steps);
  }

  if (batch.content && !(await purge({ hosts: resolved.hostnames }, `hosts: ${resolved.hostnames.join(', ')}`))) {
    return summarize(steps);
  }

  for (let i = 0; i < batch.files.length; i += FILES_PER_REQUEST) {
    const chunk = batch.files.slice(i, i + FILES_PER_REQUEST);
    if (!(await purge({ files: chunk }, `files: ${chunk.length}`))) break;
  }
  return summarize(steps);
};
