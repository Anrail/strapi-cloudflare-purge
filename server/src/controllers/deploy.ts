import type { Core } from '@strapi/strapi';

import { PLUGIN_ID } from '../constants';
import type { PurgeService } from '../services/purge';
import { respond } from './admin';

export const deploy = ({ strapi }: { strapi: Core.Strapi }) => ({
  /** Called by CI after a frontend deploy. 200 = purged, 502 = the first attempt failed. */
  purge: (ctx: any) =>
    respond(ctx, async () => {
      const service = strapi.plugin(PLUGIN_ID).service('purge') as PurgeService;
      const result = await service.deploy();
      ctx.status = result.status === 'success' ? 200 : 502;
      return { status: result.status, runId: result.runId, error: result.error };
    }),
});
