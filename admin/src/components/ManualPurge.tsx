import type { ChangeEvent } from 'react';
import { useState } from 'react';
import { Box, Button, Dialog, Field, Flex, SingleSelect, SingleSelectOption, Textarea, Typography } from '@strapi/design-system';
import { useIntl } from 'react-intl';

import { lines, type PurgeScope } from '../api';
import { getTranslation } from '../utils/getTranslation';

interface Props {
  disabled: boolean;
  onPurge: (body: { scope: PurgeScope; urls?: string[]; confirm?: boolean }) => Promise<void>;
}

export const ManualPurge = ({ disabled, onPurge }: Props) => {
  const { formatMessage } = useIntl();
  const t = (id: string) => formatMessage({ id: getTranslation(id) });
  const [scope, setScope] = useState<PurgeScope>('content');
  const [urls, setUrls] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const send = async (confirm = false) => {
    setBusy(true);
    try {
      await onPurge(scope === 'urls' ? { scope, urls: lines(urls) } : scope === 'everything' ? { scope, confirm } : { scope });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <Box padding={6} background="neutral0" hasRadius shadow="filterShadow">
      <Flex direction="column" alignItems="stretch" gap={4}>
        <Typography variant="delta" tag="h2">{t('manual.title')}</Typography>
        <Field.Root name="scope">
          <Field.Label>{t('manual.scope')}</Field.Label>
          <SingleSelect value={scope} onChange={(value: string | number) => setScope(String(value) as PurgeScope)}>
            <SingleSelectOption value="content">{t('manual.scope.content')}</SingleSelectOption>
            <SingleSelectOption value="urls">{t('manual.scope.urls')}</SingleSelectOption>
            <SingleSelectOption value="everything">{t('manual.scope.everything')}</SingleSelectOption>
          </SingleSelect>
        </Field.Root>
        {scope === 'urls' && (
          <Field.Root name="urls">
            <Field.Label>{t('manual.urls')}</Field.Label>
            <Textarea value={urls} onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setUrls(e.target.value)} />
          </Field.Root>
        )}
        <Flex>
          <Button
            variant={scope === 'everything' ? 'danger' : 'default'}
            disabled={disabled || busy || (scope === 'urls' && lines(urls).length === 0)}
            loading={busy}
            onClick={() => (scope === 'everything' ? setConfirming(true) : void send())}
          >
            {t('manual.purge')}
          </Button>
        </Flex>
      </Flex>
      <Dialog.Root open={confirming} onOpenChange={(open: boolean) => !open && setConfirming(false)}>
        <Dialog.Content>
          <Dialog.Header>{t('manual.confirm.title')}</Dialog.Header>
          <Dialog.Body><Typography>{t('manual.confirm.body')}</Typography></Dialog.Body>
          <Dialog.Footer>
            <Dialog.Cancel><Button variant="tertiary">{t('manual.cancel')}</Button></Dialog.Cancel>
            <Dialog.Action><Button variant="danger" onClick={() => void send(true)}>{t('manual.confirm.button')}</Button></Dialog.Action>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog.Root>
    </Box>
  );
};
