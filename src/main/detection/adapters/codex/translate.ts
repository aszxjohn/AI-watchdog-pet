/**
 * main/detection/adapters/codex/translate: one Codex CLI rollout record in,
 * the shared events it stands for out (Story 2.5). Pure: no file, clock or
 * log; what it remembers between records of one rollout is the RolloutState
 * it is handed and returns.
 *
 * A rollout (`rollout-*.jsonl`) is JSON Lines, every line `{timestamp, type,
 * payload}`. Its first line is `session_meta` (the thread's `id`, its root
 * session's `session_id`, `parent_thread_id`, `cwd`, `source`,
 * `thread_source`). After it come `event_msg` lines (`payload.type` is
 * `task_started`, `task_complete`, `turn_aborted`, `token_count`, ...),
 * `response_item` lines (`payload.type` is `function_call`,
 * `function_call_output`, `message`, `reasoning`, ...) and others
 * (`turn_context`, `compacted`, ...). Codex CLI writes a tool call before it
 * runs it, so while the call waits for the user's approval the rollout has
 * the call and no output for it. An approval request and a question to the
 * user are never written, and neither is a rename: the name of a renamed
 * thread is in Codex CLI's name index (`session_index.jsonl`), not in its
 * rollout. The rules below follow what Codex CLI 0.180.0 writes, as read
 * from its source.
 *
 * Records are read leniently (../jsonl/records reads the lines and the
 * fields every format shares): any JSON object is a record, unknown fields
 * and types are let through, and a field of the wrong type counts as
 * missing (a `payload` that is no object is an empty one). Every event is
 * `via: 'log'`, `confidence: 'exact'`, and `replay: true` when the record
 * is replayed. Its `ts` is the record's `timestamp`; for a record without
 * one, the latest `timestamp` read from the same rollout so far; before
 * any, the context's fallback (the file's modification time).
 *
 * The first line tells what the rollout is (startRollout). A rollout is
 * followed only once that line is a `session_meta` with a usable
 * `payload.id`; then it is, by the first of these that applies:
 *
 * - ignored, a thread Codex CLI opened for itself: `payload.source` is an
 *   object with `internal`, or `payload.thread_source` is `guardian_review`
 *   or `memory_consolidation`. None of its records sends anything;
 * - a subagent's: `payload.source` is `{"subagent": "review"}` or
 *   `{"subagent": {"thread_spawn": ...}}`. It speaks for its root session,
 *   `codex:<payload.session_id>`; when that is missing or the thread's own
 *   `id`, for `payload.parent_thread_id`; without that, for the
 *   `parent_thread_id` in `thread_spawn`. With no root to speak for, it is
 *   ignored;
 * - ignored again: any other `payload.source` with `subagent` (`compact`,
 *   `memory_consolidation`, `{"other": ...}`);
 * - a session's own, for everything else (`payload.source` is a string
 *   such as `cli`, `vscode`, `exec`, `mcp` or `unknown`, `{"custom": ...}`,
 *   or missing): session `codex:<payload.id>`, named after the last part of
 *   `payload.cwd`.
 *
 * A session's own rollout, per record, in this order:
 *
 * - the first record translated, whatever it is: `session.start` first,
 *   then `session.meta` with the working folder's name, if it has one;
 * - `event_msg` `task_started` (or its alias `turn_started`): `turn.start`;
 * - `response_item` `function_call` or `custom_tool_call` with a `call_id`
 *   and a `name`: `tool.start`. The tool name is `name` alone, without the
 *   `namespace`;
 * - `response_item` `local_shell_call` or `tool_search_call` with a
 *   `call_id`: `tool.start`, the tool name always `local_shell` or
 *   `tool_search`;
 * - `response_item` `function_call_output`, `custom_tool_call_output` or
 *   `tool_search_output` with a `call_id`: `tool.end` (a `local_shell_call`
 *   ends with a `function_call_output`);
 * - `event_msg` `task_complete` (or its alias `turn_complete`) or
 *   `turn_aborted` (Esc, among other reasons): `error` first when
 *   `payload.error` is an object, then `turn.end`. No other record sends an
 *   `error`;
 * - a `turn.end` is left out when the last turn event this rollout sent
 *   was a `turn.end` too (a `turn.start` or `tool.start` since resets it);
 *   the `error` before it is sent all the same. Whether a turn is open is
 *   not tracked (a tail replay can start in the middle of one);
 * - a record that gave none of those events and has a `timestamp`
 *   (`message`, `reasoning`, `web_search_call`, `image_generation_call`,
 *   `turn_context`, `token_count`, a tool call or output without a usable
 *   `call_id` or name, a turn end left out, ...): `activity`; one without
 *   gives nothing.
 *
 * Only an item that gets an output of its own is a tool call:
 * `web_search_call` and `image_generation_call` are written once, with
 * nothing to end them, and would stay open (and be guessed to wait for
 * approval).
 *
 * A subagent's rollout speaks for its root session only:
 *
 * - a tool call (the four kinds above) is the root session's `tool.start`,
 *   a tool output (the three kinds above) its `tool.end`, so a subagent's
 *   tool call waiting for approval is guessed at on the root session;
 * - `event_msg` `task_complete` (or `turn_complete`) or `turn_aborted`:
 *   `tool.end` for each of this subagent's calls still open, in the order
 *   they were opened (an interrupted subagent leaves no call open for
 *   good), then `activity`. Its last OPEN_CALLS_MAX open calls are
 *   remembered; an older one is forgotten;
 * - any other record, timestamped or not: `activity`.
 *
 * Its own turns and errors are not the root session's, and it starts and
 * names no session. Whether the root session has started is not looked at
 * here.
 *
 * Ids and names that are not strings of 1 to DETECTION_ID_MAX_LENGTH
 * characters are skipped (a tool call without a usable `call_id` or name
 * gives no tool event), and so is a thread id that cannot be a native id;
 * the folder name is trimmed and cut to that length.
 */
import {
  type DetectionEvent,
  type DetectionEventOf,
  makeSessionKey,
  type SessionKey,
} from '../../../../shared/detection-events';
import { commonFields, type CommonFields } from '../jsonl/events';
import {
  type Fields,
  folderNameOf,
  idOf,
  isObject,
  timestampOf,
} from '../jsonl/records';
import type { ReadContext, RecordTranslation } from '../jsonl/source';
import type { RolloutFile } from './paths';

const SOURCE = 'codex';

/**
 * What a rollout's records are: a session's own, a subagent's, or those of
 * a thread that is not shown.
 */
export type RolloutKind = 'main' | 'subagent' | 'ignored';

/** What translation remembers between the records of one rollout. */
export interface RolloutState {
  readonly kind: RolloutKind;
  /**
   * The session the rollout speaks for: its own (`main`) or its root
   * session (`subagent`); null for `ignored`.
   */
  readonly sessionKey: SessionKey | null;
  /**
   * The working folder's name, from the first line's `cwd` (`main` only);
   * null when there is none.
   */
  readonly folder: string | null;
  /** `session.start` was sent (`main` only). */
  readonly started: boolean;
  /**
   * The last turn event sent was a `turn.end` (`main` only): another one
   * right after it is left out.
   */
  readonly turnEnded: boolean;
  /**
   * The `call_id`s of the subagent's tool calls still open, oldest first,
   * at most OPEN_CALLS_MAX (`subagent` only).
   */
  readonly openCalls: readonly string[];
  /** The latest `timestamp` read so far, epoch ms; null before any. */
  readonly latestTs: number | null;
}

/**
 * How many open tool calls are remembered for a subagent; one more drops
 * the oldest.
 */
export const OPEN_CALLS_MAX = 64;

/**
 * The state of an ignored rollout, which nothing is remembered of. Also
 * the shared adapter's `initialState`: it starts no rollout there, since
 * every rollout starts from its first line (startRollout).
 */
export const NOT_STARTED: RolloutState = Object.freeze({
  kind: 'ignored',
  sessionKey: null,
  folder: null,
  started: false,
  turnEnded: false,
  openCalls: Object.freeze([]),
  latestTs: null,
});

/** The fields of a `payload` or a `source` that is no object: none. */
const NO_FIELDS: Fields = Object.freeze({});

/** `thread_source` of the threads Codex CLI opens for itself. */
const OWN_THREAD_SOURCES: readonly string[] = [
  'guardian_review',
  'memory_consolidation',
];

/** `event_msg` types that start a turn. */
const TURN_STARTS: readonly string[] = ['task_started', 'turn_started'];

/** `event_msg` types that end a turn. */
const TURN_ENDS: readonly string[] = [
  'task_complete',
  'turn_complete',
  'turn_aborted',
];

/**
 * `response_item` types that are a tool call with an output of its own,
 * each with the call's fixed tool name; null when the name is the item's
 * `name`.
 */
const TOOL_CALLS = {
  function_call: null,
  custom_tool_call: null,
  local_shell_call: 'local_shell',
  tool_search_call: 'tool_search',
} as const;

/** `response_item` types that are a tool call's output. */
const TOOL_OUTPUTS: readonly string[] = [
  'function_call_output',
  'custom_tool_call_output',
  'tool_search_output',
];

/** `value` when it is a string; the empty string, no type's name, otherwise. */
function typeOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Whether `type` is one of TOOL_CALLS' own keys. */
function isToolCall(type: string): type is keyof typeof TOOL_CALLS {
  return Object.hasOwn(TOOL_CALLS, type);
}

/** The key of the session with thread id `value`; null when it is no id. */
function threadKey(value: unknown): SessionKey | null {
  const id = idOf(value);
  return id === null ? null : makeSessionKey(SOURCE, id);
}

/**
 * The root session of the subagent whose `session_meta` payload is `meta`
 * and whose `source.subagent` is `subagent`; null when that is not a
 * subagent that is shown, or when it names no root (see the module
 * comment).
 */
function rootKeyOf(meta: Fields, subagent: unknown): SessionKey | null {
  const spawn = isObject(subagent) ? subagent.thread_spawn : undefined;
  if (subagent !== 'review' && spawn === undefined) {
    return null;
  }
  return (
    (meta.session_id === meta.id ? null : threadKey(meta.session_id)) ??
    threadKey(meta.parent_thread_id) ??
    (isObject(spawn) ? threadKey(spawn.parent_thread_id) : null)
  );
}

/**
 * A rollout's starting state, from its first line `first`: null (not
 * followed yet) unless that is a `session_meta` with a usable id; then what
 * the rollout is (see the module comment).
 */
export function startRollout(first: Fields | null): RolloutState | null {
  if (
    first === null ||
    first.type !== 'session_meta' ||
    !isObject(first.payload)
  ) {
    return null;
  }
  const meta = first.payload;
  const ownKey = threadKey(meta.id);
  if (ownKey === null) {
    return null;
  }
  const source = isObject(meta.source) ? meta.source : NO_FIELDS;
  if (
    source.internal !== undefined ||
    OWN_THREAD_SOURCES.includes(typeOf(meta.thread_source))
  ) {
    return NOT_STARTED;
  }
  if (source.subagent !== undefined) {
    const rootKey = rootKeyOf(meta, source.subagent);
    return rootKey === null
      ? NOT_STARTED
      : { ...NOT_STARTED, kind: 'subagent', sessionKey: rootKey };
  }
  return {
    ...NOT_STARTED,
    kind: 'main',
    sessionKey: ownKey,
    folder: folderNameOf(meta.cwd),
  };
}

/**
 * The tool event of `response_item` payload `item`: `tool.start` for a tool
 * call, `tool.end` for a tool call's output; null when it is neither, or
 * has no usable `call_id` or name.
 */
function toolEvent(
  item: Fields,
  common: CommonFields,
): DetectionEventOf<'tool.start'> | DetectionEventOf<'tool.end'> | null {
  const type = typeOf(item.type);
  const toolCallId = idOf(item.call_id);
  if (toolCallId === null) {
    return null;
  }
  if (TOOL_OUTPUTS.includes(type)) {
    return { type: 'tool.end', ...common, toolCallId };
  }
  if (!isToolCall(type)) {
    return null;
  }
  const toolName = TOOL_CALLS[type] ?? idOf(item.name);
  return toolName === null
    ? null
    : { type: 'tool.start', ...common, toolCallId, toolName };
}

/**
 * The events of a record of a session's own rollout, whose `payload` is
 * `payload` (no `session.start`, no `activity`).
 */
function sessionEvents(
  record: Fields,
  payload: Fields,
  common: CommonFields,
): DetectionEvent[] {
  if (record.type === 'response_item') {
    const tool = toolEvent(payload, common);
    return tool === null ? [] : [tool];
  }
  if (record.type !== 'event_msg') {
    return [];
  }
  const type = typeOf(payload.type);
  if (TURN_STARTS.includes(type)) {
    return [{ type: 'turn.start', ...common }];
  }
  if (!TURN_ENDS.includes(type)) {
    return [];
  }
  const events: DetectionEvent[] = [];
  if (isObject(payload.error)) {
    events.push({ type: 'error', ...common });
  }
  events.push({ type: 'turn.end', ...common });
  return events;
}

/**
 * The events of a record of a subagent's rollout, whose `payload` is
 * `payload` and whose open tool calls are `open`: at least one, each the
 * root session's; and the calls open after it (`open` itself when they are
 * the same).
 */
function subagentEvents(
  record: Fields,
  payload: Fields,
  open: readonly string[],
  common: CommonFields,
): {
  readonly events: DetectionEvent[];
  readonly openCalls: readonly string[];
} {
  if (record.type === 'response_item') {
    const tool = toolEvent(payload, common);
    if (tool !== null) {
      const id = tool.toolCallId;
      const isOpen = open.includes(id);
      const openCalls =
        tool.type === 'tool.start'
          ? isOpen
            ? open
            : [...open, id].slice(-OPEN_CALLS_MAX)
          : isOpen
            ? open.filter((call) => call !== id)
            : open;
      return { events: [tool], openCalls };
    }
  }
  const events: DetectionEvent[] = [];
  let openCalls = open;
  if (
    record.type === 'event_msg' &&
    TURN_ENDS.includes(typeOf(payload.type)) &&
    open.length > 0
  ) {
    // The subagent's turn is over: nothing of its is running any more.
    for (const toolCallId of open) {
      events.push({ type: 'tool.end', ...common, toolCallId });
    }
    openCalls = [];
  }
  events.push({ type: 'activity', ...common });
  return { events, openCalls };
}

/**
 * The events `record`, read from a rollout in `state`, stands for, and the
 * rollout's state after it (see the module comment).
 */
export function translateRecord(
  record: Fields,
  state: RolloutState,
  context: ReadContext<RolloutFile>,
): RecordTranslation<RolloutState> {
  const { sessionKey } = state;
  if (state.kind === 'ignored' || sessionKey === null) {
    // It speaks for no session: nothing is sent, nothing remembered.
    return { state, events: [] };
  }
  const own = timestampOf(record);
  const latestTs =
    own === null
      ? state.latestTs
      : state.latestTs === null
        ? own
        : Math.max(state.latestTs, own);
  const common = commonFields(
    SOURCE,
    sessionKey,
    context.replay,
    own ?? state.latestTs ?? context.fallbackTs,
  );
  const payload = isObject(record.payload) ? record.payload : NO_FIELDS;

  if (state.kind === 'subagent') {
    const { events, openCalls } = subagentEvents(
      record,
      payload,
      state.openCalls,
      common,
    );
    return {
      state:
        openCalls === state.openCalls && latestTs === state.latestTs
          ? state
          : { ...state, openCalls, latestTs },
      events,
    };
  }

  const events: DetectionEvent[] = [];
  let { started, turnEnded } = state;
  if (!started) {
    events.push({ type: 'session.start', ...common });
    if (state.folder !== null) {
      events.push({
        type: 'session.meta',
        ...common,
        displayName: state.folder,
      });
    }
    started = true;
  }
  const recordEvents = sessionEvents(record, payload, common).filter(
    (event) => {
      // One turn end per turn: a repeated turn.end is left out.
      if (event.type === 'turn.end') {
        const repeated = turnEnded;
        turnEnded = true;
        return !repeated;
      }
      if (event.type === 'turn.start' || event.type === 'tool.start') {
        turnEnded = false;
      }
      return true;
    },
  );
  events.push(...recordEvents);
  if (recordEvents.length === 0 && own !== null) {
    events.push({ type: 'activity', ...common });
  }
  return {
    state:
      started === state.started &&
      turnEnded === state.turnEnded &&
      latestTs === state.latestTs
        ? state
        : { ...state, started, turnEnded, latestTs },
    events,
  };
}

/**
 * Folder name `folder` as session `sessionKey`'s `session.meta`, dated at
 * the rollout's latest timestamp (else the fallback).
 */
function folderNameEvent(
  sessionKey: SessionKey,
  folder: string,
  state: RolloutState,
  context: ReadContext<RolloutFile>,
): DetectionEvent {
  return {
    type: 'session.meta',
    ...commonFields(
      SOURCE,
      sessionKey,
      context.replay,
      state.latestTs ?? context.fallbackTs,
    ),
    displayName: folder,
  };
}

/**
 * The session's working folder name as a `session.meta`, dated at the
 * rollout's latest timestamp (else the fallback); null unless the rollout
 * is a session's own, has started, and has a folder name. The adapter sends
 * it again after each read that produced events, so a session that comes
 * back (after expiring, or resumed) has a name.
 */
export function currentNameEvent(
  state: RolloutState,
  context: ReadContext<RolloutFile>,
): DetectionEvent | null {
  if (
    state.kind !== 'main' ||
    !state.started ||
    state.sessionKey === null ||
    state.folder === null
  ) {
    return null;
  }
  return folderNameEvent(state.sessionKey, state.folder, state, context);
}

/**
 * A subagent's root session's working folder name, `folder`, as that
 * session's `session.meta`, dated as currentNameEvent()'s; null unless the
 * rollout is a subagent's and has a root. A subagent's records can bring
 * its root session back after it expired, and its own rollout holds no
 * name for that session: the adapter sends this after each read of a
 * subagent's rollout that produced events.
 */
export function rootNameEvent(
  state: RolloutState,
  folder: string,
  context: ReadContext<RolloutFile>,
): DetectionEvent | null {
  return state.kind === 'subagent' && state.sessionKey !== null
    ? folderNameEvent(state.sessionKey, folder, state, context)
    : null;
}
