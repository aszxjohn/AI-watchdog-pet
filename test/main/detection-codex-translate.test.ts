/**
 * The Codex CLI adapter's record → event translation (Story 2.5): what a
 * rollout's first line makes of it, then each row of the spec's mapping
 * table for a session's own rollout, a subagent's and an ignored one. Every
 * expected event is written out in full.
 *
 * The records are hand-made after what Codex CLI 0.180.0 writes, as read
 * from its source: none of them is a real record.
 */
import { describe, expect, it } from 'vitest';
import type { RolloutFile } from '../../src/main/detection/adapters/codex/paths';
import {
  currentNameEvent,
  NOT_STARTED,
  OPEN_CALLS_MAX,
  type RolloutState,
  startRollout,
  translateRecord,
} from '../../src/main/detection/adapters/codex/translate';
import {
  type Fields,
  parseRecordLine,
} from '../../src/main/detection/adapters/jsonl/records';
import type { ReadContext } from '../../src/main/detection/adapters/jsonl/source';
import {
  DETECTION_ID_MAX_LENGTH,
  type DetectionEvent,
  detectionEventSchema,
  type SessionKey,
} from '../../src/shared/detection-events';

const ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const ROOT_ID = 'aaaaaaaa-0000-4000-8000-000000000002';
const PARENT_ID = 'aaaaaaaa-0000-4000-8000-000000000003';
const SPAWNER_ID = 'aaaaaaaa-0000-4000-8000-000000000004';
const KEY = `codex:${ID}` as const;
const ROOT_KEY = `codex:${ROOT_ID}` as const;
const CWD = '/workspace/fixture-project';
const FOLDER = 'fixture-project';
const T0 = Date.parse('2026-03-01T10:00:00.000Z');
const FALLBACK = 1_700_000_000_000;
const TOO_LONG = 'x'.repeat(DETECTION_ID_MAX_LENGTH + 1);
const LONGEST = 'x'.repeat(DETECTION_ID_MAX_LENGTH);

const LIVE: ReadContext<RolloutFile> = {
  kind: 'rollout',
  replay: false,
  fallbackTs: FALLBACK,
};

const REPLAYED: ReadContext<RolloutFile> = { ...LIVE, replay: true };

/** A session's own rollout whose first line was read, nothing translated. */
const FRESH: RolloutState = {
  kind: 'main',
  sessionKey: KEY,
  folder: FOLDER,
  started: false,
  turnEnded: false,
  openCalls: [],
  latestTs: null,
};

/** The same once its first record, dated T0, was translated. */
const STARTED: RolloutState = { ...FRESH, started: true, latestTs: T0 };

/** A subagent's rollout whose first line was read: it speaks for ROOT_KEY. */
const SUBAGENT: RolloutState = {
  kind: 'subagent',
  sessionKey: ROOT_KEY,
  folder: null,
  started: false,
  turnEnded: false,
  openCalls: [],
  latestTs: null,
};

/** A rollout that is not shown. */
const IGNORED: RolloutState = {
  kind: 'ignored',
  sessionKey: null,
  folder: null,
  started: false,
  turnEnded: false,
  openCalls: [],
  latestTs: null,
};

// ---- the records ----

const at = (offsetMs = 0) => new Date(T0 + offsetMs).toISOString();

/**
 * `value` as a line of a rollout gives it: written as JSON and read back,
 * so a field set to undefined is a field that is not there.
 */
function record(value: Record<string, unknown>): Fields {
  const read = parseRecordLine(JSON.stringify(value));
  if (read === null) {
    throw new Error('not a record');
  }
  return read;
}

/** A line of a rollout: `{timestamp, type, payload}`, T0 + `offsetMs`. */
const line = (type: string, payload: unknown, offsetMs = 0) =>
  record({ timestamp: at(offsetMs), type, payload });

const eventMsg = (
  type: string,
  extra: Record<string, unknown> = {},
  offsetMs = 0,
) => line('event_msg', { type, ...extra }, offsetMs);

const item = (
  type: string,
  extra: Record<string, unknown> = {},
  offsetMs = 0,
) => line('response_item', { type, ...extra }, offsetMs);

/** The first line of a rollout; `payload` replaces or (undefined) removes fields. */
const meta = (payload: Record<string, unknown> = {}) =>
  line('session_meta', {
    id: ID,
    session_id: ID,
    timestamp: at(-1000),
    cwd: CWD,
    source: 'cli',
    cli_version: '0.180.0',
    ...payload,
  });

const call = (callId: unknown, name: unknown = 'exec_command', offsetMs = 0) =>
  item('function_call', { name, arguments: '{}', call_id: callId }, offsetMs);

const output = (callId: unknown, offsetMs = 0) =>
  item('function_call_output', { call_id: callId, output: 'hi' }, offsetMs);

const userMessage = (offsetMs = 0) =>
  item(
    'message',
    { role: 'user', content: [{ type: 'input_text', text: 'hi' }] },
    offsetMs,
  );

// ---- the events expected ----

/** How an expected event differs from one read live at T0 for KEY. */
interface Sent {
  readonly ts?: number;
  readonly key?: SessionKey;
  readonly replay?: boolean;
}

/** The fields every event carries. */
const common = ({ ts = T0, key = KEY, replay = false }: Sent = {}) => ({
  source: 'codex',
  sessionKey: key,
  ts,
  via: 'log',
  confidence: 'exact',
  ...(replay ? { replay: true } : {}),
});

const sessionStart = (how?: Sent) => ({
  type: 'session.start',
  ...common(how),
});
const sessionNamed = (displayName: string, how?: Sent) => ({
  type: 'session.meta',
  ...common(how),
  displayName,
});
const turnStart = (how?: Sent) => ({ type: 'turn.start', ...common(how) });
const turnEnd = (how?: Sent) => ({ type: 'turn.end', ...common(how) });
const toolStart = (toolCallId: string, toolName: string, how?: Sent) => ({
  type: 'tool.start',
  ...common(how),
  toolCallId,
  toolName,
});
const toolEnd = (toolCallId: string, how?: Sent) => ({
  type: 'tool.end',
  ...common(how),
  toolCallId,
});
const errorSent = (how?: Sent) => ({ type: 'error', ...common(how) });
const activity = (how?: Sent) => ({ type: 'activity', ...common(how) });

/** Dated T0 + `ms`. */
const later = (ms: number): Sent => ({ ts: T0 + ms });

/** For the root session, dated T0 + `ms`. */
const forRoot = (ms = 0): Sent => ({ key: ROOT_KEY, ts: T0 + ms });

// ---- translating ----

/** What each of `records` translates to, one after another, from `state`. */
function each(
  records: readonly Fields[],
  state: RolloutState = STARTED,
  context: ReadContext<RolloutFile> = LIVE,
): { perRecord: DetectionEvent[][]; state: RolloutState } {
  let current = state;
  const perRecord: DetectionEvent[][] = [];
  for (const one of records) {
    const result = translateRecord(one, current, context);
    current = result.state;
    for (const event of result.events) {
      expect(detectionEventSchema.safeParse(event).success).toBe(true);
    }
    perRecord.push([...result.events]);
  }
  return { perRecord, state: current };
}

/** The events `records` translate to, and the state after them. */
function run(
  records: readonly Fields[],
  state: RolloutState = STARTED,
  context: ReadContext<RolloutFile> = LIVE,
): { events: DetectionEvent[]; state: RolloutState } {
  const result = each(records, state, context);
  return { events: result.perRecord.flat(), state: result.state };
}

const eventsOf = (
  records: readonly Fields[],
  state: RolloutState = STARTED,
  context: ReadContext<RolloutFile> = LIVE,
) => run(records, state, context).events;

describe('the first line: what the rollout is (startRollout)', () => {
  it("a session's own: it speaks for codex:<id>, named after the last part of its cwd", () => {
    expect(startRollout(meta())).toStrictEqual(FRESH);
  });

  it.each([
    ['cli', 'cli'],
    ['vscode', 'vscode'],
    ['exec', 'exec'],
    ['mcp', 'mcp'],
    ['unknown', 'unknown'],
    ['another string', 'fixture'],
    ['{"custom": ...}', { custom: 'fixture' }],
    ['missing', undefined],
    ['null', null],
    ['a number', 42],
    ['a list', ['fixture']],
    ['an object with neither subagent nor internal', {}],
  ])("a session's own when its source is %s", (_label, source) => {
    expect(startRollout(meta({ source }))).toStrictEqual(FRESH);
  });

  it('a thread_source other than the two of Codex CLI’s own threads changes nothing', () => {
    expect(startRollout(meta({ thread_source: 'fixture' }))).toStrictEqual(
      FRESH,
    );
    expect(startRollout(meta({ thread_source: 7 }))).toStrictEqual(FRESH);
  });

  it('the folder name is the last part of cwd, however it is written; none without a usable cwd', () => {
    const folderOf = (cwd: unknown) => startRollout(meta({ cwd }))?.folder;
    expect(folderOf('C:\\workspace\\fixture-project')).toBe(FOLDER);
    expect(folderOf('/workspace/fixture-project/')).toBe(FOLDER);
    expect(folderOf(`/workspace/${TOO_LONG}`)).toBe(LONGEST);
    expect(startRollout(meta({ cwd: undefined }))).toStrictEqual({
      ...FRESH,
      folder: null,
    });
    expect(folderOf(42)).toBeNull();
    expect(folderOf('')).toBeNull();
    expect(folderOf('   ')).toBeNull();
  });

  it('an id of the longest length is usable', () => {
    expect(startRollout(meta({ id: LONGEST }))).toStrictEqual({
      ...FRESH,
      sessionKey: `codex:${LONGEST}`,
    });
  });

  const spawned = (parent?: unknown) => ({
    subagent: { thread_spawn: { parent_thread_id: parent, depth: 1 } },
  });

  it.each([
    ['{"subagent": {"thread_spawn": ...}}', spawned(SPAWNER_ID)],
    ['{"subagent": "review"}', { subagent: 'review' }],
  ])(
    "a subagent's when its source is %s: it speaks for its root session, session_id",
    (_label, source) => {
      expect(
        startRollout(
          meta({ source, session_id: ROOT_ID, parent_thread_id: PARENT_ID }),
        ),
      ).toStrictEqual(SUBAGENT);
    },
  );

  it.each([
    ['the thread’s own id', ID],
    ['missing', undefined],
    ['not a string', 7],
    ['empty', ''],
    ['too long', TOO_LONG],
    ['a string with a control character', 'a\u0000b'],
  ])(
    'a subagent whose session_id is %s speaks for parent_thread_id',
    (_label, sessionId) => {
      for (const source of [spawned(SPAWNER_ID), { subagent: 'review' }]) {
        expect(
          startRollout(
            meta({
              source,
              session_id: sessionId,
              parent_thread_id: PARENT_ID,
            }),
          ),
        ).toStrictEqual({ ...SUBAGENT, sessionKey: `codex:${PARENT_ID}` });
      }
    },
  );

  it.each([
    ['missing', undefined],
    ['not a string', 7],
    ['empty', ''],
    ['too long', TOO_LONG],
    ['a string with a control character', 'a\u0000b'],
  ])(
    'with no session_id of use and a parent_thread_id %s: the parent_thread_id in thread_spawn',
    (_label, parent) => {
      expect(
        startRollout(
          meta({
            source: spawned(SPAWNER_ID),
            session_id: ID,
            parent_thread_id: parent,
          }),
        ),
      ).toStrictEqual({ ...SUBAGENT, sessionKey: `codex:${SPAWNER_ID}` });
    },
  );

  it.each([
    ['a review with neither', { subagent: 'review' }],
    ['a thread_spawn with no parent', spawned()],
    ['a thread_spawn whose parent is not a string', spawned(7)],
    ['a thread_spawn whose parent is too long', spawned(TOO_LONG)],
    ['a thread_spawn that is no object', { subagent: { thread_spawn: 7 } }],
  ])(
    'a subagent with no root to speak for is ignored: %s',
    (_label, source) => {
      expect(
        startRollout(
          meta({ source, session_id: ID, parent_thread_id: undefined }),
        ),
      ).toStrictEqual(IGNORED);
      expect(
        startRollout(
          meta({ source, session_id: undefined, parent_thread_id: undefined }),
        ),
      ).toStrictEqual(IGNORED);
    },
  );

  it.each([
    ['source {"subagent": "compact"}', { source: { subagent: 'compact' } }],
    [
      'source {"subagent": "memory_consolidation"}',
      { source: { subagent: 'memory_consolidation' } },
    ],
    [
      'source {"subagent": {"other": ...}}',
      { source: { subagent: { other: 'fixture' } } },
    ],
    ['source {"internal": "..."}', { source: { internal: 'fixture' } }],
    ['source {"internal": {...}}', { source: { internal: { fixture: 1 } } }],
    [
      'source with internal next to a subagent that would count',
      { source: { internal: 'fixture', subagent: 'review' } },
    ],
    ['thread_source guardian_review', { thread_source: 'guardian_review' }],
    [
      'thread_source memory_consolidation',
      { thread_source: 'memory_consolidation' },
    ],
    [
      'thread_source guardian_review on a spawned subagent',
      { source: spawned(SPAWNER_ID), thread_source: 'guardian_review' },
    ],
    [
      'thread_source memory_consolidation on a review',
      { source: { subagent: 'review' }, thread_source: 'memory_consolidation' },
    ],
  ])('ignored, a thread Codex CLI opened for itself: %s', (_label, payload) => {
    // With a root it could speak for: what it is ignores it, not a lack of one.
    expect(
      startRollout(
        meta({ session_id: ROOT_ID, parent_thread_id: PARENT_ID, ...payload }),
      ),
    ).toStrictEqual(IGNORED);
  });

  it.each([
    ['nothing (no complete first line)', null],
    ['an event_msg', eventMsg('task_started', { id: ID })],
    ['a response_item', userMessage()],
    ['a turn_context', line('turn_context', { id: ID, cwd: CWD })],
    ['a record with no type', record({ timestamp: at(), payload: { id: ID } })],
    ['a record whose type is not a string', record({ type: 7, payload: {} })],
    [
      'a session_meta with no payload',
      record({ timestamp: at(), type: 'session_meta', id: ID }),
    ],
    ['a session_meta whose payload is a string', line('session_meta', ID)],
    ['a session_meta whose payload is a list', line('session_meta', [ID])],
    ['a session_meta whose payload is null', line('session_meta', null)],
    ['a session_meta with no id', meta({ id: undefined })],
    ['a session_meta whose id is not a string', meta({ id: 7 })],
    ['a session_meta with an empty id', meta({ id: '' })],
    ['a session_meta with an id too long', meta({ id: TOO_LONG })],
    [
      'a session_meta with a control character in its id',
      meta({ id: 'a\u0000b' }),
    ],
    [
      'a subagent’s session_meta with no usable id of its own',
      meta({ id: '', source: { subagent: 'review' }, session_id: ROOT_ID }),
    ],
    [
      'an ignored thread’s session_meta with no usable id of its own',
      meta({ id: 7, source: { internal: 'fixture' } }),
    ],
  ])('not followed when the first line is %s', (_label, first) => {
    expect(startRollout(first)).toBeNull();
  });
});

describe("a session's own rollout", () => {
  it('the first record translated: session.start, then the folder name, then what the record itself is', () => {
    expect(run([meta()], FRESH)).toStrictEqual({
      events: [sessionStart(), sessionNamed(FOLDER), activity()],
      state: STARTED,
    });
    // A tail replay starts anywhere: any record can be the first.
    expect(eventsOf([eventMsg('task_started')], FRESH)).toStrictEqual([
      sessionStart(),
      sessionNamed(FOLDER),
      turnStart(),
    ]);
    expect(eventsOf([call('call-1')], FRESH)).toStrictEqual([
      sessionStart(),
      sessionNamed(FOLDER),
      toolStart('call-1', 'exec_command'),
    ]);
    expect(
      eventsOf([eventMsg('task_complete', { error: {} })], FRESH),
    ).toStrictEqual([
      sessionStart(),
      sessionNamed(FOLDER),
      errorSent(),
      turnEnd(),
    ]);
  });

  it('a first record with no timestamp and nothing of its own still starts the session', () => {
    expect(
      run([record({ type: 'turn_context', payload: { cwd: CWD } })], FRESH),
    ).toStrictEqual({
      events: [
        sessionStart({ ts: FALLBACK }),
        sessionNamed(FOLDER, { ts: FALLBACK }),
      ],
      state: { ...FRESH, started: true },
    });
  });

  it('a session with no folder name is started without a session.meta', () => {
    expect(eventsOf([meta()], { ...FRESH, folder: null })).toStrictEqual([
      sessionStart(),
      activity(),
    ]);
  });

  it('session.start and the folder name come once per rollout', () => {
    expect(
      eventsOf(
        [meta(), eventMsg('task_started', {}, 1000), meta({}), userMessage()],
        FRESH,
      ),
    ).toStrictEqual([
      sessionStart(),
      sessionNamed(FOLDER),
      activity(),
      turnStart(later(1000)),
      activity(),
      activity(),
    ]);
  });

  it('task_started: turn.start', () => {
    expect(
      eventsOf([eventMsg('task_started', { turn_id: 'turn-1' })]),
    ).toStrictEqual([turnStart()]);
  });

  it('function_call: tool.start with its call_id and name; function_call_output: its tool.end', () => {
    expect(
      eventsOf([call('call-1', 'exec_command'), output('call-1', 2000)]),
    ).toStrictEqual([
      toolStart('call-1', 'exec_command'),
      toolEnd('call-1', later(2000)),
    ]);
  });

  it('the tool name is the name alone, without its namespace', () => {
    expect(
      eventsOf([
        item('function_call', {
          namespace: 'multi_agent_v1',
          name: 'wait_agent',
          call_id: 'call-1',
        }),
      ]),
    ).toStrictEqual([toolStart('call-1', 'wait_agent')]);
  });

  it('task_complete: turn.end', () => {
    expect(
      eventsOf([
        eventMsg('task_complete', {
          turn_id: 'turn-1',
          last_agent_message: 'hi',
        }),
      ]),
    ).toStrictEqual([turnEnd()]);
  });

  it.each([
    ['a message', userMessage()],
    ['reasoning', item('reasoning', { summary: [], content: null })],
    ['turn_context', line('turn_context', { cwd: CWD, model: 'fixture' })],
    ['token_count', eventMsg('token_count', { info: null })],
    ['compacted', line('compacted', { message: 'hi' })],
    ['another event_msg', eventMsg('agent_message', { message: 'hi' })],
    ['another response_item', item('fixture_item', { call_id: 'call-1' })],
    ['a session_meta read again', meta()],
    ['a record of a type not known', line('fixture_type', { type: 'hi' })],
  ])('%s: one activity', (_label, one) => {
    expect(eventsOf([one])).toStrictEqual([activity()]);
  });

  it.each([
    ['function_call', 'function_call_output', 'exec_command'],
    ['custom_tool_call', 'custom_tool_call_output', 'apply_patch'],
  ])(
    '%s and %s pair up by call_id; the tool is named by the call',
    (callType, outputType, name) => {
      expect(
        eventsOf([
          item(callType, { call_id: 'call-1', name, input: 'hi' }),
          item(outputType, { call_id: 'call-1', output: 'hi' }, 2000),
        ]),
      ).toStrictEqual([
        toolStart('call-1', name),
        toolEnd('call-1', later(2000)),
      ]);
    },
  );

  it.each([
    ['local_shell_call', 'function_call_output', 'local_shell'],
    ['tool_search_call', 'tool_search_output', 'tool_search'],
  ])(
    '%s and %s pair up by call_id; the tool is always named %s',
    (callType, outputType, name) => {
      expect(
        eventsOf([
          item(callType, { call_id: 'call-1', status: 'completed' }),
          item(outputType, { call_id: 'call-1' }, 2000),
        ]),
      ).toStrictEqual([
        toolStart('call-1', name),
        toolEnd('call-1', later(2000)),
      ]);
      // Whatever name the item has, or has not.
      expect(
        eventsOf([
          item(callType, { call_id: 'call-2', name: 'fixture_tool' }),
          item(callType, { call_id: 'call-3', name: 7 }),
          item(callType, { call_id: 'call-4', name: TOO_LONG }),
        ]),
      ).toStrictEqual([
        toolStart('call-2', name),
        toolStart('call-3', name),
        toolStart('call-4', name),
      ]);
    },
  );

  it('the aliases turn_started and turn_complete are task_started and task_complete', () => {
    expect(
      eventsOf([
        eventMsg('turn_started', { turn_id: 'turn-1' }),
        eventMsg('turn_complete', { turn_id: 'turn-1' }, 1000),
      ]),
    ).toStrictEqual([turnStart(), turnEnd(later(1000))]);
  });

  it.each(['web_search_call', 'image_generation_call'])(
    '%s has no output of its own: an activity, never a tool call',
    (type) => {
      expect(
        eventsOf([
          item(type, {
            id: 'item-1',
            call_id: 'call-1',
            name: 'fixture_tool',
            status: 'completed',
          }),
        ]),
      ).toStrictEqual([activity()]);
    },
  );

  it('turn_aborted: turn.end', () => {
    expect(
      eventsOf([
        eventMsg('turn_aborted', { turn_id: 'turn-1', reason: 'interrupted' }),
      ]),
    ).toStrictEqual([turnEnd()]);
  });

  it('a turn end right after another is left out: that record is an activity instead', () => {
    expect(
      each([
        eventMsg('turn_aborted', { reason: 'interrupted' }),
        eventMsg('task_complete', {}, 1000),
        eventMsg('turn_complete', {}, 2000),
        eventMsg('turn_aborted', { reason: 'replaced' }, 3000),
      ]),
    ).toStrictEqual({
      perRecord: [
        [turnEnd()],
        [activity(later(1000))],
        [activity(later(2000))],
        [activity(later(3000))],
      ],
      state: { ...STARTED, turnEnded: true, latestTs: T0 + 3000 },
    });
  });

  it('a turn end left out, on a record with no timestamp, gives nothing', () => {
    expect(
      each([
        eventMsg('task_complete'),
        record({ type: 'event_msg', payload: { type: 'task_complete' } }),
      ]).perRecord,
    ).toStrictEqual([[turnEnd()], []]);
  });

  it('a turn.start in between: the next turn end is sent again', () => {
    expect(
      eventsOf([
        eventMsg('turn_aborted'),
        eventMsg('task_started', {}, 1000),
        eventMsg('task_complete', {}, 2000),
      ]),
    ).toStrictEqual([turnEnd(), turnStart(later(1000)), turnEnd(later(2000))]);
  });

  it('a tool.start in between: the next turn end is sent again', () => {
    expect(
      eventsOf([
        eventMsg('task_complete'),
        call('call-1', 'exec_command', 1000),
        eventMsg('turn_aborted', {}, 2000),
      ]),
    ).toStrictEqual([
      turnEnd(),
      toolStart('call-1', 'exec_command', later(1000)),
      turnEnd(later(2000)),
    ]);
  });

  it('nothing else in between resets it: a tool.end, an activity, a tool call that is no tool.start', () => {
    expect(
      eventsOf([
        eventMsg('task_complete'),
        output('call-1', 1000),
        userMessage(2000),
        eventMsg('token_count', {}, 3000),
        call('', 'exec_command', 4000),
        eventMsg('task_complete', {}, 5000),
      ]),
    ).toStrictEqual([
      turnEnd(),
      toolEnd('call-1', later(1000)),
      activity(later(2000)),
      activity(later(3000)),
      activity(later(4000)),
      activity(later(5000)),
    ]);
  });

  it('a rollout just started has ended no turn: its first turn end is sent (a tail can start mid-turn)', () => {
    expect(eventsOf([eventMsg('task_complete')], FRESH)).toStrictEqual([
      sessionStart(),
      sessionNamed(FOLDER),
      turnEnd(),
    ]);
    expect(eventsOf([eventMsg('turn_aborted')], STARTED)).toStrictEqual([
      turnEnd(),
    ]);
  });

  it.each(['task_complete', 'turn_complete', 'turn_aborted'])(
    '%s with an error object: error first, then turn.end',
    (type) => {
      expect(
        eventsOf([eventMsg(type, { error: { message: 'hi' } })]),
      ).toStrictEqual([errorSent(), turnEnd()]);
      expect(eventsOf([eventMsg(type, { error: {} })])).toStrictEqual([
        errorSent(),
        turnEnd(),
      ]);
    },
  );

  it.each([
    ['null', null],
    ['a string', 'hi'],
    ['missing', undefined],
    ['a list', [{ message: 'hi' }]],
    ['a number', 1],
    ['true', true],
  ])('a turn end whose error is %s sends no error', (_label, error) => {
    for (const type of ['task_complete', 'turn_complete', 'turn_aborted']) {
      expect(eventsOf([eventMsg(type, { error })])).toStrictEqual([turnEnd()]);
    }
  });

  it('no other record sends an error, whatever it carries', () => {
    const failed = { error: { message: 'hi' } };
    expect(
      each([
        eventMsg('task_started', failed),
        eventMsg('turn_started', failed),
        eventMsg('error', { message: 'hi', ...failed }),
        eventMsg('stream_error', failed),
        eventMsg('token_count', failed),
        item('function_call', { call_id: 'call-1', name: 'x', ...failed }),
        item('function_call_output', { call_id: 'call-1', ...failed }),
        item('message', failed),
        line('turn_context', failed),
        line('error', failed),
        record({ timestamp: at(), type: 'event_msg', ...failed }),
        record({
          timestamp: at(),
          type: 'response_item',
          payload: { type: 'task_complete', ...failed },
        }),
        record({
          timestamp: at(),
          type: 'task_complete',
          payload: { type: 'task_complete', ...failed },
        }),
      ]).perRecord,
    ).toStrictEqual([
      [turnStart()],
      [turnStart()],
      [activity()],
      [activity()],
      [activity()],
      [toolStart('call-1', 'x')],
      [toolEnd('call-1')],
      [activity()],
      [activity()],
      [activity()],
      [activity()],
      [activity()],
      [activity()],
    ]);
  });

  it('an error is sent even when its turn end is left out', () => {
    expect(
      each([
        eventMsg('turn_aborted'),
        eventMsg('task_complete', { error: {} }, 1000),
        eventMsg('task_complete', {}, 2000),
      ]).perRecord,
    ).toStrictEqual([
      [turnEnd()],
      [errorSent(later(1000))],
      [activity(later(2000))],
    ]);
  });

  it('returns the same state object when nothing it remembers changed', () => {
    for (const one of [
      userMessage(),
      eventMsg('token_count'),
      eventMsg('task_started'),
      call('call-1'),
      output('call-1'),
      record({ type: 'turn_context', payload: {} }),
      // Older than the latest read: the latest stays.
      userMessage(-5000),
    ]) {
      expect(translateRecord(one, STARTED, LIVE).state).toBe(STARTED);
    }
    const ended = { ...STARTED, turnEnded: true };
    expect(translateRecord(eventMsg('task_complete'), ended, LIVE).state).toBe(
      ended,
    );
  });

  it('remembers that a turn ended, until a turn or a tool call starts', () => {
    const ended = translateRecord(eventMsg('task_complete'), STARTED, LIVE);
    expect(ended.state).toStrictEqual({ ...STARTED, turnEnded: true });
    expect(
      translateRecord(eventMsg('task_started'), ended.state, LIVE).state,
    ).toStrictEqual(STARTED);
    expect(
      translateRecord(call('call-1'), ended.state, LIVE).state,
    ).toStrictEqual(STARTED);
    expect(translateRecord(output('call-1'), ended.state, LIVE).state).toBe(
      ended.state,
    );
  });
});

describe('lenient reading', () => {
  it.each([
    ['missing', undefined],
    ['not a string', 7],
    ['null', null],
    ['an object', { id: 'call-1' }],
    ['empty', ''],
    ['too long', TOO_LONG],
  ])(
    'a call_id %s: no tool event, the record is an activity',
    (_label, callId) => {
      expect(
        each([
          item('function_call', { call_id: callId, name: 'exec_command' }),
          item('custom_tool_call', { call_id: callId, name: 'apply_patch' }),
          item('local_shell_call', { call_id: callId }),
          item('tool_search_call', { call_id: callId }),
          item('function_call_output', { call_id: callId }),
          item('custom_tool_call_output', { call_id: callId }),
          item('tool_search_output', { call_id: callId }),
        ]),
      ).toStrictEqual({
        perRecord: [
          [activity()],
          [activity()],
          [activity()],
          [activity()],
          [activity()],
          [activity()],
          [activity()],
        ],
        state: STARTED,
      });
    },
  );

  it.each([
    ['missing', undefined],
    ['not a string', 7],
    ['null', null],
    ['an object', { name: 'exec_command' }],
    ['empty', ''],
    ['too long', TOO_LONG],
  ])('a name %s: no tool event, the record is an activity', (_label, name) => {
    expect(
      each([
        item('function_call', { call_id: 'call-1', name }),
        item('custom_tool_call', { call_id: 'call-2', name }),
      ]).perRecord,
    ).toStrictEqual([[activity()], [activity()]]);
  });

  it('a call_id and a name of the longest length are usable', () => {
    expect(eventsOf([call(LONGEST, LONGEST), output(LONGEST)])).toStrictEqual([
      toolStart(LONGEST, LONGEST),
      toolEnd(LONGEST),
    ]);
  });

  it('an id that is not call_id is not one', () => {
    expect(
      eventsOf([
        item('function_call', { id: 'call-1', name: 'exec_command' }),
        item('function_call_output', { id: 'call-1', tool_use_id: 'call-1' }),
      ]),
    ).toStrictEqual([activity(), activity()]);
  });

  it.each([
    'toString',
    'constructor',
    'hasOwnProperty',
    '__proto__',
    'valueOf',
  ])('a response_item whose type is %s is no tool call', (type) => {
    expect(
      eventsOf([item(type, { call_id: 'call-1', name: 'exec_command' })]),
    ).toStrictEqual([activity()]);
  });

  it.each([
    ['missing', undefined],
    ['a string', 'task_started'],
    ['a list', [{ type: 'task_started' }]],
    ['null', null],
    ['a number', 7],
  ])('a payload that is %s is an empty one: activity', (_label, payload) => {
    expect(
      each([
        record({ timestamp: at(), type: 'event_msg', payload }),
        record({ timestamp: at(), type: 'response_item', payload }),
        record({ timestamp: at(), type: 'turn_context', payload }),
      ]).perRecord,
    ).toStrictEqual([[activity()], [activity()], [activity()]]);
  });

  it('a payload type or a record type that is no string names nothing', () => {
    expect(
      each([
        eventMsg('task_started', { type: 7 }),
        eventMsg('task_complete', { type: ['task_complete'] }),
        item('function_call', { type: null, call_id: 'call-1', name: 'x' }),
        record({ timestamp: at(), payload: { type: 'task_started' } }),
        record({ timestamp: at(), type: 7, payload: { type: 'task_started' } }),
        record({
          timestamp: at(),
          type: ['event_msg'],
          payload: { type: 'task_started' },
        }),
      ]).perRecord,
    ).toStrictEqual([
      [activity()],
      [activity()],
      [activity()],
      [activity()],
      [activity()],
      [activity()],
    ]);
  });

  it('turn events come from event_msg records only, tool events from response_item records only', () => {
    expect(
      each([
        item('task_started'),
        item('task_complete', { error: {} }),
        eventMsg('function_call', { call_id: 'call-1', name: 'exec_command' }),
        eventMsg('function_call_output', { call_id: 'call-1' }),
        line('turn_context', { type: 'task_started' }),
        line('session_meta', { type: 'function_call', call_id: 'call-1' }),
      ]).perRecord,
    ).toStrictEqual([
      [activity()],
      [activity()],
      [activity()],
      [activity()],
      [activity()],
      [activity()],
    ]);
  });
});

describe('ts', () => {
  it('a record with no timestamp is dated at the latest read so far', () => {
    const untimed = (payload: Record<string, unknown>) =>
      record({ type: 'event_msg', payload });
    expect(
      each([
        userMessage(5000),
        // Older: it is dated as written, and the latest stays.
        userMessage(1000),
        untimed({ type: 'task_started' }),
        record({
          type: 'response_item',
          payload: {
            type: 'function_call',
            call_id: 'call-1',
            name: 'exec_command',
          },
        }),
        untimed({ type: 'task_complete', error: {} }),
        // Nothing of its own, and no timestamp: nothing at all.
        untimed({ type: 'token_count' }),
      ]),
    ).toStrictEqual({
      perRecord: [
        [activity(later(5000))],
        [activity(later(1000))],
        [turnStart(later(5000))],
        [toolStart('call-1', 'exec_command', later(5000))],
        [errorSent(later(5000)), turnEnd(later(5000))],
        [],
      ],
      state: { ...STARTED, turnEnded: true, latestTs: T0 + 5000 },
    });
  });

  it('before any timestamp was read: the file’s modification time', () => {
    expect(
      run(
        [
          record({ type: 'event_msg', payload: { type: 'task_started' } }),
          record({ type: 'event_msg', payload: { type: 'task_complete' } }),
        ],
        FRESH,
      ),
    ).toStrictEqual({
      events: [
        sessionStart({ ts: FALLBACK }),
        sessionNamed(FOLDER, { ts: FALLBACK }),
        turnStart({ ts: FALLBACK }),
        turnEnd({ ts: FALLBACK }),
      ],
      state: { ...FRESH, started: true, turnEnded: true },
    });
  });

  it.each([
    ['a string that is no date', 'yesterday'],
    ['a negative number', -1],
    ['an object', { seconds: 1 }],
    ['null', null],
    ['true', true],
  ])('a timestamp that is %s is none', (_label, timestamp) => {
    const type = 'event_msg';
    expect(
      each([
        record({ timestamp, type, payload: { type: 'task_started' } }),
        record({ timestamp, type, payload: { type: 'token_count' } }),
      ]),
    ).toStrictEqual({ perRecord: [[turnStart()], []], state: STARTED });
  });

  it('a timestamp in epoch ms is read as one', () => {
    expect(
      run([
        record({
          timestamp: T0 + 2000,
          type: 'event_msg',
          payload: { type: 'task_started' },
        }),
      ]),
    ).toStrictEqual({
      events: [turnStart(later(2000))],
      state: { ...STARTED, latestTs: T0 + 2000 },
    });
  });

  it('the latest timestamp only moves forward', () => {
    const { state } = run([userMessage(5000), userMessage(1000)]);
    expect(state.latestTs).toBe(T0 + 5000);
    expect(run([userMessage(9000)], state).state.latestTs).toBe(T0 + 9000);
  });

  it('replayed: every event carries replay', () => {
    const replayed = (ms = 0): Sent => ({ ts: T0 + ms, replay: true });
    expect(
      eventsOf(
        [
          meta(),
          eventMsg('task_started', {}, 1000),
          call('call-1', 'exec_command', 2000),
          output('call-1', 3000),
          eventMsg('task_complete', { error: {} }, 4000),
        ],
        FRESH,
        REPLAYED,
      ),
    ).toStrictEqual([
      sessionStart(replayed()),
      sessionNamed(FOLDER, replayed()),
      activity(replayed()),
      turnStart(replayed(1000)),
      toolStart('call-1', 'exec_command', replayed(2000)),
      toolEnd('call-1', replayed(3000)),
      errorSent(replayed(4000)),
      turnEnd(replayed(4000)),
    ]);
  });

  it('read live: no event has a replay field at all', () => {
    for (const event of eventsOf(
      [meta(), call('call-1'), eventMsg('task_complete', { error: {} })],
      FRESH,
    )) {
      expect('replay' in event).toBe(false);
    }
  });
});

describe('a rollout read from its start, as the adapter reads it', () => {
  it('one turn with a tool call: the session starts at its first line, which is translated too', () => {
    const first = meta();
    const lines = [
      first,
      eventMsg('task_started', { turn_id: 'turn-1' }, 1000),
      line('turn_context', { cwd: CWD, model: 'fixture' }, 1000),
      userMessage(1000),
      item('reasoning', { summary: [] }, 2000),
      call('call-1', 'exec_command', 3000),
      output('call-1', 4000),
      eventMsg('token_count', { info: null }, 4500),
      item(
        'message',
        { role: 'assistant', content: [{ type: 'output_text', text: 'hi' }] },
        5000,
      ),
      eventMsg('task_complete', { turn_id: 'turn-1' }, 6000),
    ];
    const start = startRollout(first);
    expect(start).toStrictEqual(FRESH);
    const read = run(lines, start ?? NOT_STARTED);
    expect(read.events).toStrictEqual([
      sessionStart(),
      sessionNamed(FOLDER),
      activity(),
      turnStart(later(1000)),
      activity(later(1000)),
      activity(later(1000)),
      activity(later(2000)),
      toolStart('call-1', 'exec_command', later(3000)),
      toolEnd('call-1', later(4000)),
      activity(later(4500)),
      activity(later(5000)),
      turnEnd(later(6000)),
    ]);
    expect(read.state).toStrictEqual({
      ...FRESH,
      started: true,
      turnEnded: true,
      latestTs: T0 + 6000,
    });
    expect(currentNameEvent(read.state, LIVE)).toStrictEqual(
      sessionNamed(FOLDER, later(6000)),
    );
  });

  it('waiting for approval: the rollout ends at the call, which stays open', () => {
    const first = meta();
    const lines = [
      first,
      eventMsg('task_started', {}, 1000),
      call('call-1', 'exec_command', 2000),
    ];
    expect(eventsOf(lines, startRollout(first) ?? NOT_STARTED)).toStrictEqual([
      sessionStart(),
      sessionNamed(FOLDER),
      activity(),
      turnStart(later(1000)),
      toolStart('call-1', 'exec_command', later(2000)),
    ]);
  });
});

describe("a subagent's rollout", () => {
  it('its tool calls and outputs are the root session’s, by its key', () => {
    expect(
      each(
        [
          call('call-1', 'exec_command'),
          output('call-1', 1000),
          item('custom_tool_call', { call_id: 'call-2', name: 'apply_patch' }),
          item('custom_tool_call_output', { call_id: 'call-2' }, 1000),
          item('local_shell_call', { call_id: 'call-3' }),
          output('call-3', 1000),
          item('tool_search_call', { call_id: 'call-4' }),
          item('tool_search_output', { call_id: 'call-4' }, 1000),
        ],
        SUBAGENT,
      ),
    ).toStrictEqual({
      perRecord: [
        [toolStart('call-1', 'exec_command', forRoot())],
        [toolEnd('call-1', forRoot(1000))],
        [toolStart('call-2', 'apply_patch', forRoot())],
        [toolEnd('call-2', forRoot(1000))],
        [toolStart('call-3', 'local_shell', forRoot())],
        [toolEnd('call-3', forRoot(1000))],
        [toolStart('call-4', 'tool_search', forRoot())],
        [toolEnd('call-4', forRoot(1000))],
      ],
      state: { ...SUBAGENT, latestTs: T0 + 1000 },
    });
  });

  it('it starts and names no session: its first record, the first line too, is only an activity', () => {
    const first = meta({
      source: { subagent: 'review' },
      session_id: ROOT_ID,
      cwd: CWD,
    });
    const start = startRollout(first);
    expect(start).toStrictEqual(SUBAGENT);
    const read = run([first], start ?? NOT_STARTED);
    expect(read).toStrictEqual({
      events: [activity(forRoot())],
      state: { ...SUBAGENT, latestTs: T0 },
    });
    expect(currentNameEvent(read.state, LIVE)).toBeNull();
  });

  it('every other record is an activity of the root session: its turns and errors are not the root’s', () => {
    expect(
      each(
        [
          eventMsg('task_started', { turn_id: 'turn-1' }),
          eventMsg('turn_started'),
          userMessage(),
          item('reasoning'),
          line('turn_context', { cwd: CWD }),
          eventMsg('token_count'),
          eventMsg('task_complete', { error: { message: 'hi' } }),
          eventMsg('turn_complete', { error: {} }),
          eventMsg('turn_aborted', { reason: 'interrupted', error: {} }),
          eventMsg('error', { message: 'hi' }),
          item('web_search_call', { call_id: 'call-1' }),
          line('fixture_type', {}),
        ],
        SUBAGENT,
      ),
    ).toStrictEqual({
      perRecord: [
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
      ],
      state: { ...SUBAGENT, latestTs: T0 },
    });
  });

  it('a record with no timestamp is an activity too, dated at the latest read; before any, the fallback', () => {
    const untimed = record({ type: 'turn_context', payload: {} });
    expect(each([untimed], SUBAGENT)).toStrictEqual({
      perRecord: [[activity({ key: ROOT_KEY, ts: FALLBACK })]],
      state: SUBAGENT,
    });
    expect(
      each([userMessage(5000), userMessage(1000), untimed], SUBAGENT).perRecord,
    ).toStrictEqual([
      [activity(forRoot(5000))],
      [activity(forRoot(1000))],
      [activity(forRoot(5000))],
    ]);
  });

  it('a tool call or output with no usable call_id or name is an activity', () => {
    expect(
      each(
        [
          call('', 'exec_command'),
          call('call-1', ''),
          call(TOO_LONG),
          item('local_shell_call', { call_id: 7 }),
          output(''),
          item('tool_search_output', {}),
          record({ timestamp: at(), type: 'response_item', payload: 'hi' }),
        ],
        SUBAGENT,
      ),
    ).toStrictEqual({
      perRecord: [
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
        [activity(forRoot())],
      ],
      state: { ...SUBAGENT, latestTs: T0 },
    });
  });

  it('remembers its open calls, oldest first, and forgets one once its output is read', () => {
    const opened = run(
      [call('call-1'), call('call-2'), call('call-3')],
      SUBAGENT,
    );
    expect(opened.state).toStrictEqual({
      ...SUBAGENT,
      openCalls: ['call-1', 'call-2', 'call-3'],
      latestTs: T0,
    });
    const closed = run([output('call-2')], opened.state);
    expect(closed.state).toStrictEqual({
      ...SUBAGENT,
      openCalls: ['call-1', 'call-3'],
      latestTs: T0,
    });
    // The same call again is open once.
    expect(run([call('call-3')], closed.state).state).toBe(closed.state);
    // An output of a call not open still ends it for the root session.
    expect(run([output('call-9')], closed.state)).toStrictEqual({
      events: [toolEnd('call-9', forRoot())],
      state: closed.state,
    });
    expect(run([output('call-9')], closed.state).state).toBe(closed.state);
  });

  it.each(['task_complete', 'turn_complete', 'turn_aborted'])(
    '%s: tool.end for each call still open, in the order they were opened, then an activity',
    (type) => {
      const opened = run(
        [
          call('call-1'),
          item('local_shell_call', { call_id: 'call-2' }),
          call('call-3'),
          output('call-1'),
          item('custom_tool_call', { call_id: 'call-4', name: 'apply_patch' }),
        ],
        SUBAGENT,
      );
      const ended = run(
        [eventMsg(type, { error: { message: 'hi' } }, 1000)],
        opened.state,
      );
      expect(ended).toStrictEqual({
        events: [
          toolEnd('call-2', forRoot(1000)),
          toolEnd('call-3', forRoot(1000)),
          toolEnd('call-4', forRoot(1000)),
          activity(forRoot(1000)),
        ],
        state: { ...SUBAGENT, openCalls: [], latestTs: T0 + 1000 },
      });
      // Nothing is open any more: the next one is only an activity.
      expect(run([eventMsg(type, {}, 2000)], ended.state).events).toStrictEqual(
        [activity(forRoot(2000))],
      );
    },
  );

  it('a turn that starts closes nothing', () => {
    const opened = run([call('call-1')], SUBAGENT);
    expect(
      run(
        [eventMsg('task_started'), eventMsg('turn_started'), userMessage()],
        opened.state,
      ),
    ).toStrictEqual({
      events: [activity(forRoot()), activity(forRoot()), activity(forRoot())],
      state: opened.state,
    });
  });

  it('a turn end is read from event_msg records only: in any other record it closes nothing', () => {
    const opened = run([call('call-1')], SUBAGENT);
    expect(
      run(
        [
          item('task_complete'),
          item('turn_aborted', { call_id: 'call-9' }),
          line('turn_context', { type: 'task_complete' }),
          line('task_complete', { type: 'turn_complete' }),
          record({ timestamp: at(), payload: { type: 'task_complete' } }),
        ],
        opened.state,
      ),
    ).toStrictEqual({
      events: [
        activity(forRoot()),
        activity(forRoot()),
        activity(forRoot()),
        activity(forRoot()),
        activity(forRoot()),
      ],
      state: opened.state,
    });
  });

  it('tool calls and outputs are read from response_item records only: in any other record they are an activity', () => {
    const opened = run([call('call-1')], SUBAGENT);
    const toolLike = { call_id: 'call-2', name: 'exec_command' };
    expect(
      run(
        [
          eventMsg('function_call', toolLike),
          eventMsg('function_call_output', { call_id: 'call-1' }),
          line('turn_context', { type: 'local_shell_call', ...toolLike }),
          line('function_call', { type: 'function_call', ...toolLike }),
          record({
            timestamp: at(),
            payload: { type: 'tool_search_output', call_id: 'call-1' },
          }),
        ],
        opened.state,
      ),
    ).toStrictEqual({
      events: [
        activity(forRoot()),
        activity(forRoot()),
        activity(forRoot()),
        activity(forRoot()),
        activity(forRoot()),
      ],
      state: opened.state,
    });
  });

  it('remembers at most OPEN_CALLS_MAX open calls: one more forgets the oldest', () => {
    expect(OPEN_CALLS_MAX).toBe(64);
    const ids = Array.from(
      { length: OPEN_CALLS_MAX + 2 },
      (_, index) => `call-${index + 1}`,
    );
    const full = run(
      ids.slice(0, OPEN_CALLS_MAX).map((id) => call(id)),
      SUBAGENT,
    );
    expect(full.state.openCalls).toStrictEqual(ids.slice(0, OPEN_CALLS_MAX));
    const over = run(
      ids.slice(OPEN_CALLS_MAX).map((id) => call(id)),
      full.state,
    );
    // Each call is still the root session's tool.start.
    expect([...full.events, ...over.events]).toStrictEqual(
      ids.map((id) => toolStart(id, 'exec_command', forRoot())),
    );
    expect(over.state.openCalls).toHaveLength(OPEN_CALLS_MAX);
    expect(over.state.openCalls).toStrictEqual(ids.slice(2));
    expect(
      run([eventMsg('task_complete', {}, 1000)], over.state),
    ).toStrictEqual({
      events: [
        ...ids.slice(2).map((id) => toolEnd(id, forRoot(1000))),
        activity(forRoot(1000)),
      ],
      state: { ...SUBAGENT, openCalls: [], latestTs: T0 + 1000 },
    });
  });

  it('replayed: every event carries replay', () => {
    const replayed = (ms = 0): Sent => ({ ...forRoot(ms), replay: true });
    expect(
      eventsOf(
        [
          call('call-1'),
          call('call-2', 'exec_command', 1000),
          output('call-1', 2000),
          userMessage(3000),
          eventMsg('turn_aborted', {}, 4000),
        ],
        SUBAGENT,
        REPLAYED,
      ),
    ).toStrictEqual([
      toolStart('call-1', 'exec_command', replayed()),
      toolStart('call-2', 'exec_command', replayed(1000)),
      toolEnd('call-1', replayed(2000)),
      activity(replayed(3000)),
      toolEnd('call-2', replayed(4000)),
      activity(replayed(4000)),
    ]);
  });

  it('returns the same state object when nothing it remembers changed', () => {
    const state: RolloutState = {
      ...SUBAGENT,
      openCalls: ['call-1'],
      latestTs: T0,
    };
    for (const one of [
      userMessage(),
      eventMsg('task_started'),
      call('call-1'),
      output('call-9'),
      userMessage(-5000),
      record({ type: 'turn_context', payload: {} }),
    ]) {
      expect(translateRecord(one, state, LIVE).state).toBe(state);
    }
    const idle = { ...SUBAGENT, latestTs: T0 };
    expect(translateRecord(eventMsg('task_complete'), idle, LIVE).state).toBe(
      idle,
    );
  });
});

describe('an ignored rollout', () => {
  const first = meta({ source: { internal: 'fixture' } });
  const records = [
    first,
    eventMsg('task_started'),
    userMessage(),
    call('call-1'),
    output('call-1'),
    eventMsg('task_complete', { error: { message: 'hi' } }),
    eventMsg('turn_aborted'),
    line('turn_context', { cwd: CWD }),
    record({ type: 'event_msg', payload: { type: 'task_started' } }),
  ];

  it('every record gives no event, and the very state it was read in', () => {
    for (const state of [IGNORED, NOT_STARTED]) {
      for (const context of [LIVE, REPLAYED]) {
        for (const one of records) {
          const result = translateRecord(one, state, context);
          expect(result.events).toStrictEqual([]);
          expect(result.state).toBe(state);
        }
      }
    }
  });

  it('ignored is ignored, whatever else its state says', () => {
    const states: readonly RolloutState[] = [
      { ...STARTED, kind: 'ignored' },
      { ...FRESH, kind: 'ignored' },
      { ...SUBAGENT, kind: 'ignored', openCalls: ['call-1'], latestTs: T0 },
    ];
    for (const state of states) {
      for (const one of records) {
        const result = translateRecord(one, state, LIVE);
        expect(result.events).toStrictEqual([]);
        expect(result.state).toBe(state);
      }
    }
  });

  it('as startRollout starts it', () => {
    const start = startRollout(first);
    expect(start).toStrictEqual(IGNORED);
    expect(run(records, start ?? FRESH)).toStrictEqual({
      events: [],
      state: IGNORED,
    });
  });

  it('NOT_STARTED is an ignored rollout that cannot be changed', () => {
    expect(NOT_STARTED).toStrictEqual(IGNORED);
    expect(Object.isFrozen(NOT_STARTED)).toBe(true);
    expect(Object.isFrozen(NOT_STARTED.openCalls)).toBe(true);
  });

  it('a state that speaks for no session sends nothing, whatever its kind', () => {
    for (const kind of ['main', 'subagent'] as const) {
      const state: RolloutState = { ...IGNORED, kind };
      for (const one of records) {
        const result = translateRecord(one, state, LIVE);
        expect(result.events).toStrictEqual([]);
        expect(result.state).toBe(state);
      }
      expect(currentNameEvent(state, LIVE)).toBeNull();
    }
  });
});

describe('the name sent again after a read (currentNameEvent)', () => {
  it('the folder name of a started session, dated at the latest timestamp', () => {
    expect(currentNameEvent(STARTED, LIVE)).toStrictEqual(sessionNamed(FOLDER));
    expect(
      currentNameEvent({ ...STARTED, latestTs: T0 + 5000 }, LIVE),
    ).toStrictEqual(sessionNamed(FOLDER, later(5000)));
  });

  it('with no timestamp read yet: the file’s modification time', () => {
    expect(
      currentNameEvent({ ...STARTED, latestTs: null }, LIVE),
    ).toStrictEqual(sessionNamed(FOLDER, { ts: FALLBACK }));
  });

  it('after a replayed read it carries replay', () => {
    expect(currentNameEvent(STARTED, REPLAYED)).toStrictEqual(
      sessionNamed(FOLDER, { replay: true }),
    );
  });

  it('it is a valid event', () => {
    expect(
      detectionEventSchema.safeParse(currentNameEvent(STARTED, LIVE)).success,
    ).toBe(true);
  });

  it.each([
    ['a session not started yet', FRESH],
    ['a session with no folder name', { ...STARTED, folder: null }],
    ['a subagent', { ...SUBAGENT, latestTs: T0 }],
    [
      'a subagent, whatever else its state says',
      { ...SUBAGENT, started: true, folder: FOLDER },
    ],
    ['an ignored rollout', IGNORED],
    [
      'an ignored rollout, whatever else its state says',
      { ...STARTED, kind: 'ignored' as const },
    ],
  ])('none for %s', (_label, state) => {
    expect(currentNameEvent(state, LIVE)).toBeNull();
    expect(currentNameEvent(state, REPLAYED)).toBeNull();
  });
});
