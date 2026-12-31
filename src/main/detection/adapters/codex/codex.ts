/**
 * main/detection/adapters/codex: the Codex CLI adapter (Story 2.5). It
 * reads the rollouts under Codex CLI's sessions folder (`~/.codex/sessions`,
 * injected as `root`) and translates their records into shared events
 * (./translate). With `indexFile`, it also reads Codex CLI's name index
 * (`~/.codex/session_index.jsonl`), where the name of a renamed thread is
 * written.
 *
 * Following the rollouts (replay at start, reading changes, watching,
 * health, the folder going away and coming back) is the shared JSON Lines
 * adapter's (../jsonl/log-adapter). What is Codex CLI's own is here:
 *
 * - which files are rollouts, and which paths the watcher follows
 *   (./paths): the year, month and day folders and the rollouts in them;
 * - whose rollout one is, is in its first line: a rollout is followed only
 *   once that line is a `session_meta` with a usable id (`startState`),
 *   whatever part of it is read first. It is then a session's own, a
 *   subagent's, or that of a thread that is not shown, none of whose
 *   records sends anything (./translate);
 * - the initial scan: every rollout in one group, replayed oldest first (a
 *   path does not tell a session's rollout from a subagent's);
 * - the translation of a record, and the display name sent again after a
 *   read of a session's own rollout or of one of its subagents'
 *   (./translate);
 * - a subagent's records count, for its root session, only once that
 *   session has started in a rollout read. Until then they are read, and
 *   nothing is sent for them: the shared gate (../jsonl/subagents) decides
 *   by a file's path, before it is opened, and here only the first line
 *   tells. So at the replay at start, a subagent whose rollout was last
 *   written before its root session's is read first and left out; what it
 *   writes after its root session was read counts (see the known limits);
 * - the name index (./session-index) is read before the rollouts are first
 *   replayed, then CODEX_NAME_INDEX_POLL_MS after each read. ./names puts
 *   the two together: every output of the rollouts passes through it, and
 *   a read of the index sends the names that changed with it. The health
 *   is the rollouts' alone: with no index the sessions are named after
 *   their working folders, with one that cannot be read they keep the
 *   names read before, and the log says so when that changes.
 *
 * Known limits (the rules follow what Codex CLI 0.180.0 writes, as read
 * from its source; SOURCE_CAPABILITIES):
 *
 * - an approval request and a question to the user are never written. A
 *   tool call open for approvalInferMs is guessed to wait for approval
 *   (要你批准), one of `request_user_input` for an answer (要你決定), and
 *   one of `wait_agent` or `sleep` for neither; a command that simply runs
 *   that long is guessed to wait for approval too;
 * - only a name written to the name index shows, which a rename does. A
 *   title Codex CLI gave a thread by itself may be in its database only,
 *   which is not read: the session is then named after its working folder;
 * - a rollout Codex CLI compressed (`rollout-*.jsonl.zst`) or moved to
 *   `archived_sessions` is not read;
 * - a rollout whose first line is longer than FIRST_LINE_MAX_BYTES is never
 *   followed;
 * - a tool call a subagent left open before the stage started does not
 *   show when that subagent's rollout was last written before its root
 *   session's (it is read first, and left out): a subagent that waits for
 *   approval while its root session goes on writing is not guessed to wait
 *   until it writes again;
 * - nothing tells that a session ended: a session ends when it expires.
 *
 * Read-only: it opens only the rollouts ./paths names and the name index,
 * to read. The log gets codes and counts only, never a path, a name or a
 * record's content.
 */
import { CODEX_NAME_INDEX_POLL_MS } from '../../../../shared/constants';
import type { SessionKey } from '../../../../shared/detection-events';
import { errorCode } from '../../../log/run-log';
import type { AdapterContext, DetectionAdapter } from '../../adapter';
import { createJsonlLogAdapter } from '../jsonl/log-adapter';
import type { TranscriptFs } from '../jsonl/read';
import { createAdapterLog } from '../jsonl/source-calls';
import type { WatchTranscripts } from '../jsonl/watcher';
import { createNameMerge } from './names';
import {
  type RolloutFile,
  rolloutAt,
  scanRollouts,
  shouldWatch,
  WATCH_DEPTH,
} from './paths';
import { createSessionIndexReader, INDEX_MISSING } from './session-index';
import {
  currentNameEvent,
  NOT_STARTED,
  type RolloutState,
  rootNameEvent,
  startRollout,
  translateRecord,
} from './translate';

const SOURCE = 'codex';

export interface CodexAdapterOptions {
  /** Codex CLI's sessions folder: `~/.codex/sessions`. */
  readonly root: string;
  /**
   * Codex CLI's name index, `~/.codex/session_index.jsonl`. Without it,
   * only the rollouts are read: every session is named after its working
   * folder.
   */
  readonly indexFile?: string;
  /** The file system, read-only (default node:fs). */
  readonly fs?: TranscriptFs;
  /** Starts the watcher (default chokidar). */
  readonly watch?: WatchTranscripts;
}

/** The rollouts' half. */
function createRolloutAdapter({
  root,
  fs,
  watch,
}: CodexAdapterOptions): DetectionAdapter {
  /**
   * The sessions that have started in a rollout read, each with its working
   * folder's name (null when its rollout names none).
   */
  const started = new Map<SessionKey, string | null>();
  return createJsonlLogAdapter<RolloutFile, RolloutState>({
    source: SOURCE,
    logPrefix: SOURCE,
    root,
    rootName: 'sessions folder',
    fs,
    watch,
    watchDepth: WATCH_DEPTH,
    locate: rolloutAt,
    follow: shouldWatch,
    scan: scanRollouts,
    initialState: NOT_STARTED,
    startState: startRollout,
    translate: (record, state, context) => {
      const translated = translateRecord(record, state, context);
      // A subagent's records are its root session's: nothing is sent for
      // them until that session has started.
      const held =
        state.kind === 'subagent' &&
        (state.sessionKey === null || !started.has(state.sessionKey));
      return held ? { state: translated.state, events: [] } : translated;
    },
    nameEvent: (state, context) => {
      if (state.kind !== 'subagent') {
        return currentNameEvent(state, context);
      }
      // A subagent's records can bring its root session back after it
      // expired: that session's name goes with them, as with its own.
      const folder =
        state.sessionKey === null ? null : started.get(state.sessionKey);
      return folder === null || folder === undefined
        ? null
        : rootNameEvent(state, folder, context);
    },
    gate: {
      allows: () => true,
      read: (_where, state) => {
        if (
          state.kind === 'main' &&
          state.started &&
          state.sessionKey !== null
        ) {
          started.set(state.sessionKey, state.folder);
        }
      },
      reset: () => {
        started.clear();
      },
    },
  });
}

export function createCodexAdapter(
  options: CodexAdapterOptions,
): DetectionAdapter {
  const rollouts = createRolloutAdapter(options);
  const { indexFile, fs } = options;
  if (indexFile === undefined) {
    return rollouts;
  }
  const log = createAdapterLog(SOURCE);
  const index = createSessionIndexReader({ file: indexFile, fs });
  const names = createNameMerge();
  let context: AdapterContext | undefined;
  let timer: { readonly handle: unknown } | undefined;
  /**
   * Why the last read of the name index gave no names of its own (see
   * SessionIndexRead); undefined before the first read.
   */
  let problem: string | null | undefined;

  /** Says what a read of the name index came to, when that changed. */
  function note(found: string | null): void {
    if (found === problem) {
      return;
    }
    problem = found;
    if (found === null) {
      log('reading the name index');
    } else if (found === INDEX_MISSING) {
      log("no name index; names are the working folders'");
    } else {
      log(
        `the name index cannot be read (${found}); keeping the names read before`,
        'warn',
      );
    }
  }

  /** One read of the name index, and the names that changed with it. */
  function poll(): void {
    const current = context;
    if (current === undefined) {
      return;
    }
    const read = index.read();
    note(read.problem);
    const events = names.poll(
      read.names,
      current.wallNow(),
      current.timings().sessionExpireMs,
    );
    // Nothing to send, nothing emitted: an empty emit would only have every
    // session evaluated again.
    if (events.length > 0) {
      current.emit(events);
    }
  }

  /** Runs `read`; a failure is logged, and the next read is as usual. */
  function guarded(read: () => void): void {
    try {
      read();
    } catch (error) {
      log(`a name index read failed (${errorCode(error)})`, 'error');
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
      }, CODEX_NAME_INDEX_POLL_MS),
    };
  }

  return {
    source: SOURCE,

    start(given) {
      context = given;
      // First, so a replayed session is named from the index at once.
      // Nothing to send yet: no rollout has been read.
      guarded(poll);
      schedule();
      rollouts.start({
        ...given,
        emit(outputs, health) {
          // The rollouts' health is the adapter's, and is passed on as it
          // is, also with nothing to send.
          context?.emit(names.fromRollouts(outputs, given.wallNow()), health);
        },
      });
    },

    stop() {
      if (timer !== undefined) {
        context?.clearTimer(timer.handle);
        timer = undefined;
      }
      context = undefined;
      rollouts.stop();
    },
  };
}
