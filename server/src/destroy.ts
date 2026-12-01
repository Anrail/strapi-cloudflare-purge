import type { Core } from '@strapi/strapi';

import { PLUGIN_ID } from './constants';

const destroy = ({ strapi }: { strapi: Core.Strapi }) => {
  strapi.plugin(PLUGIN_ID).service('purge').stop();
};

export default destroy;
