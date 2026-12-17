/**
 * main/detection/adapters/jsonl/reader: the transcripts an adapter follows
 * and reading them (Story 2.4; shared since Story 2.6). Read-only: it lists
 * folders, takes stats, and opens only the transcripts the source's
 * `locate` names, to read. When to read is ./log-adapter's.
 *
 * - Which parts of a transcript are read, and whether they are replayed, is
 *   ./read-plan's, from its size at the initial scan. One that got smaller
 *   is logged (with counts when it is read again from its start). A
 *   transcript the gate holds back is skipped, and not followed, until the
 *   gate lets it through.
 * - With `startState` (Story 2.6), a transcript not followed yet is first
 *   read for its first line (at most FIRST_LINE_MAX_BYTES of its start,
 *   whatever part of it is read next), and the state it gives is the
 *   transcript's starting state; with none, the transcript is not
 *   followed and nothing is sent, and it is tried again at its next
 *   change (a first line that is a complete record but no start is logged,
 *   once per transcript). Without `startState`, every transcript starts at
 *   `initialState`.
 * - Everything one read produced is delivered at once, so the panel is
 *   updated once per read. A read that produced events ends with the
 *   source's name event, so a session that comes back after expiring keeps
 *   its name.
 */
import {
  FIRST_LINE_MAX_BYTES,
  REPLAY_TAIL_BYTES,
} from '../../../../shared/constants';
import type { DetectionEvent } from '../../../../shared/detection-events';
import { errorCode } from '../../../log/run-log';
import type { HealthTracker } from './health';
import { firstLine, type TranscriptFs } from './read';
import { planRead, type ReadPosition } from './read-plan';
import { createSegmentReader } from './read-segments';
import { type Fields, parseRecordLine } from './records';
import { recentOf, scanTranscripts } from './scan';
import type { JsonlLogAdapterOptions, ReadContext, ScanGroup } from './source';
import type { AdapterLog, CallSource } from './source-calls';

/** REPLAY_TAIL_BYTES for the log. */
const TAIL_SIZE =
  REPLAY_TAIL_BYTES % (1024 * 1024) === 0
    ? `${REPLAY_TAIL_BYTES / (1024 * 1024)} MiB`
    : `${REPLAY_TAIL_BYTES} bytes`;

/** Why a transcript is read. */
export type ReadReason = 'initial-replay' | 'change';

/** What the reader needs of the adapter it reads for. */
export interface ReaderHost {
  readonly fs: TranscriptFs;
  /** The records folder being watched, symbolic links resolved. */
  readonly root: () => string;
  /** Whether a file modified at `mtimeMs` is within the discovery window. */
  readonly recent: (mtimeMs: number) => boolean;
  readonly health: Pick<HealthTracker, 'badLine' | 'goodRecord'>;
  /** Hands what one read produced to main/detection. */
  readonly deliver: (outputs: readonly DetectionEvent[]) => void;
  readonly log: AdapterLog;
  readonly callSource: CallSource;
}

export interface TranscriptReader {
  /**
   * The initial scan: every transcript the source's scan finds under the
   * root, remembered as already there, with its size; per group, those
   * modified within the discovery window, oldest first.
   */
  scanRecent(): readonly ScanGroup[];
  /**
   * A later scan, for what no change was reported of: the transcripts
   * modified within the discovery window whose size is not what it was when
   * last read (at the initial scan, for one not read yet), group by group,
   * oldest first. It leaves what was there at the initial scan as it is.
   */
  scanChanged(): readonly string[];
  /** Reads what is new in transcript `file`, if it is one. Never throws. */
  read(file: string, reason: ReadReason): void;
  /** Whether transcript `file` is followed (it was read). */
  follows(file: string): boolean;
  /** How many transcripts were there at the initial scan. */
  existedCount(): number;
  /** Forgets transcript `file` (it was removed). */
  forget(file: string): void;
  /** Forgets every transcript, and has the gate do so too. */
  forgetAll(): void;
}

/** A transcript being followed. */
interface TrackedFile<State> extends ReadPosition {
  readonly state: State;
}

export function createTranscriptReader<Where extends object, State>(
  {
    locate,
    scan,
    initialState,
    startState,
    translate,
    nameEvent,
    gate,
    rereadShrunk,
  }: JsonlLogAdapterOptions<Where, State>,
  { fs, root, recent, health, deliver, log, callSource }: ReaderHost,
): TranscriptReader {
  /** Every transcript being followed, by path. */
  const files = new Map<string, TrackedFile<State>>();
  /**
   * Transcripts that were there at the initial scan: their size then, which
   * tells what is new in one not read yet. Infinity when that is not known:
   * then all of it is taken as old.
   */
  const existed = new Map<string, number>();
  const readSegments = createSegmentReader<Where, State>(
    { translate },
    { fs, health, callSource },
  );
  /**
   * Transcripts whose first line is a record `startState` did not start
   * from: logged once each.
   */
  const unusableStarts = new Set<string>();

  /**
   * The state that `start`, the source's `startState`, gives transcript
   * `file`, whose first line's record is `first`; null when it is not to be
   * followed yet.
   */
  function startingState(
    start: NonNullable<typeof startState>,
    file: string,
    first: Fields | null,
    context: ReadContext<Where>,
  ): State | null {
    const started = callSource(
      'startState',
      () => start(first, context),
      undefined,
      'skipping that transcript',
    );
    // An incomplete first line is not news; a complete one the source
    // cannot start from (its format changed?) is, once.
    if (started === null && first !== null && !unusableStarts.has(file)) {
      unusableStarts.add(file);
      log(
        "a transcript's first line is not a usable start; not followed",
        'warn',
      );
    }
    return started ?? null;
  }

  /**
   * The size of `file` at the initial scan, if it was there, no longer tells
   * what is new in it: it was removed, or is to be written anew.
   */
  function forgetSize(file: string): void {
    if (existed.has(file)) {
      existed.set(file, Infinity);
    }
  }

  /**
   * Reads transcript `file`, open as `fd`, as ./read-plan says, and
   * delivers what it stands for.
   */
  function readOpen(
    fd: number,
    file: string,
    where: Where,
    reason: ReadReason,
  ): void {
    const stats = fs.fstatSync(fd);
    if (!stats.isFile()) {
      return;
    }
    const tracked = files.get(file);
    const plan = planRead({
      size: stats.size,
      tracked,
      oldBytes:
        reason === 'initial-replay' ? Infinity : (existed.get(file) ?? null),
      rereadShrunk: rereadShrunk === true,
    });
    if (plan === null) {
      return;
    }
    const { segments, shrunk } = plan;
    if (shrunk === 'replayed') {
      log(
        `a transcript got smaller; replaying its last ${TAIL_SIZE} again`,
        'warn',
      );
    }
    const fallbackTs = Math.max(0, Math.floor(stats.mtimeMs));
    const contextOf = (replay: boolean): ReadContext<Where> => ({
      ...where,
      replay,
      fallbackTs,
    });
    let start = tracked === undefined ? initialState : tracked.state;
    if (tracked === undefined && startState !== undefined) {
      const line = firstLine(fs, fd, stats.size, FIRST_LINE_MAX_BYTES);
      const first = line === null ? null : parseRecordLine(line);
      const context = contextOf(segments[0].replay);
      const started = startingState(startState, file, first, context);
      if (started === null) {
        if (line !== null) {
          // Complete, but no start: one that starts later was written anew.
          forgetSize(file);
        }
        return;
      }
      start = started;
    }

    const read = readSegments(fd, plan, start, contextOf);
    const { state, events, offset, carry, hashes, lines, skipped } = read;
    if (events.length > 0) {
      const name = callSource(
        'nameEvent',
        () => nameEvent(state, contextOf(read.replay)),
        null,
        'sending the read without it',
      );
      if (name !== null) {
        events.push(name);
      }
    }
    if (shrunk === 'reread') {
      if (stats.size > 0 && hashes !== null) {
        // Not emptied: a line equal to one read before, appended later, is
        // new.
        hashes.before = null;
      }
      log(
        `a transcript got smaller; read it again from its start (${skipped} lines read before skipped, ${lines - skipped} new)`,
      );
    }
    files.set(file, { offset, carry, state, hashes });
    callSource(
      'gate.read',
      () => gate?.read(where, state),
      undefined,
      'going on',
    );
    deliver(events);
  }

  /** What transcript `file` is, if it is one and is read now, else null. */
  function admitted(file: string): Where | null {
    const where = callSource(
      'locate',
      () => locate(root(), file),
      null,
      'skipping that transcript',
    );
    if (where === null || gate === undefined) {
      return where;
    }
    const allowed = callSource(
      'gate.allows',
      () => gate.allows(where, files.has(file)),
      false,
      'skipping that transcript',
    );
    return allowed ? where : null;
  }

  const scanAll = () => scanTranscripts(scan, root(), fs, callSource);

  return {
    scanRecent: () =>
      scanAll().map(({ label, found }) => {
        for (const { file, stats } of found) {
          existed.set(file, stats?.size ?? Infinity);
        }
        return { label, files: recentOf(found, recent) };
      }),

    scanChanged: () =>
      scanAll().flatMap(({ found }) =>
        recentOf(
          found.filter(
            ({ file, stats }) =>
              stats?.size !== (files.get(file)?.offset ?? existed.get(file)),
          ),
          recent,
        ),
      ),

    read(file, reason) {
      const where = admitted(file);
      if (where === null) {
        return;
      }
      let fd: number;
      try {
        fd = fs.openSync(file, 'r');
      } catch (error) {
        const code = errorCode(error);
        if (code === 'ENOENT') {
          files.delete(file);
          forgetSize(file);
        } else {
          log(`cannot open a transcript (${code})`, 'warn');
        }
        return;
      }
      try {
        readOpen(fd, file, where, reason);
      } catch (error) {
        log(`cannot read a transcript (${errorCode(error)})`, 'warn');
      } finally {
        try {
          fs.closeSync(fd);
        } catch {
          // Closing a file opened to read loses nothing.
        }
      }
    },

    follows: (file) => files.has(file),

    existedCount: () => existed.size,

    forget(file) {
      files.delete(file);
      existed.delete(file);
    },

    forgetAll() {
      files.clear();
      existed.clear();
      unusableStarts.clear();
      callSource('gate.reset', () => gate?.reset(), undefined, 'going on');
    },
  };
}
