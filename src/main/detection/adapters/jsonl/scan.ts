/**
 * main/detection/adapters/jsonl/scan: the transcripts under the records
 * folder, as the source's scan lists them, with their stats. Nothing is
 * opened.
 */
import {
  listFolder,
  statsOf,
  type TranscriptFs,
  type TranscriptStats,
} from './read';
import type { JsonlLogAdapterOptions, ScanGroup } from './source';
import type { CallSource } from './source-calls';

/** A transcript found; null stats when they cannot be read. */
export interface Found {
  readonly file: string;
  readonly stats: TranscriptStats | null;
}

/** A ScanGroup's transcripts, with their stats. */
export interface FoundGroup {
  readonly label: string;
  readonly found: readonly Found[];
}

/** Every transcript the source's `scan` finds under `root`. Never throws. */
export function scanTranscripts(
  scan: JsonlLogAdapterOptions<object, unknown>['scan'],
  root: string,
  fs: TranscriptFs,
  callSource: CallSource,
): readonly FoundGroup[] {
  const groups = callSource<readonly ScanGroup[]>(
    'scan',
    () => scan(root, (dir) => listFolder(fs, dir)),
    [],
    'replaying nothing',
  );
  return groups.map(({ label, files }) => ({
    label,
    found: files.map((file) => ({ file, stats: statsOf(fs, file) })),
  }));
}

/**
 * Those of `found` modified recently (`recent(mtimeMs)`): oldest first, then
 * by path, so they are always read in the same order.
 */
export function recentOf(
  found: readonly Found[],
  recent: (mtimeMs: number) => boolean,
): string[] {
  return found
    .flatMap(({ file, stats }) =>
      stats !== null && recent(stats.mtimeMs)
        ? [{ file, mtimeMs: stats.mtimeMs }]
        : [],
    )
    .sort((a, b) => a.mtimeMs - b.mtimeMs || (a.file < b.file ? -1 : 1))
    .map(({ file }) => file);
}
