import { describe, expect, it } from 'vitest';

import { errorMessage, isStale, lines } from '../admin/src/api';

describe('admin api helpers', () => {
  it('lines splits, trims and drops blanks', () => {
    expect(lines(' hilight.design \r\n\nwww.hilight.design\n')).toEqual(['hilight.design', 'www.hilight.design']);
  });

  it('errorMessage reads the Strapi error body', () => {
    expect(errorMessage({ response: { data: { error: { message: 'zoneId must be empty' } } } }, 'fallback')).toBe('zoneId must be empty');
    expect(errorMessage(new Error('network'), 'fallback')).toBe('fallback');
  });

  it('isStale flags a retrying run older than 10 minutes', () => {
    const now = Date.parse('2026-11-20T12:00:00.000Z');
    expect(isStale({ status: 'retrying', startedAt: '2026-11-20T11:49:00.000Z' }, now)).toBe(true);
    expect(isStale({ status: 'retrying', startedAt: '2026-11-20T11:55:00.000Z' }, now)).toBe(false);
    expect(isStale({ status: 'failed', startedAt: '2026-11-20T10:00:00.000Z' }, now)).toBe(false);
  });
});
