export default {
  type: 'content-api',
  routes: [
    // Default content-API auth: a Strapi API token of type "custom" granting
    // plugin::cloudflare-purge.deploy.purge. Never set `auth: false` here.
    { method: 'POST', path: '/purge', handler: 'deploy.purge', config: { policies: [] } },
  ],
};
