import { describe, expect, it } from 'vitest';

import { contentChangedLabel, mediaUrls, shouldPurgeEntry } from '../server/src/purge/events';

describe('shouldPurgeEntry', () => {
  it.each([
    ['entry.publish', true],
    ['entry.unpublish', true],
    ['entry.delete', true],
    ['entry.update', false], // a draft save changes nothing a visitor sees
    ['entry.create', false],
  ])('draft & publish type: %s -> %s', (event, expected) => {
    expect(shouldPurgeEntry(event, 'api::article.article', true)).toBe(expected);
  });

  it.each([
    ['entry.create', true],
    ['entry.update', true],
    ['entry.delete', true],
    ['entry.publish', false],
  ])('type without draft & publish: %s -> %s', (event, expected) => {
    expect(shouldPurgeEntry(event, 'api::setting.setting', false)).toBe(expected);
  });

  it('ignores plugin, admin and malformed uids', () => {
    expect(shouldPurgeEntry('entry.update', 'plugin::users-permissions.user', false)).toBe(false);
    expect(shouldPurgeEntry('entry.publish', 'admin::user', true)).toBe(false);
    expect(shouldPurgeEntry('entry.publish', undefined, true)).toBe(false);
  });
});

describe('mediaUrls', () => {
  const media = {
    url: 'https://cdn.hilight.design/hero.jpg',
    formats: { small: { url: 'https://cdn.hilight.design/small_hero.jpg' }, large: { url: 'https://cdn.hilight.design/large_hero.jpg' } },
  };

  it('collects the file URL and every format URL', () => {
    expect(mediaUrls(media, null)).toEqual([
      'https://cdn.hilight.design/hero.jpg',
      'https://cdn.hilight.design/small_hero.jpg',
      'https://cdn.hilight.design/large_hero.jpg',
    ]);
  });

  it('resolves relative URLs against the base and skips them without one', () => {
    const local = { url: '/uploads/a.png', formats: null };
    expect(mediaUrls(local, 'https://api.hilight.design')).toEqual(['https://api.hilight.design/uploads/a.png']);
    expect(mediaUrls(local, null)).toEqual([]);
  });

  it('tolerates missing data', () => {
    expect(mediaUrls(undefined, null)).toEqual([]);
    expect(mediaUrls({ url: null, formats: { thumb: {} } }, null)).toEqual([]);
  });
});

describe('contentChangedLabel', () => {
  it('names the source and the reason of a request', () => {
    expect(contentChangedLabel({ source: 'sequences-video-kit', reason: 'sequence.publish' })).toBe(
      'sequences-video-kit:sequence.publish'
    );
    expect(contentChangedLabel({ source: 'sequences-video-kit' })).toBe('sequences-video-kit');
  });

  it('falls back to the event name without a source', () => {
    expect(contentChangedLabel(undefined)).toBe('cloudflare-purge.content-changed');
    expect(contentChangedLabel({ reason: 'x' })).toBe('cloudflare-purge.content-changed');
  });
});
