import { Badge, Box, Flex, NextLink, Pagination, PreviousLink, Table, Tbody, Td, Th, Thead, Tr, Typography } from '@strapi/design-system';
import { useIntl } from 'react-intl';

import { isStale, type Pagination as PaginationInfo, type Run } from '../api';
import { getTranslation } from '../utils/getTranslation';

interface Props {
  rows: Run[];
  pagination: PaginationInfo | null;
  onPage: (page: number) => void;
  onSelect: (row: Run) => void;
}

const TONE = { success: 'success', retrying: 'warning', failed: 'danger' } as const;
const COLUMNS = ['runs.time', 'runs.trigger', 'runs.scope', 'runs.status', 'runs.attempts', 'runs.duration'];

export const RunsTable = ({ rows, pagination, onPage, onSelect }: Props) => {
  const { formatMessage } = useIntl();
  const t = (id: string) => formatMessage({ id: getTranslation(id) });
  const now = Date.now();

  return (
    <Box background="neutral0" hasRadius shadow="filterShadow">
      <Box padding={6} paddingBottom={2}><Typography variant="delta" tag="h2">{t('runs.title')}</Typography></Box>
      <Table colCount={COLUMNS.length} rowCount={rows.length + 1}>
        <Thead>
          <Tr>{COLUMNS.map((id) => <Th key={id}><Typography variant="sigma">{t(id)}</Typography></Th>)}</Tr>
        </Thead>
        <Tbody>
          {rows.length === 0 && (
            <Tr><Td colSpan={COLUMNS.length}><Typography textColor="neutral600">{t('runs.empty')}</Typography></Td></Tr>
          )}
          {rows.map((row) => (
            <Tr key={row.id} onClick={() => onSelect(row)} style={{ cursor: 'pointer' }}>
              <Td><Typography>{row.startedAt.replace('T', ' ').slice(0, 19)}</Typography></Td>
              <Td><Typography>{row.trigger}{row.actor ? ` (${row.actor})` : ''}</Typography></Td>
              <Td><Typography>{row.scope}</Typography></Td>
              <Td>
                <Badge backgroundColor={`${TONE[row.status]}100`} textColor={`${TONE[row.status]}600`}>
                  {row.status}{isStale(row, now) ? ` (${t('runs.stale')})` : ''}
                </Badge>
              </Td>
              <Td><Typography>{row.attempts}</Typography></Td>
              <Td><Typography>{row.durationMs === null ? '—' : `${row.durationMs} ms`}</Typography></Td>
            </Tr>
          ))}
        </Tbody>
      </Table>
      {pagination && pagination.pageCount > 1 && (
        <Flex justifyContent="flex-end" alignItems="center" gap={4} padding={4}>
          <Typography textColor="neutral600">{pagination.page} / {pagination.pageCount}</Typography>
          <Pagination activePage={pagination.page} pageCount={pagination.pageCount}>
            <PreviousLink onClick={() => pagination.page > 1 && onPage(pagination.page - 1)}>Previous</PreviousLink>
            <NextLink onClick={() => pagination.page < pagination.pageCount && onPage(pagination.page + 1)}>Next</NextLink>
          </Pagination>
        </Flex>
      )}
    </Box>
  );
};
