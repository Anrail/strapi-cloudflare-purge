export const ENTRY_EVENTS = ['entry.create', 'entry.update', 'entry.delete', 'entry.publish', 'entry.unpublish'] as const;
export const MEDIA_EVENTS = ['media.update', 'media.delete'] as const;

// With draft & publish, `entry.create` / `entry.update` fire on every draft save.
const WITH_DRAFT_AND_PUBLISH = new Set<string>(['entry.publish', 'entry.unpublish', 'entry.delete']);
const WITHOUT_DRAFT_AND_PUBLISH = new Set<string>(['entry.create', 'entry.update', 'entry.delete']);

/** Only project content types (`api::`) are page content. */
export const shouldPurgeEntry = (event: string, uid: unknown, draftAndPublish: boolean): boolean =>
  typeof uid === 'string' &&
  uid.startsWith('api::') &&
  (draftAndPublish ? WITH_DRAFT_AND_PUBLISH : WITHOUT_DRAFT_AND_PUBLISH).has(event);

interface MediaLike {
  url?: unknown;
  formats?: Record<string, { url?: unknown } | null> | null;
}

/** The file URL and its format URLs, absolute. A relative URL without a base is skipped. */
export const mediaUrls = (media: MediaLike | null | undefined, baseUrl: string | null): string[] => {
  const raw = [media?.url, ...Object.values(media?.formats ?? {}).map((format) => format?.url)];
  const urls = new Set<string>();
  for (const value of raw) {
    if (typeof value !== 'string' || value === '') continue;
    try {
      const url = baseUrl ? new URL(value, baseUrl) : new URL(value);
      if (url.protocol === 'http:' || url.protocol === 'https:') urls.add(url.toString());
    } catch {
      /* relative URL without a base: nothing to purge */
    }
  }
  return [...urls];
};
