/** One row per purge run. Written with strapi.db.query, hidden from CM and CTB. */
export const run = {
  schema: {
    kind: 'collectionType',
    collectionName: 'cloudflare_purge_runs',
    info: {
      singularName: 'run',
      pluralName: 'runs',
      displayName: 'Cloudflare purge run',
      description: 'Log of cache purges (cloudflare-purge plugin)',
    },
    options: { draftAndPublish: false, timestamps: false },
    pluginOptions: {
      'content-manager': { visible: false },
      'content-type-builder': { visible: false },
    },
    attributes: {
      startedAt: { type: 'datetime', required: true },
      trigger: { type: 'string', required: true, maxLength: 16 },
      scope: { type: 'string', required: true, maxLength: 32 },
      status: { type: 'string', required: true, maxLength: 16 },
      attempts: { type: 'integer', required: true },
      durationMs: { type: 'integer' },
      actor: { type: 'string', maxLength: 255 },
      // `text`, not `string`: an error message can exceed varchar(255) on PostgreSQL / MySQL.
      error: { type: 'text' },
      details: { type: 'json' },
    },
  },
};
