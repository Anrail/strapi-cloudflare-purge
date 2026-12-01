import { useCallback, useEffect, useState } from 'react';
import { Flex } from '@strapi/design-system';
import { Layouts, Page, useFetchClient, useNotification, useRBAC } from '@strapi/strapi/admin';
import { useIntl } from 'react-intl';

import { ACTION_PURGE, ACTION_SETTINGS, PURGE_URL, RUNS_URL, SETTINGS_URL, TEST_URL, errorMessage } from '../api';
import type { Pagination, PublicSettings, PurgeScope, Run } from '../api';
import { ManualPurge } from '../components/ManualPurge';
import { RunModal } from '../components/RunModal';
import { RunsTable } from '../components/RunsTable';
import { SettingsForm } from '../components/SettingsForm';
import { StatusCallout } from '../components/StatusCallout';
import { getTranslation } from '../utils/getTranslation';

const PAGE_SIZE = 10;
// Any one of the two actions opens the page (the admin matches permissions with "some").
const PERMISSIONS = [
  { action: ACTION_SETTINGS, subject: null },
  { action: ACTION_PURGE, subject: null },
];

const SettingsPage = () => {
  const { formatMessage } = useIntl();
  const t = (id: string, values?: Record<string, string>) => formatMessage({ id: getTranslation(id) }, values);
  const { get, put, post } = useFetchClient();
  const { toggleNotification } = useNotification();
  const { allowedActions, isLoading: rbacLoading } = useRBAC(PERMISSIONS);
  const canSettings = Boolean(allowedActions.canSettings);
  const canPurge = Boolean(allowedActions.canPurge);

  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Run | null>(null);

  const loadRuns = useCallback(async () => {
    try {
      const { data } = await get<{ results: Run[]; pagination: Pagination }>(`${RUNS_URL}?page=${page}&pageSize=${PAGE_SIZE}`);
      setRuns(data.results);
      setPagination(data.pagination);
    } catch {
      toggleNotification({ type: 'danger', message: t('runs.error') });
    }
  }, [get, page, toggleNotification]);

  useEffect(() => {
    if (rbacLoading || !canSettings) return;
    get<PublicSettings>(SETTINGS_URL)
      .then(({ data }) => setSettings(data))
      .catch(() => setSettings(null));
  }, [get, rbacLoading, canSettings]);

  useEffect(() => {
    if (!rbacLoading) void loadRuns();
  }, [loadRuns, rbacLoading]);

  const save = async (payload: Record<string, unknown>) => {
    try {
      const { data } = await put<PublicSettings>(SETTINGS_URL, payload);
      setSettings(data);
      toggleNotification({ type: 'success', message: t('form.saved') });
    } catch (err) {
      toggleNotification({ type: 'danger', message: errorMessage(err, t('form.saveFailed')) });
    }
  };

  const test = async () => {
    try {
      const { data } = await post<{ ok: boolean; error: string | null }>(TEST_URL, {});
      toggleNotification(data.ok ? { type: 'success', message: t('form.test.ok') } : { type: 'danger', message: t('form.test.failed', { error: data.error ?? '' }) });
    } catch (err) {
      toggleNotification({ type: 'danger', message: errorMessage(err, t('form.test.failed', { error: '' })) });
    }
  };

  const purge = async (body: { scope: PurgeScope; urls?: string[]; confirm?: boolean }) => {
    try {
      const { data } = await post<{ status: string; error: string | null }>(PURGE_URL, body);
      toggleNotification(
        data.status === 'success'
          ? { type: 'success', message: t('manual.done') }
          : { type: 'danger', message: t('manual.failed', { error: data.error ?? '' }) }
      );
    } catch (err) {
      toggleNotification({ type: 'danger', message: errorMessage(err, t('manual.failed', { error: '' })) });
    }
    setPage(1);
    await loadRuns();
  };

  if (rbacLoading) return <Page.Loading />;

  return (
    <Page.Protect permissions={PERMISSIONS}>
      <Page.Title>{t('page.title')}</Page.Title>
      <Layouts.Root>
        <Layouts.Header title={t('page.title')} subtitle={t('page.subtitle')} />
        <Layouts.Content>
          <Flex direction="column" alignItems="stretch" gap={4}>
            {settings && <StatusCallout settings={settings} lastRun={page === 1 ? (runs[0] ?? null) : null} />}
            {canSettings && settings && <SettingsForm settings={settings} onSave={save} onTest={test} />}
            {canPurge && <ManualPurge disabled={settings ? !settings.ready : false} onPurge={purge} />}
            <RunsTable rows={runs} pagination={pagination} onPage={setPage} onSelect={setSelected} />
          </Flex>
        </Layouts.Content>
      </Layouts.Root>
      <RunModal run={selected} onClose={() => setSelected(null)} />
    </Page.Protect>
  );
};

export { SettingsPage };
export default SettingsPage;
