import type { Core } from '@strapi/strapi';

import { CONFIG_UID, type PluginConfig } from '../config';
import { RUN_UID } from '../constants';

const MAX_PAGE_SIZE = 100;

export const runs = ({ strapi }: { strapi: Core.Strapi }) => {
  // db.query, not the Document Service: no entry.* events, so the log can never trigger a purge.
  const query = () => strapi.db.query(RUN_UID);

  const prune = async (): Promise<void> => {
    const { maxRuns } = strapi.config.get(CONFIG_UID) as PluginConfig;
    const [edge] = await query().findMany({ select: ['id'], orderBy: { id: 'desc' }, offset: maxRuns, limit: 1 });
    if (edge) await query().deleteMany({ where: { id: { $lte: edge.id } } });
  };

  return {
    async create(data: Record<string, unknown>): Promise<{ id: unknown }> {
      const row = await query().create({ data });
      await prune();
      return { id: row.id };
    },

    async update(id: unknown, data: Record<string, unknown>): Promise<void> {
      await query().update({ where: { id }, data });
    },

    async find(params: { page?: number; pageSize?: number } = {}) {
      const pageSize = Math.min(Math.max(Math.trunc(params.pageSize ?? 25) || 25, 1), MAX_PAGE_SIZE);
      const page = Math.max(Math.trunc(params.page ?? 1) || 1, 1);
      const [results, total] = await Promise.all([
        query().findMany({ orderBy: { id: 'desc' }, limit: pageSize, offset: (page - 1) * pageSize }),
        query().count(),
      ]);
      return { results, pagination: { page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)), total } };
    },

    prune,
  };
};

export type RunsService = ReturnType<typeof runs>;
