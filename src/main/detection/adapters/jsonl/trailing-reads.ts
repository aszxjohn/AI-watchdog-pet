/**
 * main/detection/adapters/jsonl/trailing-reads: reading a transcript once
 * more a moment after a change of it was read (Story 2.6). chokidar reports
 * at most one `change` of a path per 50 ms, so a record written right after
 * another would wait for the file's next write. One timer per file, moved
 * later by each change of it; a read that finds nothing new does nothing.
 */
import { TRAILING_READ_MS } from '../../../../shared/constants';
import type { AdapterContext } from '../../adapter';

export interface TrailingReads {
  /**
   * Reads `file` again TRAILING_READ_MS from now; a trailing read already
   * waiting for it is moved to then.
   */
  arm(
    timers: Pick<AdapterContext, 'setTimer' | 'clearTimer'>,
    file: string,
  ): void;
  /** Cancels every trailing read waiting to run. */
  cancelAll(): void;
}

/** `read` reads what is new in a transcript; it must not throw. */
export function createTrailingReads(
  read: (file: string) => void,
): TrailingReads {
  /** How to cancel each trailing read waiting to run, by path. */
  const waiting = new Map<string, () => void>();
  return {
    arm({ setTimer, clearTimer }, file) {
      waiting.get(file)?.();
      const handle = setTimer(() => {
        waiting.delete(file);
        read(file);
      }, TRAILING_READ_MS);
      waiting.set(file, () => {
        clearTimer(handle);
      });
    },

    cancelAll() {
      for (const cancel of waiting.values()) {
        cancel();
      }
      waiting.clear();
    },
  };
}
