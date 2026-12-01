import { Box, Typography } from '@strapi/design-system';
import { useIntl } from 'react-intl';

import type { PublicSettings, Run } from '../api';
import { getTranslation } from '../utils/getTranslation';

interface Props {
  settings: PublicSettings;
  lastRun: Run | null;
}

/** The first problem that applies, or nothing. */
export const StatusCallout = ({ settings, lastRun }: Props) => {
  const { formatMessage } = useIntl();
  const t = (id: string, values?: Record<string, string>) => formatMessage({ id: getTranslation(id) }, values);

  const unreadable = (settings.apiToken.set && !settings.apiToken.readable) || (settings.prePurgeToken.set && !settings.prePurgeToken.readable);
  const message = !settings.encryptionAvailable
    ? t('callout.noKey')
    : unreadable
      ? t('callout.unreadable')
      : !settings.ready
        ? t('callout.incomplete')
        : lastRun?.status === 'failed'
          ? t('callout.failed', { error: lastRun.error ?? '' })
          : null;

  if (!message) return null;
  return (
    <Box padding={4} background="danger100" borderColor="danger200" hasRadius role="alert">
      <Typography textColor="danger700">{message}</Typography>
    </Box>
  );
};
