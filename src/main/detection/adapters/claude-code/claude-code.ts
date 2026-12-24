/**
 * main/detection/adapters/claude-code: the Claude Code adapter (Story 2.4).
 * It reads the transcripts under Claude Code's projects folder
 * (`~/.claude/projects`, injected as `root`) and translates their records
 * into shared events (./translate). With `statusRoot`, it also reads the
 * status files of the running processes (`~/.claude/sessions`), which say
 * when a session waits for the user and when its process is gone.
 *
 * The status files (./status-files) are read before the transcripts are
 * first replayed, then STATUS_FILE_POLL_MS after each read. ./status-merge
 * puts the two together: every output of either passes through it. While
 * the folder or a running process's file cannot be read, the health is
 * `degraded` (`missing` still wins) and what they would say is guessed, as
 * it is without `statusRoot`.
 *
 * Following the transcripts (replay at start, reading changes, watching,
 * health, the folder going away and coming back) is the shared JSON Lines
 * adapter's (../jsonl/log-adapter; Story 2.6). What is Claude Code's own
 * is here:
 *
 * - which files are transcripts and which session each belongs to, and
 *   which paths the watcher follows (./paths);
 * - the initial scan: every session's transcript, then every subagent's
 *   (replayed after the sessions, so a subagent's session has been read);
 * - the translation of a record, and the display name sent again after a
 *   read of a session's own transcript (./translate);
 * - a subagent's records count only once its session's own transcript has
 *   been read; until then they are skipped (../jsonl/subagents).
 *
 * Read-only: it opens only the transcripts ./paths names and the status
 * files ./status-files names, to read. The log gets codes and counts only, never a path or a record's content.
 */
import { STATUS_FILE_POLL_MS } from '../../../../shared/constants';
import {
  type AdapterOutput,
  makeSessionKey,
} from '../../../../shared/detection-events';
import {
  type AdapterHealth,
  SOURCE_CAPABILITIES,
  type SourceCapability,
} from '../../../../shared/sources';
import { errorCode } from '../../../log/run-log';
import type { AdapterContext, DetectionAdapter } from '../../adapter';
import { createJsonlLogAdapter } from '../jsonl/log-adapter';
import type { TranscriptFs } from '../jsonl/read';
import type { ListFolder, ScanGroup } from '../jsonl/source';
import { createAdapterLog } from '../jsonl/source-calls';
import {
  createSubagentGate,
  scanProjects,
  transcriptsIn,
} from '../jsonl/subagents';
import type { WatchTranscripts } from '../jsonl/watcher';
import {
  isSessionFolder,
  isSessionTranscript,
  isSubagentTranscript,
  shouldWatch,
  subagentsFolder,
  transcriptAt,
  WATCH_DEPTH,
} from './paths';
import {
  createStatusFileReader,
  type StatusFs,
  type StatusRead,
} from './status-files';
import { createStatusMerge } from './status-merge';
import {
  currentNameEvent,
  NEW_TRANSCRIPT,
  type Transcript,
  type TranscriptState,
  translateRecord,
} from './translate';

const SOURCE = 'claude-code';

/** What can be read of a session whose status file is. */
const WITH_STATUS_FILE: SourceCapability = Object.freeze({
  ...SOURCE_CAPABILITIES[SOURCE],
  approval: 'exact',
  question: 'exact',
});

export interface ClaudeCodeAdapterOptions {
  /** Claude Code's projects folder: `~/.claude/projects`. */
  readonly root: string;
  /** The file system, read-only (default node:fs). */
  readonly fs?: TranscriptFs;
  /** Starts the watcher (default chokidar). */
  readonly watch?: WatchTranscripts;
  /**
   * Claude Code's sessions folder, `~/.claude/sessions`. Without it, only
   * the transcripts are read.
   */
  readonly statusRoot?: string;
  /** The file system the status files are read with (default node:fs). */
  readonly statusFs?: StatusFs;
  /** Whether process `pid` is there (default: asks the system). */
  readonly isAlive?: (pid: number) => boolean;
}

/** What transcript `file` under `root` is; null when it is none. */
function locate(root: string, file: string): Transcript | null {
  const where = transcriptAt(root, file);
  if (where === null) {
    return null;
  }
  const sessionKey = makeSessionKey(SOURCE, where.sessionId);
  return sessionKey === null ? null : { kind: where.kind, sessionKey };
}

/**
 * Every transcript under the projects folder `root`: sessions' first, then
 * subagents'.
 */
function scan(root: string, list: ListFolder): readonly ScanGroup[] {
  return scanProjects(root, list, (project, open) => {
    const entries = open(project.fullPath);
    return {
      sessions: transcriptsIn(entries, isSessionTranscript),
      subagents: entries.folders
        .filter(({ name }) => isSessionFolder(name))
        .flatMap(({ fullPath }) =>
          transcriptsIn(open(subagentsFolder(fullPath)), isSubagentTranscript),
        ),
    };
  });
}

/** The transcripts' half. */
function createTranscriptAdapter({
  root,
  fs,
  watch,
}: ClaudeCodeAdapterOptions): DetectionAdapter {
  return createJsonlLogAdapter<Transcript, TranscriptState>({
    source: SOURCE,
    logPrefix: SOURCE,
    root,
    rootName: 'projects folder',
    fs,
    watch,
    watchDepth: WATCH_DEPTH,
    locate,
    follow: shouldWatch,
    scan,
    initialState: NEW_TRANSCRIPT,
    translate: translateRecord,
    nameEvent: currentNameEvent,
    gate: createSubagentGate(
      ({ kind, sessionKey }) => (kind === 'subagent' ? sessionKey : null),
      ({ kind, sessionKey }, { started }) =>
        kind === 'main' && started ? sessionKey : null,
    ),
  });
}

/** What a read found, for the log: a line is written when it changes. */
function summaryOf(
  { available, unreadablePids }: StatusRead,
  lacksStatus: boolean,
): string {
  if (!available) {
    return 'the status files cannot be read; approvals and questions are guessed';
  }
  if (unreadablePids.length === 0) {
    return lacksStatus
      ? 'a session at work has no status in its status file; it is guessed at'
      : 'reading the status files';
  }
  return `${unreadablePids.length} status files cannot be read; those sessions are guessed at`;
}

export function createClaudeCodeAdapter(
  options: ClaudeCodeAdapterOptions,
): DetectionAdapter {
  const transcripts = createTranscriptAdapter(options);
  const { statusRoot, statusFs, isAlive } = options;
  if (statusRoot === undefined) {
    return transcripts;
  }
  const log = createAdapterLog(SOURCE);
  const files = createStatusFileReader({
    root: statusRoot,
    fs: statusFs,
    isAlive,
  });
  let context: AdapterContext | undefined;
  const merge = createStatusMerge(() => context?.wallNow() ?? 0);
  let timer: { readonly handle: unknown } | undefined;
  /** The transcripts' health; undefined until it is first told. */
  let transcriptHealth: AdapterHealth | undefined;
  /** Every running process's status file is read and says its status. */
  let statusOk = false;
  /** The health main/detection last heard. */
  let reported: AdapterHealth | undefined;
  /** What the log last said about the status files. */
  let summary: string | undefined;

  function health(): AdapterHealth | undefined {
    return transcriptHealth === 'ok' && !statusOk
      ? 'degraded'
      : transcriptHealth;
  }

  /** Hands `outputs` and any health change to main/detection. */
  function deliver(outputs: readonly AdapterOutput[]): void {
    const now = health();
    const healthChanged = now !== reported;
    reported = now;
    context?.emit(outputs, healthChanged ? now : undefined);
  }

  /** Reads the status files; what to send for them. */
  function readStatus(): AdapterOutput[] {
    const read = files.read();
    const outputs = merge.fromStatusFiles(read);
    const lacksStatus = merge.lacksStatus();
    statusOk =
      read.available && read.unreadablePids.length === 0 && !lacksStatus;
    const said = summaryOf(read, lacksStatus);
    if (said !== summary) {
      summary = said;
      log(said, statusOk ? 'info' : 'warn');
    }
    return outputs;
  }

  /** One read while running, and what changed with it. */
  function poll(): void {
    const outputs = readStatus();
    // Also with nothing to send: a session may have become exact, or
    // guessed at.
    const exactness = merge.takeExactnessChanged();
    if (outputs.length > 0 || exactness || health() !== reported) {
      deliver(outputs);
    }
  }

  /** Runs `read`; a failure is logged, and the next read is as usual. */
  function guarded(read: () => void): void {
    try {
      read();
    } catch (error) {
      log(`a status file read failed (${errorCode(error)})`, 'error');
    }
  }

  function schedule(): void {
    timer = {
      handle: context?.setTimer(() => {
        timer = undefined;
        guarded(poll);
        if (context !== undefined) {
          schedule();
        }
      }, STATUS_FILE_POLL_MS),
    };
  }

  return {
    source: SOURCE,

    start(given) {
      context = given;
      // First, so a replayed session is known to be live or not. Nothing to
      // send yet: no transcript has been read.
      guarded(readStatus);
      schedule();
      transcripts.start({
        ...given,
        emit(outputs, changed) {
          transcriptHealth = changed ?? transcriptHealth;
          const passed = merge.fromTranscripts(outputs);
          if (passed.length > 0 || health() !== reported) {
            deliver(passed);
          }
        },
      });
    },

    capabilityOf: (sessionKey) =>
      merge.isExact(sessionKey) ? WITH_STATUS_FILE : null,

    stop() {
      if (timer !== undefined) {
        context?.clearTimer(timer.handle);
        timer = undefined;
      }
      context = undefined;
      transcripts.stop();
    },
  };
}
