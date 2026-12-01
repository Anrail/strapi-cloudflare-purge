import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { emptyBatch, type Batch } from '../server/src/purge/batch';
import type { Outcome } from '../server/src/purge/execute';
import { createQueue } from '../server/src/purge/queue';

const ok: Outcome = { ok: true, retryable: false, steps: [], error: null, retryAfterMs: null };
const fail = (retryable: boolean, retryAfterMs: number | null = null): Outcome => ({ ok: false, retryable, steps: [], error: 'boom', retryAfterMs });
const content = (): Batch => ({ ...emptyBatch(), content: true, events: { 'entry.publish': 1 } });
const file = (url: string): Batch => ({ ...emptyBatch(), files: [url], events: { 'media.update': 1 } });

const setup = (outcomes: Outcome[], retryDelaysMs = [1000, 2000]) => {
  const execute = vi.fn(async (_batch: Batch) => outcomes.shift() ?? ok);
  let nextId = 1;
  const runs = {
    create: vi.fn(async (_data: Record<string, unknown>) => ({ id: nextId++ })),
    update: vi.fn(async (_id: unknown, _data: Record<string, unknown>) => undefined),
  };
  const log = { error: vi.fn() };
  return { queue: createQueue({ execute, runs, retryDelaysMs, log }), execute, runs, log };
};

describe('queue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('merges the events of one debounce window into one run', async () => {
    const { queue, execute, runs } = setup([]);
    queue.enqueue(content(), 5000);
    queue.enqueue(content(), 5000);
    queue.enqueue(file('https://c/a.jpg'), 5000);
    await vi.advanceTimersByTimeAsync(4999);
    expect(execute).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0][0]).toEqual({
      content: true,
      everything: false,
      files: ['https://c/a.jpg'],
      events: { 'entry.publish': 2, 'media.update': 1 },
    });
    expect(runs.create).toHaveBeenCalledWith(
      expect.objectContaining({ trigger: 'event', scope: 'content+files', status: 'success', attempts: 1, actor: null, error: null })
    );
  });

  it('does not restart the debounce timer on later events', async () => {
    const { queue, execute } = setup([]);
    queue.enqueue(content(), 5000);
    await vi.advanceTimersByTimeAsync(4000);
    queue.enqueue(content(), 5000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('retries a retryable failure as the same row', async () => {
    const { queue, execute, runs } = setup([fail(true), ok]);
    queue.enqueue(content(), 5000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(runs.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'retrying', attempts: 1, error: 'boom' }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(execute).toHaveBeenCalledTimes(2);
    expect(runs.create).toHaveBeenCalledTimes(1);
    expect(runs.update).toHaveBeenCalledWith(1, expect.objectContaining({ status: 'success', attempts: 2, error: null }));
  });

  it('does not retry a permanent failure', async () => {
    const { queue, execute, runs } = setup([fail(false)]);
    queue.enqueue(content(), 5000);
    await vi.advanceTimersByTimeAsync(60000);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(runs.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
  });

  it('gives up after the last delay', async () => {
    const { queue, execute, runs } = setup([fail(true), fail(true), fail(true)], [1000, 2000]);
    queue.enqueue(content(), 5000);
    await vi.advanceTimersByTimeAsync(5000 + 1000 + 2000 + 60000);
    expect(execute).toHaveBeenCalledTimes(3);
    expect(runs.update).toHaveBeenLastCalledWith(1, expect.objectContaining({ status: 'failed', attempts: 3 }));
  });

  it('waits for Retry-After when it is longer than the configured delay', async () => {
    const { queue, execute } = setup([fail(true, 5000), ok]);
    queue.enqueue(content(), 5000);
    await vi.advanceTimersByTimeAsync(5000 + 1000);
    expect(execute).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(4000);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('runNow absorbs pending events, runs at once and answers with the result', async () => {
    const { queue, execute, runs } = setup([]);
    queue.enqueue(file('https://c/a.jpg'), 5000);
    const result = await queue.runNow({ ...emptyBatch(), content: true }, 'manual', 'editor@hilight.design');
    expect(result).toEqual({ runId: 1, status: 'success', error: null });
    expect(execute.mock.calls[0][0]).toMatchObject({ content: true, files: ['https://c/a.jpg'] });
    expect(runs.create).toHaveBeenCalledWith(expect.objectContaining({ trigger: 'manual', actor: 'editor@hilight.design' }));
    await vi.advanceTimersByTimeAsync(5000);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('new work during a retry wait takes over the waiting run', async () => {
    const { queue, execute, runs } = setup([fail(true), ok], [60000]);
    queue.enqueue(file('https://c/a.jpg'), 5000);
    await vi.advanceTimersByTimeAsync(5000);
    const result = await queue.runNow({ ...emptyBatch(), content: true }, 'deploy', null);
    expect(result).toEqual({ runId: 1, status: 'success', error: null });
    expect(execute.mock.calls[1][0]).toMatchObject({ content: true, files: ['https://c/a.jpg'] });
    expect(runs.create).toHaveBeenCalledTimes(1);
    expect(runs.update).toHaveBeenCalledWith(1, expect.objectContaining({ trigger: 'deploy', attempts: 2, status: 'success' }));
    await vi.advanceTimersByTimeAsync(60000);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('runs one attempt at a time', async () => {
    let release: (outcome: Outcome) => void = () => undefined;
    const execute = vi.fn(() => new Promise<Outcome>((resolve) => { release = resolve; }));
    const runs = { create: vi.fn(async () => ({ id: 1 })), update: vi.fn(async () => undefined) };
    const queue = createQueue({ execute, runs, retryDelaysMs: [], log: { error: vi.fn() } });
    const first = queue.runNow(content(), 'manual', null);
    const second = queue.runNow(content(), 'manual', null);
    await vi.advanceTimersByTimeAsync(0);
    expect(execute).toHaveBeenCalledTimes(1);
    release(ok);
    await first;
    await vi.advanceTimersByTimeAsync(0);
    expect(execute).toHaveBeenCalledTimes(2);
    release(ok);
    await second;
  });

  it('a failing log write does not break the run', async () => {
    const { queue, runs, log } = setup([]);
    runs.create.mockRejectedValueOnce(new Error('db down'));
    const result = await queue.runNow(content(), 'manual', null);
    expect(result).toEqual({ runId: null, status: 'success', error: null });
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining('db down'));
  });

  it('stop cancels the debounce and the retry', async () => {
    const { queue, execute } = setup([]);
    queue.enqueue(content(), 5000);
    queue.stop();
    await vi.advanceTimersByTimeAsync(60000);
    expect(execute).not.toHaveBeenCalled();
  });
});
