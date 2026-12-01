import { ValidationError } from '../errors';
import { httpUrls } from '../settings/validate';

/** What one run has to clear. */
export interface Batch {
  /** Rendered pages changed: purge the frontend cache, then the frontend hostnames. */
  content: boolean;
  /** Purge the whole zone. */
  everything: boolean;
  /** Absolute URLs for single-file purge. */
  files: string[];
  /** Event name -> how many were merged in (for the log). */
  events: Record<string, number>;
}

export const emptyBatch = (): Batch => ({ content: false, everything: false, files: [], events: {} });

export const mergeBatch = (a: Batch, b: Batch): Batch => {
  const events = { ...a.events };
  for (const [name, count] of Object.entries(b.events)) events[name] = (events[name] ?? 0) + count;
  return {
    content: a.content || b.content,
    everything: a.everything || b.everything,
    files: [...new Set([...a.files, ...b.files])],
    events,
  };
};

export const scopeOf = (batch: Batch): string => {
  if (batch.everything) return 'everything';
  if (batch.content) return batch.files.length > 0 ? 'content+files' : 'content';
  return 'files';
};

const MAX_MANUAL_URLS = 100;

/** Body of the manual purge route -> batch. */
export const manualBatch = (input: unknown): Batch => {
  const body = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  switch (body.scope) {
    case 'content':
      return { ...emptyBatch(), content: true };
    case 'urls': {
      const files = httpUrls(body.urls, 'urls', MAX_MANUAL_URLS);
      if (files.length === 0) throw new ValidationError('urls: at least one URL is required');
      return { ...emptyBatch(), files };
    }
    case 'everything':
      if (body.confirm !== true) throw new ValidationError('Purging everything requires confirm: true');
      return { ...emptyBatch(), everything: true };
    default:
      throw new ValidationError('scope must be "content", "urls" or "everything"');
  }
};
