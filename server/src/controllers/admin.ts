import type { Core } from '@strapi/strapi';

import { PLUGIN_ID } from '../constants';
import { NotReadyError, ValidationError } from '../errors';
import type { PurgeService } from '../services/purge';
import type { RunsService } from '../services/runs';
import type { SettingsService } from '../services/settings';

/** Maps the plugin's own errors to 400 / 409; anything else is a real 500. */
export const respond = async (ctx: any, fn: () => Promise<unknown>): Promise<void> => {
  try {
    ctx.body = await fn();
  } catch (err) {
    if (err instanceof ValidationError) return ctx.badRequest(err.message);
    if (err instanceof NotReadyError) return ctx.conflict(err.message);
    throw err;
  }
};

export const admin = ({ strapi }: { strapi: Core.Strapi }) => {
  const settings = () => strapi.plugin(PLUGIN_ID).service('settings') as SettingsService;
  const purge = () => strapi.plugin(PLUGIN_ID).service('purge') as PurgeService;
  const runs = () => strapi.plugin(PLUGIN_ID).service('runs') as RunsService;

  return {
    getSettings: (ctx: any) => respond(ctx, () => settings().getPublic()),
    updateSettings: (ctx: any) => respond(ctx, () => settings().update(ctx.request.body)),
    test: (ctx: any) => respond(ctx, () => purge().test()),
    purge: (ctx: any) => respond(ctx, () => purge().manual(ctx.request.body, ctx.state.user?.email ?? null)),
    runs: (ctx: any) => respond(ctx, () => runs().find({ page: Number(ctx.query.page) || 1, pageSize: Number(ctx.query.pageSize) || 25 })),
  };
};
