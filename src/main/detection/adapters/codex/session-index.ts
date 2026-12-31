/**
 * main/detection/adapters/codex/session-index: reads Codex CLI's name index
 * (`~/.codex/session_index.jsonl`, injected as `file`), where the name a
 * thread was given is written (Story 2.5).
 *
 * The index is JSON Lines, every line `{id, thread_name, updated_at}`. Codex
 * CLI appends a line when a thread is renamed, and writes the whole index
 * anew (a temporary file put in its place) when a thread is deleted. Of the
 * lines with one thread's `id`, the last one counts: its `thread_name` is
 * the thread's name, and a blank one takes the name away. This follows what
 * Codex CLI 0.180.0 writes, as read from its source.
 *
 * Read-only, and this one file only: it takes the file's stats and opens it
 * to read. The `session_index.jsonl.lock` beside it is never opened, nor is
 * anything else.
 *
 * - The index is read again only when its size or its modification time is
 *   not what it was at the last read that worked. Otherwise nothing is
 *   opened, and that read's names are returned again (the same Map).
 * - Of an index longer than CODEX_NAME_INDEX_MAX_BYTES, only that much of
 *   its end is read; the line the read starts in the middle of is skipped.
 * - Lines are read leniently (../jsonl/records). A line that is no JSON
 *   object, or whose `id` is not a string of 1 to DETECTION_ID_MAX_LENGTH
 *   characters, is skipped; so is what follows the last line break (a line
 *   still being written). A name is trimmed and cut to
 *   DETECTION_ID_MAX_LENGTH characters, as every source's display name is
 *   (displayNameOf). A `thread_name` that is no string or is blank takes
 *   the thread's name away.
 * - No index (`ENOENT`) is the usual state before the first rename: no
 *   names, and `problem` is INDEX_MISSING. When it is there again it is
 *   read, whatever its size and modification time.
 * - Anything else that fails (taking the stats, opening, reading; or the
 *   path is no regular file) keeps the names of the last read that worked,
 *   with the error's code as `problem`, and is tried again at the next
 *   read. So the names do not fall back to the folders' for the moment the
 *   index is being replaced.
 *
 * It never throws and logs nothing: the adapter does (./codex).
 */
import nodeFs from 'node:fs';
import { CODEX_NAME_INDEX_MAX_BYTES } from '../../../../shared/constants';
import { errorCode } from '../../../log/run-log';
import {
  readRange,
  splitLines,
  tailRead,
  type TranscriptFs,
} from '../jsonl/read';
import { displayNameOf, idOf, parseRecordLine } from '../jsonl/records';

/** `problem` when there is no index. */
export const INDEX_MISSING = 'missing';

/** `problem` when the index's path is there but is no regular file. */
export const INDEX_NOT_A_FILE = 'not-a-file';

/** The names of no index. */
const NO_NAMES: ReadonlyMap<string, string> = new Map();

/** What one read of the index gave. */
export interface SessionIndexRead {
  /**
   * The name of each thread that has one, by thread id: the `thread_name`
   * of the last line with that id. The same Map as the read before gave
   * when the index did not change; a later read never changes a Map it
   * returned.
   */
  readonly names: ReadonlyMap<string, string>;
  /**
   * Why `names` was not read from the index just now: null when it was (or
   * the index is as it was at the last read); INDEX_MISSING when there is
   * no index; otherwise an error code (INDEX_NOT_A_FILE, `EACCES`, ...).
   */
  readonly problem: string | null;
}

export interface SessionIndexReader {
  /** Reads the index now. Never throws. */
  read(): SessionIndexRead;
}

/** The parts of node:fs used here, all read-only. */
export type SessionIndexFs = Pick<
  TranscriptFs,
  'statSync' | 'openSync' | 'readSync' | 'closeSync'
>;

export interface SessionIndexReaderOptions {
  /** Codex CLI's name index: `~/.codex/session_index.jsonl`. */
  readonly file: string;
  /** The file system (default node:fs). */
  readonly fs?: SessionIndexFs | undefined;
}

export function createSessionIndexReader({
  file,
  fs = nodeFs,
}: SessionIndexReaderOptions): SessionIndexReader {
  /** The names of the last read that worked; none while there is no index. */
  let names = NO_NAMES;
  /**
   * The index's size and modification time at that read; null before any,
   * and once the index was not there.
   */
  let seen: { readonly size: number; readonly mtimeMs: number } | null = null;

  /**
   * Opens the index, of `size` bytes, and reads the names in its last
   * CODEX_NAME_INDEX_MAX_BYTES. Throws what opening or reading throws.
   */
  function readNames(size: number): ReadonlyMap<string, string> {
    const found = new Map<string, string>();
    const fd = fs.openSync(file, 'r');
    try {
      const { from, carry } = tailRead(size, CODEX_NAME_INDEX_MAX_BYTES);
      const { lines } = splitLines(carry, readRange(fs, fd, from, size));
      for (const line of lines) {
        const record = parseRecordLine(line);
        const id = record === null ? null : idOf(record.id);
        if (record === null || id === null) {
          continue;
        }
        const name = displayNameOf(record.thread_name);
        if (name !== null) {
          found.set(id, name);
        } else {
          found.delete(id);
        }
      }
    } finally {
      try {
        fs.closeSync(fd);
      } catch {
        // Closing a file opened to read loses nothing.
      }
    }
    return found;
  }

  return {
    read() {
      let size: number;
      let mtimeMs: number;
      try {
        const stats = fs.statSync(file);
        if (!stats.isFile()) {
          return { names, problem: INDEX_NOT_A_FILE };
        }
        ({ size, mtimeMs } = stats);
      } catch (error) {
        const code = errorCode(error);
        if (code !== 'ENOENT') {
          return { names, problem: code };
        }
        names = NO_NAMES;
        seen = null;
        return { names, problem: INDEX_MISSING };
      }
      if (seen !== null && seen.size === size && seen.mtimeMs === mtimeMs) {
        return { names, problem: null };
      }
      try {
        names = readNames(size);
      } catch (error) {
        // Not remembered as seen: the next read tries again.
        return { names, problem: errorCode(error) };
      }
      seen = { size, mtimeMs };
      return { names, problem: null };
    },
  };
}
