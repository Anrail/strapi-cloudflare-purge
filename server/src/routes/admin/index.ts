import { ACTION_PURGE, ACTION_SETTINGS } from '../../constants';

const requires = (action: string) => ['admin::isAuthenticatedAdmin', { name: 'admin::hasPermissions', config: { actions: [action] } }];

export default {
  type: 'admin',
  routes: [
    { method: 'GET', path: '/settings', handler: 'admin.getSettings', config: { policies: requires(ACTION_SETTINGS) } },
    { method: 'PUT', path: '/settings', handler: 'admin.updateSettings', config: { policies: requires(ACTION_SETTINGS) } },
    { method: 'POST', path: '/test', handler: 'admin.test', config: { policies: requires(ACTION_SETTINGS) } },
    { method: 'POST', path: '/purge', handler: 'admin.purge', config: { policies: requires(ACTION_PURGE) } },
    { method: 'GET', path: '/runs', handler: 'admin.runs', config: { policies: ['admin::isAuthenticatedAdmin', 'plugin::cloudflare-purge.can-read-log'] } },
  ],
};
