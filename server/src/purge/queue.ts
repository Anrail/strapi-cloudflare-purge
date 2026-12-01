import { mergeBatch, scopeOf, type Batch } from './batch';
import type { Outcome } from './execute';

export type Trigger = 'event' | 'manual' | 'deploy';

interface Job {
  batch: Batch;
  trigger: Trigger;
  actor: string | null;
}

export interface RunResult {
  runId: unknown;
  status: 'success' | 'retrying' | 'failed';
  error: string | null;
}

export interface QueueDeps {
  execute(batch: Batch): Promise<Outcome>;
  runs: {
    create(data: Record<string, unknown>): Promise<{ id: unknown }>;
    update(id: unknown, data: Record<string, unknown>): Promise<void>;
  };
  /** Delay before attempt 2, 3, ... An empty array disables retries. */
  retryDelaysMs: number[];
  log: { error(message: string): void };
}

const MAX_LOGGED_FILES = 20;

const mergeJob = (older: Job, newer: Job): Job => ({
  batch: mergeBatch(older.batch, newer.batch),
  trigger: newer.trigger !== 'event' ? newer.trigger : older.trigger,
  actor: newer.actor ?? older.actor,
});

/**
 * In-memory work queue. State lives in this process only: pending and waiting batches are lost
 * on a restart (accepted in v1; the template runs a single pm2 fork process).
 */
export const createQueue = (deps: QueueDeps) => {
  /** Events collected during the debounce window. */
  let pending: Job | null = null;
  let debounce: NodeJS.Timeout | null = null;
  /** A failed run waiting for its next attempt. */
  let waiting: { job: Job; attempt: number; runId: unknown; timer: NodeJS.Timeout } | null = null;
  /** Serializes attempts: at most one is in flight. */
  let chain: Promise<unknown> = Promise.resolve();
  let stopped = false;

  const report = (err: unknown) => deps.log.error(`[cloudflare-purge] run failed unexpectedly: ${(err as Error).message}`);

  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.then(fn, fn);
    chain = next.catch(() => undefined);
    return next;
  };

  const persist = async (runId: unknown, startedAt: string, data: Record<string, unknown>): Promise<unknown> => {
    try {
      if (runId === null) return (await deps.runs.create({ startedAt, ...data })).id;
      await deps.runs.update(runId, data);
      return runId;
    } catch (err) {
      deps.log.error(`[cloudflare-purge] cannot write the run log: ${(err as Error).message}`);
      return runId;
    }
  };

  const attempt = async (job: Job, n: number, runId: unknown): Promise<RunResult> => {
    const started = Date.now();
    let outcome: Outcome;
    try {
      outcome = await deps.execute(job.batch);
    } catch (err) {
      outcome = { ok: false, retryable: false, steps: [], error: (err as Error).message, retryAfterMs: null };
    }
    const willRetry = !outcome.ok && outcome.retryable && n <= deps.retryDelaysMs.length && !stopped;
    const status: RunResult['status'] = outcome.ok ? 'success' : willRetry ? 'retrying' : 'failed';

    const id = await persist(runId, new Date(started).toISOString(), {
      trigger: job.trigger,
      actor: job.actor,
      scope: scopeOf(job.batch),
      status,
      attempts: n,
      durationMs: Date.now() - started,
      error: outcome.error,
      details: {
        events: job.batch.events,
        fileCount: job.batch.files.length,
        files: job.batch.files.slice(0, MAX_LOGGED_FILES),
        steps: outcome.steps.map(({ retryable: _r, retryAfterMs: _a, ...step }) => step),
      },
    });

    if (willRetry) {
      const delay = Math.max(deps.retryDelaysMs[n - 1], outcome.retryAfterMs ?? 0);
      const timer = setTimeout(() => {
        const w = waiting;
        waiting = null;
        if (w) void serial(() => attempt(w.job, w.attempt + 1, w.runId)).catch(report);
      }, delay);
      timer.unref?.();
      waiting = { job, attempt: n, runId: id, timer };
    }
    return { runId: id, status, error: outcome.error };
  };

  /** Runs `job` after whatever is in flight; a waiting retry is taken over and merged in. */
  const start = (job: Job): Promise<RunResult> =>
    serial(() => {
      const w = waiting;
      if (!w) return attempt(job, 1, null);
      clearTimeout(w.timer);
      waiting = null;
      return attempt(mergeJob(w.job, job), w.attempt + 1, w.runId);
    });

  const flush = () => {
    debounce = null;
    const job = pending;
    pending = null;
    if (job) void start(job).catch(report);
  };

  return {
    /** Event path: joins the pending batch; the first event of a window starts the timer. */
    enqueue(batch: Batch, debounceMs: number): void {
      if (stopped) return;
      const job: Job = { batch, trigger: 'event', actor: null };
      pending = pending ? mergeJob(pending, job) : job;
      if (!debounce) {
        debounce = setTimeout(flush, debounceMs);
        debounce.unref?.();
      }
    },

    /** Manual / deploy path: no debounce; resolves with the result of the first attempt. */
    runNow(batch: Batch, trigger: Trigger, actor: string | null): Promise<RunResult> {
      const job: Job = { batch, trigger, actor };
      const merged = pending ? mergeJob(pending, job) : job;
      pending = null;
      if (debounce) {
        clearTimeout(debounce);
        debounce = null;
      }
      return start(merged);
    },

    stop(): void {
      stopped = true;
      if (debounce) clearTimeout(debounce);
      if (waiting) clearTimeout(waiting.timer);
      debounce = null;
      waiting = null;
      pending = null;
    },
  };
};

export type Queue = ReturnType<typeof createQueue>;
