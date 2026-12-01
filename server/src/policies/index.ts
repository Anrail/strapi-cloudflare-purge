import { ACTION_PURGE, ACTION_SETTINGS } from '../constants';

/**
 * `admin::hasPermissions` requires every listed action; the log is readable with either one.
 * Registered as a named policy because route configs resolve policies by name only.
 */
export const canReadLog = (policyContext: any): boolean => {
  const ability = policyContext.state?.userAbility;
  return Boolean(ability && (ability.can(ACTION_SETTINGS) || ability.can(ACTION_PURGE)));
};

// Explicit annotation: avoids TS2742 under pnpm.
const policies: Record<string, unknown> = { 'can-read-log': canReadLog };

export default policies;
