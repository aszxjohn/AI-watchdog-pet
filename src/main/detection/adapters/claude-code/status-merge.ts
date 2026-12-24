/**
 * main/detection/adapters/claude-code/status-merge: puts what the
 * transcripts say together with what the status files say (Story 2.4,
 * AD-21), so each session speaks with one voice. Pure but for the wall
 * clock it is given: no file, timer or log.
 *
 * A session is live while a process has it in its status file. While the
 * status files can be read:
 *
 * - `waiting` opens one request, `via: 'registry'`, with the id
 *   STATUS_REQUEST_ID (the file does not say which tool call it is for).
 *   It is a question when one of the session's open tool calls is a
 *   question tool, an approval when only others are open. With none open,
 *   it is a question when the file waits for WAITING_FOR_INPUT. Once a
 *   question tool's record comes later, an approval is replaced by a
 *   question at once. Any other change of its kind waits for the next read
 *   of the status files: a tool call's end is written before the status it
 *   changes is read. It is resolved when the status is no longer `waiting`. A turn end in the
 *   transcript dated after the wait began closes it too, and that same wait
 *   does not open it again.
 * - A session that was live and is not any more (its process ended, or has
 *   another session since `/clear`) gets `session.end`. After that, only a
 *   `turn.start` or `tool.start` dated later brings it back, or any record
 *   once it is live again: Claude Code may still write a title on its way
 *   out.
 * - A replayed session that is not live ended before the stage started. It
 *   is held back the same way, from when the stage started; one replayed
 *   `session.end` is sent for it, which shows nothing but tells main/pool
 *   that it is known, so what the user set for it is kept.
 * - A live session is exact (isExact): nothing about it is guessed. One with
 *   no status is, too, until it runs a tool: a status is expected by then,
 *   so it is guessed at (lacksStatus). When it becomes exact, whatever was
 *   guessed about its open tool calls is resolved.
 *
 * A process whose file cannot be read keeps its session, which is guessed
 * at meanwhile. When it is not known which session it has, no replayed
 * session is held back. While the folder cannot be read, the transcripts
 * speak alone, no session ends and no other one is held back.
 *
 * Nothing is sent for a session whose transcript has not been read (AD-21).
 */
import {
  type AdapterOutput,
  type DetectionEvent,
  makeSessionKey,
  type SessionKey,
} from '../../../../shared/detection-events';
import { SOURCE_CAPABILITIES } from '../../../../shared/sources';
import type { StatusFile, StatusRead } from './status-files';

const SOURCE = 'claude-code';

/** The id of the one request a status file can raise. */
export const STATUS_REQUEST_ID = 'status-file';

/**
 * `waitingFor` while Claude asks the user something (seen with
 * AskUserQuestion in Claude Code 2.1.355). What it says for an approval has
 * not been seen, so this counts only when no tool call is known.
 */
export const WAITING_FOR_INPUT = 'input needed';

const { questionTools } = SOURCE_CAPABILITIES[SOURCE];

type RequestKind = 'approval' | 'question';

interface Session {
  /** An event of its transcript was passed on, and it has not ended since. */
  shown: boolean;
  /** Held back: only what is dated after this brings it back. */
  heldSince: number | null;
  /** A status file had it. */
  wasLive: boolean;
  /** The names of its open tool calls, by id. */
  readonly tools: Map<string, string>;
  /** It ran a tool, not replayed, since a process has it. */
  ranTool: boolean;
  /** The date of its last turn end. */
  lastTurnEndTs: number;
  /** The request its status file raised, while open. */
  request: RequestKind | null;
  /** The wait a turn end closed; undefined when none did. */
  closedWait: number | null | undefined;
}

export interface StatusMerge {
  /** What to send for `outputs`, which the transcripts gave. */
  fromTranscripts(outputs: readonly AdapterOutput[]): AdapterOutput[];
  /** What to send for a read of the status files. */
  fromStatusFiles(read: StatusRead): AdapterOutput[];
  /** Whether the session's approvals and questions are read, not guessed. */
  isExact(sessionKey: SessionKey): boolean;
  /** At the last read, a session that ran a tool had no status. */
  lacksStatus(): boolean;
  /** Whether isExact answers differently for a session since last asked. */
  takeExactnessChanged(): boolean;
}

/** Of two files that have the same session, the one that speaks for it. */
function speaker(a: StatusFile | undefined, b: StatusFile): StatusFile {
  if (a === undefined) {
    return b;
  }
  if ((a.status === 'waiting') !== (b.status === 'waiting')) {
    return a.status === 'waiting' ? a : b;
  }
  return (b.since ?? 0) > (a.since ?? 0) ? b : a;
}

export function createStatusMerge(wallNow: () => number): StatusMerge {
  const sessions = new Map<SessionKey, Session>();
  let available = false;
  /** What the status files say, by session. */
  let live = new Map<SessionKey, StatusFile>();
  /** The sessions of the processes whose file cannot be read. */
  let unreadable = new Set<SessionKey>();
  /** Some unreadable file's session is not known. */
  let unknownLive = false;
  /** The session each process had when its file was last readable. */
  let sessionOf = new Map<number, SessionKey>();
  let exactnessChanged = false;
  let statusLacking = false;
  /** When the status files were first read: when the stage started. */
  let startedAt: number | null = null;

  function sessionAt(key: SessionKey): Session {
    let session = sessions.get(key);
    if (session === undefined) {
      session = {
        shown: false,
        heldSince: null,
        wasLive: false,
        tools: new Map(),
        ranTool: false,
        lastTurnEndTs: -1,
        request: null,
        closedWait: undefined,
      };
      sessions.set(key, session);
    }
    return session;
  }

  function isExact(key: SessionKey): boolean {
    const status = live.get(key);
    return (
      status !== undefined &&
      (status.status !== null || sessions.get(key)?.ranTool !== true)
    );
  }

  function isLive(key: SessionKey): boolean {
    return live.has(key) || unreadable.has(key);
  }

  function common(sessionKey: SessionKey, ts: number) {
    return {
      source: SOURCE,
      sessionKey,
      ts,
      via: 'registry',
      confidence: 'exact',
    } as const;
  }

  function resolved(
    key: SessionKey,
    kind: RequestKind,
    requestId: string,
  ): DetectionEvent {
    return {
      type: kind === 'approval' ? 'approval.resolved' : 'question.resolved',
      ...common(key, wallNow()),
      requestId,
    };
  }

  /** Whether one of the session's open tool calls asks a question. */
  function asksWithTool(session: Session): boolean {
    return [...session.tools.values()].some((name) =>
      questionTools.includes(name),
    );
  }

  /** What the session waits for the user for; null when it does not. */
  function waitKind(
    session: Session,
    status: StatusFile | undefined,
  ): RequestKind | null {
    if (status?.status !== 'waiting' || session.closedWait === status.since) {
      return null;
    }
    if (session.tools.size === 0) {
      return status.waitingFor === WAITING_FOR_INPUT ? 'question' : 'approval';
    }
    return asksWithTool(session) ? 'question' : 'approval';
  }

  /**
   * Brings the session's request in line with its status file, which was
   * read just now (`fresh`) or up to STATUS_FILE_POLL_MS ago.
   */
  function settle(
    key: SessionKey,
    session: Session,
    fresh: boolean,
  ): DetectionEvent[] {
    const status = live.get(key);
    if (status?.status !== 'waiting') {
      session.closedWait = undefined;
    }
    const kind = session.shown ? waitKind(session, status) : null;
    if (
      kind === session.request ||
      // An open request changes its kind between reads only for a question
      // tool's late record.
      (!fresh &&
        session.request !== null &&
        kind !== null &&
        !asksWithTool(session))
    ) {
      return [];
    }
    const events: DetectionEvent[] = [];
    if (session.request !== null) {
      events.push(resolved(key, session.request, STATUS_REQUEST_ID));
    }
    if (kind !== null) {
      events.push({
        type: kind === 'approval' ? 'approval.request' : 'question.request',
        ...common(key, status?.since ?? wallNow()),
        requestId: STATUS_REQUEST_ID,
      });
    }
    session.request = kind;
    return events;
  }

  /**
   * Whether `event` is passed on (see the module comment). Holds its session
   * back first when it is the first replayed event of one that is not live.
   */
  function passes(event: DetectionEvent, session: Session): boolean {
    if (isLive(event.sessionKey)) {
      session.heldSince = null;
      return true;
    }
    if (
      session.heldSince === null &&
      !session.shown &&
      event.replay === true &&
      available &&
      !unknownLive
    ) {
      session.heldSince = startedAt;
    }
    if (session.heldSince === null) {
      return true;
    }
    if (
      event.replay !== true &&
      (event.type === 'turn.start' || event.type === 'tool.start') &&
      event.ts > session.heldSince
    ) {
      session.heldSince = null;
      session.wasLive = false;
      return true;
    }
    return false;
  }

  /** Remembers what `event`, passed on, opens and closes. */
  function note(event: DetectionEvent, session: Session): void {
    session.shown = true;
    if (event.type === 'tool.start') {
      // One dated before the last turn end opens nothing (the reducer's
      // rule).
      if (event.ts >= session.lastTurnEndTs) {
        session.tools.set(event.toolCallId, event.toolName);
        session.ranTool ||= event.replay !== true;
      }
    } else if (event.type === 'tool.end') {
      session.tools.delete(event.toolCallId);
    } else if (event.type === 'turn.end') {
      session.tools.clear();
      session.lastTurnEndTs = Math.max(session.lastTurnEndTs, event.ts);
      if (session.request !== null) {
        // The reducer closes it. One that began after this turn end (its
        // record came late) opens again.
        session.request = null;
        const since = live.get(event.sessionKey)?.since;
        if (typeof since !== 'number' || event.ts >= since) {
          session.closedWait = since;
        }
      }
    }
  }

  return {
    fromTranscripts(outputs) {
      const passed: AdapterOutput[] = [];
      const touched = new Set<SessionKey>();
      let synced: AdapterOutput | undefined;
      for (const output of outputs) {
        if (output.type === 'sync.ready') {
          synced = output;
          continue;
        }
        const session = sessionAt(output.sessionKey);
        const wasHeld = session.heldSince !== null;
        if (passes(output, session)) {
          note(output, session);
          passed.push(output);
          touched.add(output.sessionKey);
        } else if (!wasHeld) {
          passed.push({
            type: 'session.end',
            ...common(output.sessionKey, output.ts),
            replay: true,
          });
        }
      }
      for (const key of touched) {
        passed.push(...settle(key, sessionAt(key), false));
      }
      return synced === undefined ? passed : [...passed, synced];
    },

    fromStatusFiles(read) {
      startedAt ??= wallNow();
      const before = new Set([...live.keys()].filter(isExact));
      ({ available } = read);
      live = new Map();
      unreadable = new Set();
      unknownLive = false;
      const pids = new Map<number, SessionKey>();
      for (const file of read.live) {
        const key = makeSessionKey(SOURCE, file.sessionId);
        if (key !== null) {
          live.set(key, speaker(live.get(key), file));
          pids.set(file.pid, key);
          if (sessionOf.get(file.pid) !== key) {
            // Another process has it now: no status is expected of it yet.
            sessionAt(key).ranTool = false;
          }
        }
      }
      for (const pid of read.unreadablePids) {
        const key = sessionOf.get(pid);
        if (key === undefined) {
          unknownLive = true;
        } else {
          pids.set(pid, key);
          if (!live.has(key)) {
            unreadable.add(key);
          }
        }
      }
      if (available) {
        sessionOf = pids;
      }

      const exact = [...live.keys()].filter(isExact);
      if (
        exact.length !== before.size ||
        exact.some((key) => !before.has(key))
      ) {
        exactnessChanged = true;
      }
      statusLacking = exact.length !== live.size;

      const events: DetectionEvent[] = [];
      for (const key of live.keys()) {
        const session = sessionAt(key);
        session.wasLive = true;
        if (session.shown && isExact(key) && !before.has(key)) {
          for (const id of session.tools.keys()) {
            events.push(
              resolved(key, 'approval', id),
              resolved(key, 'question', id),
            );
          }
        }
      }
      for (const [key, session] of sessions) {
        if (available && session.wasLive && !isLive(key)) {
          if (session.shown) {
            events.push({ type: 'session.end', ...common(key, wallNow()) });
          }
          session.shown = false;
          session.wasLive = false;
          session.heldSince = wallNow();
          session.tools.clear();
          session.ranTool = false;
          session.request = null;
          session.closedWait = undefined;
          continue;
        }
        events.push(...settle(key, session, true));
      }
      return events;
    },

    isExact,

    lacksStatus: () => statusLacking,

    takeExactnessChanged() {
      const changed = exactnessChanged;
      exactnessChanged = false;
      return changed;
    },
  };
}
