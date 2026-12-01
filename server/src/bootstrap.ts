import type { Core } from '@strapi/strapi';

import { PLUGIN_ID } from './constants';

const RBAC_ACTIONS = [
  { section: 'plugins', displayName: 'Edit the settings', uid: 'settings', pluginName: PLUGIN_ID },
  { section: 'plugins', displayName: 'Purge the cache manually', uid: 'purge', pluginName: PLUGIN_ID },
];

const bootstrap = async ({ strapi }: { strapi: Core.Strapi }) => {
  await strapi.service('admin::permission').actionProvider.registerMany(RBAC_ACTIONS);
  strapi.plugin(PLUGIN_ID).service('purge').subscribe();
};

export default bootstrap;
