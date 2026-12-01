import type { ChangeEvent } from 'react';
import { useEffect, useState } from 'react';
import { Box, Button, Field, Flex, TextInput, Textarea, Toggle, Typography } from '@strapi/design-system';
import { useIntl } from 'react-intl';

import { lines, type PublicSettings } from '../api';
import { getTranslation } from '../utils/getTranslation';

interface Props {
  settings: PublicSettings;
  onSave: (payload: Record<string, unknown>) => Promise<void>;
  onTest: () => Promise<void>;
}

interface FormState {
  enabled: boolean;
  zoneId: string;
  apiToken: string;
  hostnames: string;
  prePurgeUrls: string;
  prePurgeToken: string;
  debounceSeconds: string;
  entries: boolean;
  media: boolean;
}

const toForm = (s: PublicSettings): FormState => ({
  enabled: s.enabled,
  zoneId: s.zoneId,
  apiToken: '',
  hostnames: s.hostnames.join('\n'),
  prePurgeUrls: s.prePurgeUrls.join('\n'),
  prePurgeToken: '',
  debounceSeconds: String(s.debounceSeconds),
  entries: s.events.entries,
  media: s.events.media,
});

const mask = (last4: string | null) => (last4 ? `••••${last4}` : '');

export const SettingsForm = ({ settings, onSave, onTest }: Props) => {
  const { formatMessage } = useIntl();
  const t = (id: string) => formatMessage({ id: getTranslation(id) });
  const [form, setForm] = useState<FormState>(() => toForm(settings));
  const [busy, setBusy] = useState(false);

  useEffect(() => setForm(toForm(settings)), [settings]);

  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(settings));
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const text = (key: 'zoneId' | 'apiToken' | 'prePurgeToken' | 'debounceSeconds') => (e: ChangeEvent<HTMLInputElement>) => set(key, e.target.value);
  const area = (key: 'hostnames' | 'prePurgeUrls') => (e: ChangeEvent<HTMLTextAreaElement>) => set(key, e.target.value);
  const toggle = (key: 'enabled' | 'entries' | 'media') => (e: ChangeEvent<HTMLInputElement>) => set(key, e.target.checked);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(() =>
      onSave({
        enabled: form.enabled,
        zoneId: form.zoneId,
        hostnames: lines(form.hostnames),
        prePurgeUrls: lines(form.prePurgeUrls),
        debounceSeconds: Number(form.debounceSeconds),
        events: { entries: form.entries, media: form.media },
        // An empty token field means "keep the stored one": the key is left out.
        ...(form.apiToken ? { apiToken: form.apiToken } : {}),
        ...(form.prePurgeToken ? { prePurgeToken: form.prePurgeToken } : {}),
      })
    );

  return (
    <Box padding={6} background="neutral0" hasRadius shadow="filterShadow">
      <Flex direction="column" alignItems="stretch" gap={4}>
        <Typography variant="delta" tag="h2">{t('form.title')}</Typography>
        <Field.Root name="zoneId">
          <Field.Label>{t('form.zoneId')}</Field.Label>
          <TextInput value={form.zoneId} onChange={text('zoneId')} />
        </Field.Root>
        <Field.Root name="apiToken" hint={t('form.apiToken.hint')}>
          <Field.Label>{t('form.apiToken')}</Field.Label>
          <TextInput type="password" autoComplete="new-password" value={form.apiToken} placeholder={mask(settings.apiToken.last4)} onChange={text('apiToken')} />
          <Field.Hint />
        </Field.Root>
        <Field.Root name="hostnames" hint={t('form.hostnames.hint')}>
          <Field.Label>{t('form.hostnames')}</Field.Label>
          <Textarea value={form.hostnames} onChange={area('hostnames')} />
          <Field.Hint />
        </Field.Root>
        <Field.Root name="prePurgeUrls" hint={t('form.prePurgeUrls.hint')}>
          <Field.Label>{t('form.prePurgeUrls')}</Field.Label>
          <Textarea value={form.prePurgeUrls} onChange={area('prePurgeUrls')} />
          <Field.Hint />
        </Field.Root>
        <Field.Root name="prePurgeToken" hint={t('form.prePurgeToken.hint')}>
          <Field.Label>{t('form.prePurgeToken')}</Field.Label>
          <TextInput type="password" autoComplete="new-password" value={form.prePurgeToken} placeholder={mask(settings.prePurgeToken.last4)} onChange={text('prePurgeToken')} />
          <Field.Hint />
        </Field.Root>
        <Field.Root name="debounceSeconds">
          <Field.Label>{t('form.debounce')}</Field.Label>
          <TextInput type="number" min={1} max={60} value={form.debounceSeconds} onChange={text('debounceSeconds')} />
        </Field.Root>
        <Flex gap={6} wrap="wrap">
          {(['enabled', 'entries', 'media'] as const).map((key) => (
            <Field.Root key={key} name={key}>
              <Field.Label>{t(`form.${key}`)}</Field.Label>
              <Toggle checked={form[key]} onChange={toggle(key)} onLabel={t('form.on')} offLabel={t('form.off')} />
            </Field.Root>
          ))}
        </Flex>
        <Flex gap={2}>
          <Button onClick={save} disabled={busy || !dirty} loading={busy}>{t('form.save')}</Button>
          <Button variant="secondary" onClick={() => run(onTest)} disabled={busy || dirty || !settings.ready}>{t('form.test')}</Button>
        </Flex>
      </Flex>
    </Box>
  );
};
