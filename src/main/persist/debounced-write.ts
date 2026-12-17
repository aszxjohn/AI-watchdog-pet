/**
 * main/persist: the delay main/settings and main/pool share between a change
 * and writing their file (settings.json, assignments.json). Several changes
 * in a row are written once, `delayMs` after the first of them; a later one
 * does not push the write back.
 *
 * The owner keeps what is pending and whether it may write at all, and its
 * `write` does the writing (through main/persist/files) and the logging.
 */

export interface DebouncedWrite {
  /** Writes after the delay, unless a write is already waiting for it. */
  schedule(): void;
  /**
   * Writes now, cancelling the write that was waiting, if any. `write` is
   * called either way: it knows whether anything is pending. Throws what
   * `write` throws.
   */
  flush(): void;
}

export function createDebouncedWrite(
  write: () => void,
  delayMs: number,
): DebouncedWrite {
  let timer: ReturnType<typeof setTimeout> | undefined;

  return {
    schedule() {
      if (timer !== undefined) {
        return;
      }
      timer = setTimeout(() => {
        timer = undefined;
        write();
      }, delayMs);
    },

    flush() {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      write();
    },
  };
}
