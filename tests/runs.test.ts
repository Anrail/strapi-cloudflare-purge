import { describe, expect, it, vi } from 'vitest';

import { RUN_UID } from '../server/src/constants';
import { runs } from '../server/src/services/runs';
import { makeStrapi } from './helpers/strapi';

/** A fake table: rows are appended with increasing ids. */
const withTable = (maxRuns = 3) => {
  const fake = makeStrapi({ pluginConfig: { maxRuns } });
  const rows: Array<Record<string, any>> = [];
  let nextId = 1;
  const query = {
    create: vi.fn(async ({ data }: any) => {
      const row = { id: nextId++, ...data };
      rows.push(row);
      return row;
    }),
    update: vi.fn(async ({ where, data }: any) => Object.assign(rows.find((r) => r.id === where.id)!, data)),
    count: vi.fn(async () => rows.length),
    findMany: vi.fn(async ({ limit, offset = 0 }: any) => [...rows].sort((a, b) => b.id - a.id).slice(offset, offset + limit)),
    deleteMany: vi.fn(async ({ where }: any) => {
      const keep = rows.filter((r) => r.id > where.id.$lte);
      rows.splice(0, rows.length, ...keep);
    }),
  };
  fake.strapi.db = { query: vi.fn((uid: string) => (uid === RUN_UID ? query : null)) };
  return { ...fake, rows, query };
};

describe('runs service', () => {
  it('creates a row and returns its id', async () => {
    const { strapi, rows } = withTable();
    expect(await runs({ strapi }).create({ status: 'success' })).toEqual({ id: 1 });
    expect(rows).toEqual([{ id: 1, status: 'success' }]);
  });

  it('keeps only the newest maxRuns rows', async () => {
    const { strapi, rows } = withTable(3);
    const service = runs({ strapi });
    for (let i = 0; i < 5; i += 1) await service.create({ n: i });
    expect(rows.map((r) => r.id)).toEqual([3, 4, 5]);
  });

  it('updates a row', async () => {
    const { strapi, rows } = withTable();
    const service = runs({ strapi });
    const { id } = await service.create({ status: 'retrying' });
    await service.update(id, { status: 'success', attempts: 2 });
    expect(rows[0]).toMatchObject({ status: 'success', attempts: 2 });
  });

  it('pages newest first and clamps pageSize', async () => {
    const { strapi, query } = withTable(50);
    const service = runs({ strapi });
    for (let i = 0; i < 5; i += 1) await service.create({ n: i });
    const page = await service.find({ page: 2, pageSize: 2 });
    expect(page.results.map((r: any) => r.id)).toEqual([3, 2]);
    expect(page.pagination).toEqual({ page: 2, pageSize: 2, pageCount: 3, total: 5 });
    await service.find({ page: 0, pageSize: 5000 });
    expect(query.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 100, offset: 0 }));
  });
});
