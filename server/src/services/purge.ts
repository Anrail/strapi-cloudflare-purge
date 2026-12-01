import type { Core } from '@strapi/strapi';

import { CONFIG_UID, type PluginConfig } from '../config';
import { PLUGIN_ID } from '../constants';
import { emptyBatch, manualBatch, type Batch } from '../purge/batch';
import {
  CONTENT_CHANGED_EVENT,
  contentChangedLabel,
  ENTRY_EVENTS,
  MEDIA_EVENTS,
  mediaUrls,
  shouldPurgeEntry,
} from '../purge/events';
import { executeBatch, failedOutcome, type Outcome } from '../purge/execute';
import { cloudflarePurge, type HttpDeps } from '../purge/http';
import { createQueue, type Queue, type RunResult } from '../purge/queue';
import type { RunsService } from './runs';
import type { SettingsService } from './settings';

const TEST_PATH = '/__cloudflare-purge-test';

export const purge = ({ strapi }: { strapi: Core.Strapi }) => {
  const config = () => strapi.config.get(CONFIG_UID) as PluginConfig;
  const settings = () => strapi.plugin(PLUGIN_ID).service('settings') as SettingsService;
  // Read `fetch` at call time so a test (or an APM agent) can replace the global.
  const http = (): HttpDeps => ({ fetch: (...args) => globalThis.fetch(...args), timeoutMs: config().requestTimeoutMs });

  const unsubscribers: Array<() => void> = [];
  let queue: Queue | null = null;

  const execute = async (batch: Batch): Promise<Outcome> => {
    let resolved;
    try {
      resolved = await settings().resolve();
    } catch (err) {
      return failedOutcome((err as Error).message);
    }
    return executeBatch(batch, resolved, { ...http(), apiBaseUrl: config().apiBaseUrl });
  };

  const getQueue = (): Queue => {
    queue ??= createQueue({
      execute,
      runs: strapi.plugin(PLUGIN_ID).service('runs') as RunsService,
      retryDelaysMs: config().retryDelaysMs,
      log: strapi.log,
    });
    return queue;
  };

  /** Listeners only enqueue: `eventHub.emit` awaits them, so they must be fast and never throw. */
  const guarded = (event: string, handler: (payload: any) => Promise<void>) => async (payload: unknown) => {
    try {
      await handler(payload);
    } catch (err) {
      strapi.log.error(`[cloudflare-purge] ${event} listener failed: ${(err as Error).message}`);
    }
  };

  const onEntry = (event: string) =>
    guarded(event, async (payload) => {
      const stored = await settings().get();
      if (!stored.enabled || !stored.events.entries) return;
      const uid = payload?.uid;
      const draftAndPublish = Boolean((strapi.contentTypes as Record<string, any>)[uid]?.options?.draftAndPublish);
      if (!shouldPurgeEntry(event, uid, draftAndPublish)) return;
      getQueue().enqueue({ ...emptyBatch(), content: true, events: { [event]: 1 } }, stored.debounceSeconds * 1000);
    });

  const onMedia = (event: string) =>
    guarded(event, async (payload) => {
      const stored = await settings().get();
      if (!stored.enabled || !stored.events.media) return;
      const serverUrl = strapi.config.get('server.url');
      const baseUrl = typeof serverUrl === 'string' && /^https?:\/\//.test(serverUrl) ? serverUrl : null;
      getQueue().enqueue(
        { ...emptyBatch(), content: true, files: mediaUrls(payload?.media, baseUrl), events: { [event]: 1 } },
        stored.debounceSeconds * 1000
      );
    });

  const onContentChanged = guarded(CONTENT_CHANGED_EVENT, async (payload) => {
    const stored = await settings().get();
    if (!stored.enabled || !stored.events.entries) return;
    getQueue().enqueue(
      { ...emptyBatch(), content: true, events: { [contentChangedLabel(payload)]: 1 } },
      stored.debounceSeconds * 1000
    );
  });

  return {
    subscribe(): void {
      for (const event of ENTRY_EVENTS) unsubscribers.push(strapi.eventHub.on(event, onEntry(event)));
      for (const event of MEDIA_EVENTS) unsubscribers.push(strapi.eventHub.on(event, onMedia(event)));
      unsubscribers.push(strapi.eventHub.on(CONTENT_CHANGED_EVENT, onContentChanged));
    },

    stop(): void {
      for (const unsubscribe of unsubscribers.splice(0)) unsubscribe();
      queue?.stop();
      queue = null;
    },

    /** Throws ValidationError (bad input) or NotReadyError (settings) before anything is sent. */
    async manual(input: unknown, actor: string | null): Promise<RunResult> {
      const batch = manualBatch(input);
      await settings().resolve();
      return getQueue().runNow(batch, 'manual', actor);
    },

    async deploy(): Promise<RunResult> {
      await settings().resolve();
      return getQueue().runNow({ ...emptyBatch(), content: true }, 'deploy', null);
    },

    /** Proves token + zone + permission by purging a URL that does not exist. Not logged. */
    async test(): Promise<{ ok: boolean; status: number | null; error: string | null }> {
      const resolved = await settings().resolve();
      const step = await cloudflarePurge(
        http(),
        { apiBaseUrl: config().apiBaseUrl, zoneId: resolved.zoneId, apiToken: resolved.apiToken },
        { files: [`https://${resolved.hostnames[0]}${TEST_PATH}`] },
        'test'
      );
      return { ok: step.ok, status: step.status, error: step.error };
    },
  };
};

export type PurgeService = ReturnType<typeof purge>;
