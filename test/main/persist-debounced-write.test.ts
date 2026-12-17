/**
 * main/persist's createDebouncedWrite with fake timers and a counted write.
 * What main/settings and main/pool write through it is in their own tests.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDebouncedWrite } from '../../src/main/persist/debounced-write';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createDebouncedWrite', () => {
  it('writes once, the delay after the first of several calls; flush writes at once and cancels the waiting write', () => {
    const write = vi.fn();
    const pending = createDebouncedWrite(write, 500);

    pending.schedule();
    vi.advanceTimersByTime(400);
    pending.schedule();
    expect(write).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(write).toHaveBeenCalledTimes(1);

    // A change after that write waits for a delay of its own.
    pending.schedule();
    expect(vi.getTimerCount()).toBe(1);
    pending.flush();
    expect(write).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});
