import { describe, expect, it } from 'vitest';

import { ValidationError } from '../server/src/errors';
import { emptyBatch, manualBatch, mergeBatch, scopeOf } from '../server/src/purge/batch';

describe('batch', () => {
  it('merges flags, files and event counters', () => {
    const a = { content: true, everything: false, files: ['https://c/a.jpg'], events: { 'entry.publish': 1 } };
    const b = { content: false, everything: false, files: ['https://c/a.jpg', 'https://c/b.jpg'], events: { 'entry.publish': 2, 'media.update': 1 } };
    expect(mergeBatch(a, b)).toEqual({
      content: true,
      everything: false,
      files: ['https://c/a.jpg', 'https://c/b.jpg'],
      events: { 'entry.publish': 3, 'media.update': 1 },
    });
  });

  it('labels the scope', () => {
    expect(scopeOf({ ...emptyBatch(), content: true })).toBe('content');
    expect(scopeOf({ ...emptyBatch(), files: ['https://c/a'] })).toBe('files');
    expect(scopeOf({ ...emptyBatch(), content: true, files: ['https://c/a'] })).toBe('content+files');
    expect(scopeOf({ ...emptyBatch(), content: true, everything: true })).toBe('everything');
  });

  it('builds a manual batch per scope', () => {
    expect(manualBatch({ scope: 'content' })).toMatchObject({ content: true, everything: false, files: [] });
    expect(manualBatch({ scope: 'urls', urls: ['https://cdn.hilight.design/a.mp4'] })).toMatchObject({
      content: false,
      files: ['https://cdn.hilight.design/a.mp4'],
    });
    expect(manualBatch({ scope: 'everything', confirm: true })).toMatchObject({ everything: true });
  });

  it.each([
    [{ scope: 'everything' }, /confirm/],
    [{ scope: 'urls', urls: [] }, /at least one/],
    [{ scope: 'urls', urls: ['/relative'] }, /urls/],
    [{ scope: 'urls', urls: Array.from({ length: 101 }, (_, i) => `https://c/${i}`) }, /at most 100/],
    [{ scope: 'all' }, /scope/],
    [null, /scope/],
  ])('rejects %j', (input, message) => {
    expect(() => manualBatch(input)).toThrow(ValidationError);
    expect(() => manualBatch(input)).toThrow(message);
  });
});
