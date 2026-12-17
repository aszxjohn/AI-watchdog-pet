/**
 * main/detection/adapters/jsonl/source: what a source hands the shared JSON
 * Lines adapter (./log-adapter) as its own (Story 2.4; shared since Story
 * 2.6): which files are transcripts and what each one is, which paths the
 * watcher follows and how deep, the initial scan, the translation of a
 * record into shared events (one translation state per transcript), the
 * display name event, a gate before a transcript is read, and optionally
 * a transcript's starting state from its first line. Types only.
 *
 * The source's callbacks may throw; none of it reaches the watcher or
 * stops a replay (Story 2.6). A `follow` that throws does not follow that
 * path; a `scan` that throws finds no transcripts (`sync.ready` is still
 * sent); a `locate`, `gate.allows` or `startState` that throws skips that
 * transcript; a `translate` that throws counts that line as unreadable and
 * reading goes on with the next; a `nameEvent`, `gate.read` or `gate.reset`
 * that throws loses nothing else: the events read are still sent. Each is
 * logged by callback and error code, once per pair.
 */
import type { DetectionEvent } from '../../../../shared/detection-events';
import type { SourceCode } from '../../../../shared/sources';
import type { TranscriptDirent, TranscriptFs } from './read';
import type { Fields } from './records';
import type { WatchedStats, WatchTranscripts } from './watcher';

/** What every record of one read shares, besides which transcript it is. */
export interface ReadFacts {
  /** The records are replayed: their events carry `replay: true`. */
  readonly replay: boolean;
  /**
   * The `ts` of a record when neither it nor any earlier record of the
   * transcript has a timestamp: the file's modification time, epoch ms.
   */
  readonly fallbackTs: number;
}

/** Where the records of one read come from: `locate`'s answer and ReadFacts. */
export type ReadContext<Where> = Where & ReadFacts;

/** One record translated, and the transcript's state after it. */
export interface RecordTranslation<State> {
  readonly state: State;
  readonly events: readonly DetectionEvent[];
}

/** The entries of folder `dir`; none when it cannot be listed. */
export type ListFolder = (dir: string) => readonly TranscriptDirent[];

/** Transcripts the initial scan found, replayed together. */
export interface ScanGroup {
  /** What they are, for the log (`sessions`). */
  readonly label: string;
  readonly files: readonly string[];
}

/**
 * Decides, before a transcript is opened, whether it is read now (a source
 * may hold some back until others were read). The adapter tells it what
 * it read and when it forgot everything.
 */
export interface ReadGate<Where, State> {
  /**
   * Whether transcript `where` is read now; `tracked` when it is followed
   * already (read before).
   */
  allows(where: Where, tracked: boolean): boolean;
  /** Transcript `where` was read; its translation state is now `state`. */
  read(where: Where, state: State): void;
  /**
   * Every transcript was forgotten (the folder went away or is another one,
   * or a stop).
   */
  reset(): void;
}

export interface JsonlLogAdapterOptions<Where extends object, State> {
  /** The source whose transcripts these are; its events and health. */
  readonly source: SourceCode;
  /** Every run log line starts with `<logPrefix>: `. */
  readonly logPrefix: string;
  /** The records folder the transcripts are under. */
  readonly root: string;
  /** What the run log calls the records folder (`projects folder`). */
  readonly rootName: string;
  /** The file system, read-only (default node:fs). */
  readonly fs?: TranscriptFs | undefined;
  /** Starts the watcher (default chokidar). */
  readonly watch?: WatchTranscripts | undefined;
  /** How many folders below the root the watcher looks. */
  readonly watchDepth: number;
  /**
   * What transcript `file` (below `root`, symbolic links resolved) is: the
   * source's own facts about it, handed to the gate and the translation;
   * null when it is none (it is never opened).
   */
  readonly locate: (root: string, file: string) => Where | null;
  /**
   * Whether the watcher follows `entry` (stats as the watcher has them;
   * `recent(mtimeMs)` is the discovery window).
   */
  readonly follow: (
    root: string,
    entry: string,
    stats: WatchedStats | undefined,
    recent: (mtimeMs: number) => boolean,
  ) => boolean;
  /**
   * Every transcript under `root` (listed with `list`, which never
   * throws), in groups replayed one after the other.
   */
  readonly scan: (root: string, list: ListFolder) => readonly ScanGroup[];
  /**
   * The translation state of a transcript nothing has been read from, when
   * there is no `startState`.
   */
  readonly initialState: State;
  /**
   * The starting state of a transcript not followed yet, from its first
   * line: `first` is that line's record, null when the line is not a
   * record or not complete within FIRST_LINE_MAX_BYTES. Null when the
   * transcript is not to be followed yet: nothing is sent, and it is tried
   * again at its next change. Without it, every transcript starts at
   * `initialState`.
   */
  readonly startState?:
    | ((first: Fields | null, context: ReadContext<Where>) => State | null)
    | undefined;
  /** The events `record` stands for, and the transcript's state after it. */
  readonly translate: (
    record: Fields,
    state: State,
    context: ReadContext<Where>,
  ) => RecordTranslation<State>;
  /**
   * Sent at the end of a read that produced events: the session's current
   * display name; null when there is none to send.
   */
  readonly nameEvent: (
    state: State,
    context: ReadContext<Where>,
  ) => DetectionEvent | null;
  /** Before a transcript is opened (default: every one is read). */
  readonly gate?: ReadGate<Where, State> | undefined;
  /**
   * A transcript that got smaller is read again from its start, skipping
   * the lines read before (Story 2.7; see ./line-hashes), instead of
   * replayed from its tail. Without it, it is replayed from its tail.
   */
  readonly rereadShrunk?: true | undefined;
}
