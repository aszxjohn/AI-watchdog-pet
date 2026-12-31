/**
 * main/detection/adapters/codex/paths: which files under Codex CLI's
 * sessions folder (`~/.codex/sessions`, the root) are rollouts (Story 2.5).
 * Only this one kind is ever opened:
 *
 * - `<root>/YYYY/MM/DD/rollout-*.jsonl`: the rollout of one thread, in the
 *   folder of the day it started (a resumed thread is appended to its old
 *   rollout, whatever day that is in).
 *
 * `YYYY`, `MM` and `DD` are folders named by four, two and two digits. The
 * path says nothing more: whose rollout it is (a session's own, a
 * subagent's, or a thread Codex CLI opened for itself) is in its first
 * line, so every rollout is the same kind here.
 *
 * Everything else under the root is never followed or opened: a compressed
 * rollout (`rollout-*.jsonl.zst`), a rollout at any other depth, a folder
 * not named as above and all it holds.
 */
import path from 'node:path';
import type { ListFolder, ScanGroup } from '../jsonl/source';
import {
  partsBelow,
  shouldFollow,
  type WatchedKind,
  type WatchedStats,
} from '../jsonl/watcher';

const JSONL = '.jsonl';

const ROLLOUT_PREFIX = 'rollout-';

/** A year folder's name: four digits. */
const YEAR = /^\d{4}$/;

/** A month folder's or a day folder's name: two digits. */
const MONTH_OR_DAY = /^\d{2}$/;

/**
 * How many folders below the root the watcher looks: down to the files in
 * `YYYY/MM/DD/`.
 */
export const WATCH_DEPTH = 3;

/**
 * What a rollout is, as far as its path tells: nothing but that it is one.
 * The session it speaks for is read from its first line.
 */
export interface RolloutFile {
  readonly kind: 'rollout';
}

/** The one answer for every rollout. */
const ROLLOUT: RolloutFile = Object.freeze({ kind: 'rollout' });

/**
 * Whether `name`, in a day folder, is a rollout: `rollout-`, at least one
 * more character, then `.jsonl`. A compressed one (`.jsonl.zst`) is not.
 */
export function isRollout(name: string): boolean {
  return (
    name.startsWith(ROLLOUT_PREFIX) &&
    name.endsWith(JSONL) &&
    name.length > ROLLOUT_PREFIX.length + JSONL.length
  );
}

/**
 * What the path with `parts` below the root is to the watcher: a rollout
 * (the fourth part, in a year, a month and a day folder); one of those
 * folders (a year, a month in a year, a day in a month); or neither.
 */
function watchedKind(parts: readonly string[]): WatchedKind {
  const [year = '', month = '', day = '', name = ''] = parts;
  if (!YEAR.test(year)) {
    return null;
  }
  if (parts.length === 1) {
    return 'folder';
  }
  if (!MONTH_OR_DAY.test(month)) {
    return null;
  }
  if (parts.length === 2) {
    return 'folder';
  }
  if (!MONTH_OR_DAY.test(day)) {
    return null;
  }
  if (parts.length === 3) {
    return 'folder';
  }
  return parts.length === 4 && isRollout(name) ? 'transcript' : null;
}

/** What rollout `file` is; null when it is none (see the module comment). */
export function rolloutAt(root: string, file: string): RolloutFile | null {
  const parts = partsBelow(root, file);
  return parts !== null && watchedKind(parts) === 'transcript' ? ROLLOUT : null;
}

/**
 * Whether the watcher should follow `entry`: the root, the year, month and
 * day folders, and rollouts modified recently (`recent(mtimeMs)`; see
 * shouldFollow, which also takes the BigInt modification time chokidar
 * gives on Windows).
 */
export function shouldWatch(
  root: string,
  entry: string,
  stats: WatchedStats | undefined,
  recent: (mtimeMs: number) => boolean,
): boolean {
  return shouldFollow(root, entry, stats, recent, watchedKind);
}

/** The folders in `dir` whose name matches `pattern`, as paths. */
function foldersIn(list: ListFolder, dir: string, pattern: RegExp): string[] {
  return list(dir)
    .filter((entry) => entry.isDirectory() && pattern.test(entry.name))
    .map((entry) => path.join(dir, entry.name));
}

/**
 * Every rollout under `root`, for the initial scan: the rollouts in each
 * day folder, in one group (a path does not tell a session's rollout from a
 * subagent's, so none can be replayed before the others).
 */
export function scanRollouts(
  root: string,
  list: ListFolder,
): readonly ScanGroup[] {
  const days = foldersIn(list, root, YEAR)
    .flatMap((year) => foldersIn(list, year, MONTH_OR_DAY))
    .flatMap((month) => foldersIn(list, month, MONTH_OR_DAY));
  const files = days.flatMap((day) =>
    list(day)
      .filter((entry) => entry.isFile() && isRollout(entry.name))
      .map((entry) => path.join(day, entry.name)),
  );
  return [{ label: 'rollouts', files }];
}
