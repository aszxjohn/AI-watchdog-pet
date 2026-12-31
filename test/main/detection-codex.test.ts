/**
 * The Codex CLI adapter (Story 2.5) on a temporary sessions folder and name
 * index, with a fake watcher: rollouts written a record at a time, end to
 * end through createDetection (main/detection/sessions with the real
 * capability table, so the guessed approvals and questions are the real
 * ones) on fake clocks; then replay at start, a rollout's first line,
 * subagents, the names from the name index, the health, and what a name
 * index that fails, stop() and the log do. Nothing here touches the real
 * ~/.codex.
 *
 * The records are hand-made after what Codex CLI 0.180.0 writes, as read
 * from its source: none of them is a real record.
 */
import nodeFs, {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdapterContext } from '../../src/main/detection/adapter';
import { createCodexAdapter } from '../../src/main/detection/adapters/codex/codex';
import type { TranscriptFs } from '../../src/main/detection/adapters/jsonl/read';
import {
  createDetection,
  type Detection,
} from '../../src/main/detection/detection';
import {
  BAD_LINE_STREAK_DEGRADED,
  CODEX_NAME_INDEX_POLL_MS,
  CODEX_NAME_UPDATE_MARGIN_MS,
  RECORDS_FOLDER_RECHECK_MS,
  REPLAY_TAIL_BYTES,
} from '../../src/shared/constants';
import {
  type AdapterOutput,
  detectionEventSchema,
  type SessionKey,
} from '../../src/shared/detection-events';
import { SETTINGS_DEFAULTS } from '../../src/shared/settings';
import type { AdapterHealth } from '../../src/shared/sources';
import { fakeClock, type FakeClock } from '../helpers/fake-clock';
import { fakeSettings } from '../helpers/fake-settings';
import { fakeWatcher, fingerprintFiles } from '../helpers/jsonl-adapter';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const POLL = CODEX_NAME_INDEX_POLL_MS;
const MARGIN = CODEX_NAME_UPDATE_MARGIN_MS;
const {
  approvalInferMs: APPROVAL,
  doneMs: DONE,
  errorHoldMs: ERROR_HOLD,
  idleMs: IDLE,
  sessionExpireMs: EXPIRE,
} = SETTINGS_DEFAULTS;

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'aaaaaaaa-0000-4000-8000-000000000002';
/** The thread of a subagent that session A spawned. */
const SUB = 'aaaaaaaa-0000-4000-8000-000000000003';
const SUB_B = 'aaaaaaaa-0000-4000-8000-000000000004';
const KEY_A: SessionKey = `codex:${A}`;
const KEY_B: SessionKey = `codex:${B}`;
const CWD = '/workspace/fixture-project';
/** The name a session has from its rollout: its working folder's. */
const FOLDER = 'fixture-project';

type Level = 'info' | 'warn' | 'error';
/** What a change of detection's sections told its listeners. */
type Heard = Parameters<Parameters<Detection['onChange']>[0]>[0];

let tmp: string;
let root: string;
let indexFile: string;
let clock: FakeClock;
let watcher: ReturnType<typeof fakeWatcher>;
let heard: Heard[];
/** The lines logged at `level`, in order. */
let logged: (level: Level) => string[];

beforeEach(() => {
  // Resolved: the adapter watches the sessions folder's real path.
  tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'awp-codex-')));
  root = path.join(tmp, 'sessions');
  indexFile = path.join(tmp, 'session_index.jsonl');
  mkdirSync(root);
  clock = fakeClock();
  watcher = fakeWatcher();
  heard = [];
  const spies = {
    info: vi.spyOn(console, 'info').mockImplementation(() => {}),
    warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
    error: vi.spyOn(console, 'error').mockImplementation(() => {}),
  };
  logged = (level) => spies[level].mock.calls.map((call) => String(call[0]));
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(tmp, { recursive: true, force: true });
});

/** Everything logged: the info lines, then the warnings, then the errors. */
const consoleCalls = () => [
  ...logged('info'),
  ...logged('warn'),
  ...logged('error'),
];

/** The log lines about the name index, of every level. */
const indexLines = () =>
  consoleCalls().filter((line) => line.includes('name index'));

// ---------------------------------------------------------------------------
// Rollouts and the name index on disk.

/** The rollout of thread `id`, in the folder of day `day` of March 2026. */
const rollout = (id: string, day = '01') =>
  path.join(
    root,
    '2026',
    '03',
    day,
    `rollout-2026-03-${day}T10-00-00-${id}.jsonl`,
  );

/** A timestamp `agoMs` before the fake wall clock. */
const ts = (agoMs = 0) => new Date(clock.wall() - agoMs).toISOString();

/** A line of a rollout, written `agoMs` ago. */
const line = (type: string, payload: Record<string, unknown>, agoMs = 0) => ({
  timestamp: ts(agoMs),
  type,
  payload,
});

const rec = {
  /** The first line of thread `id`'s rollout; `extra` replaces fields. */
  meta: (id: string, agoMs = 0, extra: Record<string, unknown> = {}) =>
    line(
      'session_meta',
      {
        id,
        session_id: id,
        timestamp: ts(agoMs),
        cwd: CWD,
        source: 'cli',
        cli_version: '0.180.0',
        ...extra,
      },
      agoMs,
    ),
  /** The first line of the rollout of subagent `id`, spawned by `rootId`. */
  spawned: (id: string, rootId: string, agoMs = 0) =>
    line(
      'session_meta',
      {
        id,
        session_id: rootId,
        parent_thread_id: rootId,
        timestamp: ts(agoMs),
        cwd: CWD,
        source: {
          subagent: { thread_spawn: { parent_thread_id: rootId, depth: 1 } },
        },
        cli_version: '0.180.0',
      },
      agoMs,
    ),
  prompt: (agoMs = 0) =>
    line(
      'response_item',
      {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: 'hi' }],
      },
      agoMs,
    ),
  started: (agoMs = 0) =>
    line('event_msg', { type: 'task_started', turn_id: 'turn-1' }, agoMs),
  complete: (agoMs = 0, extra: Record<string, unknown> = {}) =>
    line(
      'event_msg',
      { type: 'task_complete', turn_id: 'turn-1', ...extra },
      agoMs,
    ),
  aborted: (agoMs = 0) =>
    line(
      'event_msg',
      { type: 'turn_aborted', turn_id: 'turn-1', reason: 'interrupted' },
      agoMs,
    ),
  call: (callId: string, name = 'exec_command', agoMs = 0) =>
    line(
      'response_item',
      { type: 'function_call', name, arguments: '{}', call_id: callId },
      agoMs,
    ),
  output: (callId: string, agoMs = 0) =>
    line(
      'response_item',
      { type: 'function_call_output', call_id: callId, output: 'ok' },
      agoMs,
    ),
};

const lines = (records: readonly unknown[]) =>
  records.map((record) => `${JSON.stringify(record)}\n`).join('');

/** Appends `records` to `file`; with `mtimeAgoMs`, dates the file back. */
function append(
  file: string,
  records: readonly unknown[],
  mtimeAgoMs?: number,
): void {
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, lines(records));
  if (mtimeAgoMs !== undefined) {
    const when = new Date(clock.wall() - mtimeAgoMs);
    utimesSync(file, when, when);
  }
}

/** Appends `records` to `file` and reports the change, as the watcher would. */
function write(file: string, ...records: unknown[]): void {
  const added = !nodeFs.existsSync(file);
  append(file, records);
  if (added) {
    watcher.on().added(file);
  } else {
    watcher.on().changed(file);
  }
}

/**
 * Thread `id`'s rollout as it was `agoMs` ago, last modified then: one
 * turn, begun and ended.
 */
function seed(id: string, agoMs: number): void {
  append(
    rollout(id),
    [rec.meta(id, agoMs), rec.started(agoMs), rec.complete(agoMs)],
    agoMs,
  );
}

/**
 * Appends a line to the name index, as renaming thread `id` does. The index
 * gets longer each time, so the next look at it reads it again.
 */
function nameThread(id: string, threadName: string): void {
  appendFileSync(
    indexFile,
    `${JSON.stringify({ id, thread_name: threadName, updated_at: ts() })}\n`,
  );
}

// ---------------------------------------------------------------------------
// The adapter through createDetection.

interface Setup {
  /** The file system the adapter reads with (default node:fs). */
  readonly fs?: TranscriptFs;
  /** Without a name index. */
  readonly noIndex?: boolean;
}

function createAdapter({ fs, noIndex = false }: Setup = {}) {
  return createCodexAdapter(
    noIndex
      ? { root, watch: watcher.watch, fs }
      : { root, indexFile, watch: watcher.watch, fs },
  );
}

function startDetection(setup?: Setup): Detection {
  const detection = createDetection({
    settings: fakeSettings(),
    monotonic: clock.monotonic,
    wall: clock.wall,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    adapters: [createAdapter(setup)],
  });
  detection.onChange((sections) => {
    heard.push(sections);
  });
  return detection;
}

/** `<key> <state>`, `(inferred)` when inferred, per session. */
function states(detection: Detection): string[] {
  return detection
    .get()
    .sessions.map(
      (s) =>
        `${s.sessionKey} ${s.state}${s.confidence === 'inferred' ? ' (inferred)' : ''}`,
    );
}

/** Each session's key, display name and state. */
function shown(detection: Detection): (string | null)[][] {
  return detection
    .get()
    .sessions.map((s) => [s.sessionKey, s.displayName, s.state]);
}

function healthOf(detection: Detection): AdapterHealth | undefined {
  return detection.get().adapters.find((adapter) => adapter.source === 'codex')
    ?.health;
}

/** Started, initial replay done, with session A in a turn. */
function running(setup?: Setup): Detection {
  const detection = startDetection(setup);
  watcher.on().ready();
  write(rollout(A), rec.meta(A), rec.prompt(), rec.started());
  return detection;
}

// ---------------------------------------------------------------------------
// The adapter on its own, with a recording context.

interface Emitted {
  outputs: AdapterOutput[];
  health?: AdapterHealth;
}

/** A context on the fake clock that records what is emitted. */
function recording() {
  const emitted: Emitted[] = [];
  const context: AdapterContext = {
    emit(outputs, health) {
      emitted.push(
        health === undefined
          ? { outputs: [...outputs] }
          : { outputs: [...outputs], health },
      );
    },
    timings: () => SETTINGS_DEFAULTS,
    wallNow: clock.wall,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  };
  return { emitted, context };
}

function startAdapter(setup?: Setup) {
  const { emitted, context } = recording();
  const adapter = createAdapter(setup);
  adapter.start(context);
  return { adapter, emitted };
}

/**
 * An emitted batch as lines: key, type, the name of a `session.meta`,
 * `replay` when replayed.
 */
function batchLines(outputs: readonly AdapterOutput[]): string[] {
  return outputs.map((output) => {
    if (output.type === 'sync.ready') {
      return 'sync.ready';
    }
    const name =
      output.type === 'session.meta' ? ` "${output.displayName}"` : '';
    return `${output.sessionKey} ${output.type}${name}${output.replay === true ? ' replay' : ''}`;
  });
}

/** The lines of every batch emitted from the `from`th on. */
const batchesFrom = (emitted: readonly Emitted[], from: number) =>
  emitted.slice(from).map((batch) => batchLines(batch.outputs));

/** A file system error as node:fs throws them: its message names the path. */
const failure = (code: string, file: string) =>
  Object.assign(new Error(`${code}: cannot read ${file}`), { code });

// ---------------------------------------------------------------------------

describe('a turn, record by record', () => {
  it('a new rollout is a session named after its working folder, in a turn once one started', () => {
    const detection = running();
    expect(detection.get()).toStrictEqual({
      sessions: [
        {
          sessionKey: KEY_A,
          source: 'codex',
          displayName: FOLDER,
          state: 'thinking',
          confidence: 'exact',
        },
      ],
      adapters: [{ source: 'codex', health: 'ok' }],
    });
  });

  it('what one read gives is emitted at once, every event in full', () => {
    const { emitted } = startAdapter();
    watcher.on().ready();
    write(rollout(A), rec.meta(A), rec.started(), rec.call('call-1'));
    write(rollout(A), rec.output('call-1'), rec.complete());
    const common = {
      source: 'codex',
      sessionKey: KEY_A,
      ts: clock.wall(),
      via: 'log',
      confidence: 'exact',
    };
    expect(emitted).toStrictEqual([
      { outputs: [], health: 'ok' },
      { outputs: [{ type: 'sync.ready', source: 'codex' }] },
      {
        outputs: [
          { type: 'session.start', ...common },
          { type: 'session.meta', ...common, displayName: FOLDER },
          { type: 'activity', ...common },
          { type: 'turn.start', ...common },
          {
            type: 'tool.start',
            ...common,
            toolCallId: 'call-1',
            toolName: 'exec_command',
          },
          { type: 'session.meta', ...common, displayName: FOLDER },
        ],
      },
      {
        outputs: [
          { type: 'tool.end', ...common, toolCallId: 'call-1' },
          { type: 'turn.end', ...common },
          { type: 'session.meta', ...common, displayName: FOLDER },
        ],
      },
    ]);
  });

  it('a turn: 思考中, 工作中 while a tool call is open, 思考中 again, 做完了, 等你回覆, then 休息中', () => {
    const detection = startDetection();
    watcher.on().ready();
    write(rollout(A), rec.meta(A), rec.prompt(), rec.started());
    expect(states(detection)).toStrictEqual([`${KEY_A} thinking`]);
    write(rollout(A), rec.call('call-1'));
    expect(states(detection)).toStrictEqual([`${KEY_A} working`]);
    write(rollout(A), rec.output('call-1'));
    expect(states(detection)).toStrictEqual([`${KEY_A} thinking`]);
    write(rollout(A), rec.complete());
    expect(states(detection)).toStrictEqual([`${KEY_A} done`]);
    clock.advance(DONE - 1);
    expect(states(detection)).toStrictEqual([`${KEY_A} done`]);
    clock.advance(1);
    expect(states(detection)).toStrictEqual([`${KEY_A} waiting`]);
    clock.advance(IDLE - DONE - 1);
    expect(states(detection)).toStrictEqual([`${KEY_A} waiting`]);
    clock.advance(1);
    expect(states(detection)).toStrictEqual([`${KEY_A} idle`]);
  });

  it(`a tool call open for ${APPROVAL} ms is 要你批准 (inferred); its output brings 思考中 back`, () => {
    const detection = running();
    write(rollout(A), rec.call('call-1'));
    clock.advance(APPROVAL - 1);
    expect(states(detection)).toStrictEqual([`${KEY_A} working`]);
    clock.advance(1);
    expect(states(detection)).toStrictEqual([`${KEY_A} approval (inferred)`]);
    write(rollout(A), rec.output('call-1'));
    expect(states(detection)).toStrictEqual([`${KEY_A} thinking`]);
  });

  it(`a request_user_input open for ${APPROVAL} ms is 要你決定 (inferred); its output brings 思考中 back`, () => {
    const detection = running();
    write(rollout(A), rec.call('call-1', 'request_user_input'));
    clock.advance(APPROVAL - 1);
    expect(states(detection)).toStrictEqual([`${KEY_A} working`]);
    clock.advance(1);
    expect(states(detection)).toStrictEqual([`${KEY_A} decision (inferred)`]);
    write(rollout(A), rec.output('call-1'));
    expect(states(detection)).toStrictEqual([`${KEY_A} thinking`]);
  });

  it.each(['wait_agent', 'sleep'])(
    '%s stays 工作中 however long it is open',
    (name) => {
      const detection = running();
      write(rollout(A), rec.call('call-1', name));
      expect(states(detection)).toStrictEqual([`${KEY_A} working`]);
      clock.advance(HOUR);
      expect(states(detection)).toStrictEqual([`${KEY_A} working`]);
      write(rollout(A), rec.output('call-1'));
      expect(states(detection)).toStrictEqual([`${KEY_A} thinking`]);
    },
  );

  it('a turn that ended with an error is 出錯了, then 等你回覆', () => {
    const detection = running();
    write(rollout(A), rec.complete(0, { error: { message: 'x' } }));
    expect(states(detection)).toStrictEqual([`${KEY_A} error`]);
    clock.advance(ERROR_HOLD - 1);
    expect(states(detection)).toStrictEqual([`${KEY_A} error`]);
    clock.advance(1);
    expect(states(detection)).toStrictEqual([`${KEY_A} waiting`]);
  });

  it('an interrupted turn ends, and leaves no tool call open', () => {
    const detection = running();
    write(rollout(A), rec.call('call-1'));
    write(rollout(A), rec.aborted());
    expect(states(detection)).toStrictEqual([`${KEY_A} done`]);
    clock.advance(APPROVAL + DONE);
    expect(states(detection)).toStrictEqual([`${KEY_A} waiting`]);
  });

  it('two rollouts of one thread are one session', () => {
    const detection = running();
    write(rollout(A, '02'), rec.meta(A), rec.call('call-9'));
    expect(shown(detection)).toStrictEqual([[KEY_A, FOLDER, 'working']]);
  });
});

describe('replay at start', () => {
  it('replays the rollouts modified within the discovery window, oldest first; an older one is left', () => {
    const old = 'aaaaaaaa-0000-4000-8000-000000000009';
    seed(A, MINUTE);
    seed(B, 2 * HOUR);
    seed(old, 2 * HOUR + SECOND);
    const { emitted } = startAdapter();
    watcher.on().ready();

    const replayed = (key: SessionKey) => [
      `${key} session.start replay`,
      `${key} session.meta "${FOLDER}" replay`,
      `${key} activity replay`,
      `${key} turn.start replay`,
      `${key} turn.end replay`,
      `${key} session.meta "${FOLDER}" replay`,
    ];
    expect(batchesFrom(emitted, 1)).toStrictEqual([
      replayed(KEY_B),
      replayed(KEY_A),
      ['sync.ready'],
    ]);
    // Dated when it was written, not when it was read.
    expect(emitted[1]?.outputs[0]).toStrictEqual({
      type: 'session.start',
      source: 'codex',
      sessionKey: KEY_B,
      ts: clock.wall() - 2 * HOUR,
      via: 'log',
      confidence: 'exact',
      replay: true,
    });
    expect(consoleCalls()).toStrictEqual([
      "[detection] codex: no name index; names are the working folders'",
      '[detection] codex: started; watching the sessions folder',
      '[detection] codex: replayed 2 transcripts modified within the discovery window (2 rollouts; 3 transcripts in all); sync.ready',
    ]);
  });

  it('the replayed sessions show once, after sync.ready, in the states they are in by then', () => {
    // A's turn ended a minute ago; B is in a turn, a tool call open for 3 s.
    append(
      rollout(A),
      [rec.meta(A, 2 * MINUTE), rec.started(2 * MINUTE), rec.complete(MINUTE)],
      MINUTE,
    );
    append(
      rollout(B),
      [
        rec.meta(B, 3 * MINUTE),
        rec.started(3 * MINUTE),
        rec.call('call-1', 'exec_command', 3 * SECOND),
      ],
      3 * SECOND,
    );
    const detection = startDetection();
    expect(detection.get().sessions).toStrictEqual([]);
    watcher.on().ready();
    expect(heard).toStrictEqual([
      {
        sessions: [
          {
            sessionKey: KEY_A,
            source: 'codex',
            displayName: FOLDER,
            state: 'waiting',
            confidence: 'exact',
          },
          {
            sessionKey: KEY_B,
            source: 'codex',
            displayName: FOLDER,
            state: 'working',
            confidence: 'exact',
          },
        ],
      },
    ]);
    // The tool call counts from when it was written: 3 s before the start.
    clock.advance(APPROVAL - 3 * SECOND - 1);
    expect(states(detection)).toStrictEqual([
      `${KEY_A} waiting`,
      `${KEY_B} working`,
    ]);
    clock.advance(1);
    expect(states(detection)).toStrictEqual([
      `${KEY_A} waiting`,
      `${KEY_B} approval (inferred)`,
    ]);
  });

  it.each([
    ['a minute ago', MINUTE, 'waiting'],
    ['ten minutes ago', 10 * MINUTE, 'idle'],
  ])(
    'a turn that ended %s is replayed as 等你回覆 or 休息中, never 做完了',
    (_label, agoMs, state) => {
      append(
        rollout(A),
        [
          rec.meta(A, agoMs + MINUTE),
          rec.started(agoMs + MINUTE),
          rec.call('call-1', 'exec_command', agoMs + 30 * SECOND),
          rec.output('call-1', agoMs + 20 * SECOND),
          rec.complete(agoMs),
        ],
        agoMs,
      );
      const detection = startDetection();
      watcher.on().ready();
      expect(states(detection)).toStrictEqual([`${KEY_A} ${state}`]);
      expect(
        heard.flatMap((change) => change.sessions?.map((s) => s.state) ?? []),
      ).toStrictEqual([state]);
    },
  );

  it(`a rollout longer than ${REPLAY_TAIL_BYTES} bytes is replayed from its tail; its session is still its first line's`, () => {
    const filler = line(
      'response_item',
      { type: 'reasoning', summary: [], encrypted_content: 'x'.repeat(1000) },
      2 * MINUTE,
    );
    const fillers = Math.ceil(REPLAY_TAIL_BYTES / 1000) + 50;
    append(
      rollout(A),
      [
        rec.meta(A, 3 * MINUTE),
        rec.started(3 * MINUTE),
        ...Array.from({ length: fillers }, () => filler),
        rec.call('call-1', 'exec_command', MINUTE),
      ],
      MINUTE,
    );
    const { emitted } = startAdapter();
    watcher.on().ready();
    const batch = batchLines(emitted[1]?.outputs ?? []);
    // The first record of the tail starts the session: no turn.start, which
    // is before the tail.
    expect(batch.slice(0, 3)).toStrictEqual([
      `${KEY_A} session.start replay`,
      `${KEY_A} session.meta "${FOLDER}" replay`,
      `${KEY_A} activity replay`,
    ]);
    expect([...new Set(batch.slice(3, -2))]).toStrictEqual([
      `${KEY_A} activity replay`,
    ]);
    expect(batch.slice(-2)).toStrictEqual([
      `${KEY_A} tool.start replay`,
      `${KEY_A} session.meta "${FOLDER}" replay`,
    ]);
    // Most of the rollout, not all of it.
    expect(batch.length).toBeGreaterThan(fillers / 2);
    expect(batch.length).toBeLessThan(fillers);
    expect(batchesFrom(emitted, 2)).toStrictEqual([['sync.ready']]);
    expect(consoleCalls().join('\n')).not.toMatch(
      /unreadable|degraded|usable start/,
    );
  });

  it('a rollout too old to replay is picked up when its thread goes on: what was there is replayed, what is new is live', () => {
    seed(A, 3 * HOUR);
    const detection = startDetection();
    watcher.on().ready();
    expect(detection.get().sessions).toStrictEqual([]);

    append(rollout(A), [rec.started()]);
    // Not watched until now: the watcher reports it as added.
    watcher.on().added(rollout(A));
    expect(heard).toStrictEqual([
      {
        sessions: [
          {
            sessionKey: KEY_A,
            source: 'codex',
            displayName: FOLDER,
            state: 'thinking',
            confidence: 'exact',
          },
        ],
      },
    ]);
  });

  it('the watcher is asked to look three folders down, and to follow recent rollouts only, by the discovery window', () => {
    const depths: number[] = [];
    const fake = watcher;
    watcher = {
      ...fake,
      watch: (watchedRoot, options, on) => {
        depths.push(options.depth);
        return fake.watch(watchedRoot, options, on);
      },
    };
    startAdapter();
    // The year, the month and the day folder.
    expect(depths).toStrictEqual([3]);
    const follow = watcher.state.follow;
    const stats = (agoMs: number, folder = false) => ({
      isFile: () => !folder,
      isDirectory: () => folder,
      mtimeMs: clock.wall() - agoMs,
    });
    expect(watcher.state.root).toBe(root);
    // A day folder is followed however old it is.
    expect(follow?.(path.dirname(rollout(A)), stats(3 * HOUR, true))).toBe(
      true,
    );
    expect(follow?.(rollout(A), stats(2 * HOUR))).toBe(true);
    expect(follow?.(rollout(A), stats(2 * HOUR + 1))).toBe(false);
    expect(follow?.(`${rollout(A)}.zst`, stats(0))).toBe(false);
    expect(
      follow?.(path.join(root, '2026', '03', 'notes.jsonl'), stats(0)),
    ).toBe(false);
  });
});

describe("a rollout's first line", () => {
  it('not complete yet: not followed, and nothing logged; followed from the change that completes it', () => {
    const { emitted } = startAdapter();
    watcher.on().ready();
    const first = JSON.stringify(rec.meta(A));
    mkdirSync(path.dirname(rollout(A)), { recursive: true });
    writeFileSync(rollout(A), first.slice(0, 20));
    watcher.on().added(rollout(A));
    appendFileSync(rollout(A), first.slice(20, 60));
    watcher.on().changed(rollout(A));
    expect(emitted).toHaveLength(2);

    appendFileSync(rollout(A), `${first.slice(60)}\n${lines([rec.started()])}`);
    watcher.on().changed(rollout(A));
    expect(batchesFrom(emitted, 2)).toStrictEqual([
      [
        `${KEY_A} session.start`,
        `${KEY_A} session.meta "${FOLDER}"`,
        `${KEY_A} activity`,
        `${KEY_A} turn.start`,
        `${KEY_A} session.meta "${FOLDER}"`,
      ],
    ]);
    expect(logged('warn')).toStrictEqual([]);
    expect(logged('error')).toStrictEqual([]);
  });

  it('complete but no usable session_meta: not followed, with one warning per rollout', () => {
    const detection = startDetection();
    watcher.on().ready();
    // No session_meta at all.
    write(rollout(A), rec.started(), rec.call('call-1'));
    write(rollout(A), rec.output('call-1'));
    write(rollout(A), rec.complete());
    expect(logged('warn')).toStrictEqual([
      "[detection] codex: a transcript's first line is not a usable start; not followed",
    ]);
    // A session_meta whose id cannot be one.
    write(rollout(B), rec.meta(B, 0, { id: 7 }), rec.started());
    write(rollout(B), rec.complete());
    expect(logged('warn')).toStrictEqual([
      "[detection] codex: a transcript's first line is not a usable start; not followed",
      "[detection] codex: a transcript's first line is not a usable start; not followed",
    ]);
    clock.advance(MINUTE);
    expect(detection.get().sessions).toStrictEqual([]);
    expect(healthOf(detection)).toBe('ok');
    expect(heard).toStrictEqual([]);
  });

  it.each([
    ['a thread Codex CLI opened for itself', { source: { internal: 'x' } }],
    ['a compaction', { source: { subagent: 'compact' } }],
    ['a guardian review', { thread_source: 'guardian_review' }],
    ['a subagent with no root session', { source: { subagent: 'review' } }],
  ])(
    'the rollout of %s shows no session, and logs nothing',
    (_label, extra) => {
      const detection = startDetection();
      watcher.on().ready();
      const before = consoleCalls();
      write(
        rollout(A),
        rec.meta(A, 0, extra),
        rec.started(),
        rec.call('call-1'),
      );
      write(rollout(A), rec.complete(0, { error: {} }));
      clock.advance(MINUTE);
      expect(detection.get().sessions).toStrictEqual([]);
      expect(heard).toStrictEqual([]);
      expect(consoleCalls()).toStrictEqual(before);
    },
  );
});

describe('subagents', () => {
  it(`its root session read first: a subagent's tool call makes that session 工作中, 要你批准 (inferred) after ${APPROVAL} ms; never a session of its own`, () => {
    const detection = running();
    write(
      rollout(SUB),
      rec.spawned(SUB, A),
      rec.started(),
      rec.call('sub-call-1'),
    );
    expect(states(detection)).toStrictEqual([`${KEY_A} working`]);
    clock.advance(APPROVAL - 1);
    expect(states(detection)).toStrictEqual([`${KEY_A} working`]);
    clock.advance(1);
    expect(states(detection)).toStrictEqual([`${KEY_A} approval (inferred)`]);
    write(rollout(SUB), rec.output('sub-call-1'));
    expect(states(detection)).toStrictEqual([`${KEY_A} thinking`]);

    // Its own turn ending closes what it left open, not the session's turn.
    write(rollout(SUB), rec.call('sub-call-2'));
    expect(states(detection)).toStrictEqual([`${KEY_A} working`]);
    write(rollout(SUB), rec.complete(0, { error: {} }));
    expect(shown(detection)).toStrictEqual([[KEY_A, FOLDER, 'thinking']]);
  });

  it('read before its root session: no session at all; once that session started, only what the subagent writes from then on counts', () => {
    const detection = startDetection();
    watcher.on().ready();
    write(rollout(SUB), rec.spawned(SUB, A), rec.call('sub-call-1'));
    clock.advance(MINUTE);
    expect(detection.get().sessions).toStrictEqual([]);
    expect(heard).toStrictEqual([]);

    write(rollout(A), rec.meta(A), rec.started());
    // The call held back is not open on the session: no guess comes of it.
    clock.advance(APPROVAL);
    expect(states(detection)).toStrictEqual([`${KEY_A} thinking`]);

    write(rollout(SUB), rec.call('sub-call-2'));
    expect(shown(detection)).toStrictEqual([[KEY_A, FOLDER, 'working']]);
  });

  it("what is held back is read all the same: the next read of the subagent's rollout goes on from there", () => {
    const { emitted } = startAdapter();
    watcher.on().ready();
    write(rollout(SUB), rec.spawned(SUB, A), rec.call('sub-call-1'));
    write(rollout(SUB), rec.call('sub-call-2'));
    expect(emitted).toHaveLength(2);

    write(rollout(A), rec.meta(A));
    write(rollout(SUB), rec.output('sub-call-1'), rec.call('sub-call-3'));
    // The subagent's turn ends: the calls it still has open are closed,
    // those it opened while held back too.
    write(rollout(SUB), rec.complete());
    expect(batchesFrom(emitted, 2)).toStrictEqual([
      [
        `${KEY_A} session.start`,
        `${KEY_A} session.meta "${FOLDER}"`,
        `${KEY_A} activity`,
        `${KEY_A} session.meta "${FOLDER}"`,
      ],
      // Each read of the subagent's rollout sends its root session's name
      // again, as a read of that session's own rollout does.
      [
        `${KEY_A} tool.end`,
        `${KEY_A} tool.start`,
        `${KEY_A} session.meta "${FOLDER}"`,
      ],
      [
        `${KEY_A} tool.end`,
        `${KEY_A} tool.end`,
        `${KEY_A} activity`,
        `${KEY_A} session.meta "${FOLDER}"`,
      ],
    ]);
  });

  it("a session that left comes back by its subagent's record with its name: the name index's, else its working folder's", () => {
    nameThread(A, 'Fixture title');
    const detection = running();
    write(rollout(B), rec.meta(B), rec.started());
    write(
      rollout(SUB),
      rec.spawned(SUB, A),
      rec.started(),
      rec.call('sub-call-1'),
    );
    write(rollout(SUB_B), rec.spawned(SUB_B, B), rec.call('sub-call-2'));
    clock.advance(EXPIRE);
    expect(detection.get().sessions).toStrictEqual([]);

    // Neither session's own rollout is written again.
    write(rollout(SUB), rec.call('sub-call-3'));
    write(rollout(SUB_B), rec.call('sub-call-4'));
    expect(shown(detection)).toStrictEqual([
      [KEY_A, 'Fixture title', 'working'],
      [KEY_B, FOLDER, 'working'],
    ]);
  });

  it.each([
    [
      'older than',
      3 * MINUTE,
      MINUTE,
      [
        [
          `${KEY_A} session.start replay`,
          `${KEY_A} session.meta "${FOLDER}" replay`,
          `${KEY_A} activity replay`,
          `${KEY_A} turn.start replay`,
          `${KEY_A} session.meta "${FOLDER}" replay`,
        ],
        [
          `${KEY_A} activity replay`,
          `${KEY_A} tool.start replay`,
          `${KEY_A} session.meta "${FOLDER}" replay`,
        ],
        ['sync.ready'],
      ],
    ],
    [
      'newer than',
      MINUTE,
      3 * MINUTE,
      [
        [
          `${KEY_A} session.start replay`,
          `${KEY_A} session.meta "${FOLDER}" replay`,
          `${KEY_A} activity replay`,
          `${KEY_A} turn.start replay`,
          `${KEY_A} session.meta "${FOLDER}" replay`,
        ],
        ['sync.ready'],
      ],
    ],
    ['too old to be replayed, unlike', 3 * HOUR, MINUTE, [['sync.ready']]],
  ])(
    "replayed at start, the root session's rollout %s the subagent's: a subagent counts only when its root session was replayed before it",
    (_label, rootAgoMs, subAgoMs, expected) => {
      append(
        rollout(A),
        [rec.meta(A, rootAgoMs), rec.started(rootAgoMs)],
        rootAgoMs,
      );
      append(
        rollout(SUB),
        [
          rec.spawned(SUB, A, subAgoMs),
          rec.call('sub-call-1', 'exec_command', subAgoMs),
        ],
        subAgoMs,
      );
      const { emitted } = startAdapter();
      watcher.on().ready();
      expect(batchesFrom(emitted, 1)).toStrictEqual(expected);
    },
  );
});

describe('names', () => {
  it("a thread named in the name index shows that name; one that is not, its working folder's", () => {
    nameThread(A, 'Fixture title');
    const detection = running();
    write(rollout(B), rec.meta(B), rec.started());
    write(rollout(A), rec.call('call-1'));
    expect(shown(detection)).toStrictEqual([
      [KEY_A, 'Fixture title', 'working'],
      [KEY_B, FOLDER, 'thinking'],
    ]);
    // Looked at again and again, unchanged: nothing more is told.
    const before = heard.length;
    clock.advance(4 * POLL);
    expect(heard).toHaveLength(before);
  });

  it('replayed at start, a session shows with its name from the name index at once', () => {
    nameThread(A, 'Fixture title');
    seed(B, 2 * MINUTE);
    seed(A, MINUTE);
    const detection = startDetection();
    watcher.on().ready();
    clock.advance(4 * POLL);
    expect(heard).toStrictEqual([
      {
        sessions: [
          {
            sessionKey: KEY_B,
            source: 'codex',
            displayName: FOLDER,
            state: 'waiting',
            confidence: 'exact',
          },
          {
            sessionKey: KEY_A,
            source: 'codex',
            displayName: 'Fixture title',
            state: 'waiting',
            confidence: 'exact',
          },
        ],
      },
    ]);
    expect(healthOf(detection)).toBe('ok');
  });

  it(`a thread renamed while its session shows: the name follows within ${POLL} ms; taken away, it is the folder's again`, () => {
    const detection = running();
    clock.advance(POLL / 2);
    nameThread(A, 'Fixture title');
    clock.advance(POLL / 2 - 1);
    expect(shown(detection)).toStrictEqual([[KEY_A, FOLDER, 'thinking']]);
    clock.advance(1);
    expect(shown(detection)).toStrictEqual([
      [KEY_A, 'Fixture title', 'thinking'],
    ]);

    nameThread(A, 'Second title');
    nameThread(B, 'Another thread');
    clock.advance(POLL);
    expect(shown(detection)).toStrictEqual([
      [KEY_A, 'Second title', 'thinking'],
    ]);

    nameThread(A, '   ');
    clock.advance(POLL);
    expect(shown(detection)).toStrictEqual([[KEY_A, FOLDER, 'thinking']]);
    // One change of the sessions per name, and none since.
    clock.advance(4 * POLL);
    expect(
      heard.flatMap(
        (change) => change.sessions?.map((s) => s.displayName) ?? [],
      ),
    ).toStrictEqual([FOLDER, 'Fixture title', 'Second title', FOLDER]);
  });

  it('a new name changes nothing but the name: the state goes on as it was due', () => {
    const detection = running();
    write(rollout(A), rec.complete());
    clock.advance(4 * MINUTE);
    expect(shown(detection)).toStrictEqual([[KEY_A, FOLDER, 'waiting']]);
    nameThread(A, 'Fixture title');
    clock.advance(POLL);
    expect(shown(detection)).toStrictEqual([
      [KEY_A, 'Fixture title', 'waiting'],
    ]);
    // 休息中 comes 5 minutes after the turn ended, not after the rename.
    clock.advance(IDLE - 4 * MINUTE - POLL - 1);
    expect(shown(detection)).toStrictEqual([
      [KEY_A, 'Fixture title', 'waiting'],
    ]);
    clock.advance(1);
    expect(shown(detection)).toStrictEqual([[KEY_A, 'Fixture title', 'idle']]);

    // Nor does it hold back a guess: a tool call open for 8 s when renamed.
    write(rollout(A), rec.started(), rec.call('call-1'));
    clock.advance(APPROVAL - POLL);
    nameThread(A, 'Second title');
    clock.advance(POLL - 1);
    expect(states(detection)).toStrictEqual([`${KEY_A} working`]);
    clock.advance(1);
    expect(shown(detection)).toStrictEqual([
      [KEY_A, 'Second title', 'approval'],
    ]);
  });

  /** The last look at the name index early enough before a session expires. */
  const lastSending = Math.ceil((EXPIRE - MARGIN) / POLL) * POLL - POLL;

  it(`a session less than ${MARGIN} ms from expiring is not sent a new name; once it has left, a rename does not bring it back`, () => {
    const detection = running();
    write(rollout(A), rec.complete());
    // The session's last record is as old as the adapter's start, so each
    // look at the index comes a multiple of POLL after it.
    clock.advance(lastSending - POLL);
    nameThread(A, 'Fixture title');
    clock.advance(POLL);
    expect(shown(detection)).toStrictEqual([[KEY_A, 'Fixture title', 'idle']]);

    nameThread(A, 'Second title');
    clock.advance(POLL);
    expect(lastSending + POLL).toBe(EXPIRE - MARGIN);
    expect(shown(detection)).toStrictEqual([[KEY_A, 'Fixture title', 'idle']]);
    clock.advance(MARGIN - 1);
    expect(shown(detection)).toStrictEqual([[KEY_A, 'Fixture title', 'idle']]);

    clock.advance(1);
    expect(detection.get().sessions).toStrictEqual([]);
    nameThread(A, 'Third title');
    clock.advance(10 * POLL);
    expect(detection.get().sessions).toStrictEqual([]);
    expect(heard.at(-1)).toStrictEqual({ sessions: [] });
  });

  it("a name that came too late to be sent goes out with the session's next record", () => {
    const detection = running();
    write(rollout(A), rec.complete());
    clock.advance(lastSending);
    nameThread(A, 'Fixture title');
    clock.advance(POLL);
    expect(shown(detection)).toStrictEqual([[KEY_A, FOLDER, 'idle']]);

    write(rollout(A), rec.started());
    expect(shown(detection)).toStrictEqual([
      [KEY_A, 'Fixture title', 'thinking'],
    ]);
  });

  it('with a name index the adapter keeps one timer for it; without one it sets none, and every name is the folder name', () => {
    nameThread(A, 'Fixture title');

    const withIndex = startAdapter();
    expect(clock.pendingCount()).toBe(1);
    clock.advance(10 * POLL);
    expect(clock.pendingCount()).toBe(1);
    // A look that has nothing to send emits nothing.
    expect(withIndex.emitted).toStrictEqual([{ outputs: [], health: 'ok' }]);
    withIndex.adapter.stop();
    expect(clock.pendingCount()).toBe(0);

    watcher = fakeWatcher();
    const { emitted } = startAdapter({ noIndex: true });
    expect(clock.pendingCount()).toBe(0);
    watcher.on().ready();
    append(rollout(A), [rec.meta(A)]);
    watcher.on().added(rollout(A));
    clock.advance(10 * POLL);
    expect(clock.pendingCount()).toBe(0);
    expect(batchesFrom(emitted, 2)).toStrictEqual([
      [
        `${KEY_A} session.start`,
        `${KEY_A} session.meta "${FOLDER}"`,
        `${KEY_A} activity`,
        `${KEY_A} session.meta "${FOLDER}"`,
      ],
    ]);
    // Only the adapter with the index said anything about it.
    expect(indexLines()).toStrictEqual([
      '[detection] codex: reading the name index',
    ]);
  });
});

describe('health', () => {
  it(`lines that are no records are skipped; ${BAD_LINE_STREAK_DEGRADED} in a row make the health degraded, and the next record makes it ok again`, () => {
    const detection = running();
    appendFileSync(
      rollout(A),
      'not json\n'.repeat(BAD_LINE_STREAK_DEGRADED - 1),
    );
    write(rollout(A), rec.call('call-1'));
    expect(healthOf(detection)).toBe('ok');
    expect(states(detection)).toStrictEqual([`${KEY_A} working`]);

    appendFileSync(
      rollout(A),
      '{"broken"\n[1,2]\n'.repeat(BAD_LINE_STREAK_DEGRADED / 2),
    );
    watcher.on().changed(rollout(A));
    expect(healthOf(detection)).toBe('degraded');
    expect(states(detection)).toStrictEqual([`${KEY_A} working`]);
    expect(logged('warn')).toStrictEqual([
      `[detection] codex: ${BAD_LINE_STREAK_DEGRADED} unreadable lines in a row; health degraded`,
    ]);

    write(rollout(A), rec.output('call-1'));
    expect(healthOf(detection)).toBe('ok');
    expect(states(detection)).toStrictEqual([`${KEY_A} thinking`]);
    expect(logged('info').at(-1)).toBe(
      '[detection] codex: read a record again after the unreadable lines',
    );
    expect(heard.flatMap((change) => change.adapters ?? [])).toStrictEqual([
      { source: 'codex', health: 'degraded' },
      { source: 'codex', health: 'ok' },
    ]);
  });

  it('no sessions folder: health missing and sync.ready at once; nothing is watched', () => {
    rmSync(root, { recursive: true });
    const { emitted } = startAdapter();
    expect(emitted).toStrictEqual([
      { outputs: [{ type: 'sync.ready', source: 'codex' }], health: 'missing' },
    ]);
    expect(watcher.state.started).toBe(0);
    expect(logged('warn')).toStrictEqual([
      '[detection] codex: no sessions folder; health missing, checking for it again later',
    ]);
  });

  it(`a sessions folder that appears is found within ${RECORDS_FOLDER_RECHECK_MS} ms: health ok, and what is in it is replayed`, () => {
    rmSync(root, { recursive: true });
    const detection = startDetection();
    expect(detection.get()).toStrictEqual({
      sessions: [],
      adapters: [{ source: 'codex', health: 'missing' }],
    });

    nameThread(A, 'Fixture title');
    append(rollout(A), [rec.meta(A, MINUTE), rec.started(MINUTE)], MINUTE);
    clock.advance(RECORDS_FOLDER_RECHECK_MS - 1);
    expect(healthOf(detection)).toBe('missing');
    expect(watcher.state.started).toBe(0);
    clock.advance(1);
    expect(healthOf(detection)).toBe('ok');
    expect(detection.get().sessions).toStrictEqual([]);

    watcher.on().ready();
    expect(detection.get()).toStrictEqual({
      sessions: [
        {
          sessionKey: KEY_A,
          source: 'codex',
          displayName: 'Fixture title',
          state: 'thinking',
          confidence: 'exact',
        },
      ],
      adapters: [{ source: 'codex', health: 'ok' }],
    });
    expect(logged('info').slice(-2)).toStrictEqual([
      '[detection] codex: the sessions folder is there again; watching it',
      '[detection] codex: replayed 1 transcripts modified within the discovery window (1 rollouts; 1 transcripts in all)',
    ]);
  });

  it('the sessions folder goes away and comes back: the sessions read before are forgotten, so a subagent waits until its root session is read again', () => {
    const { emitted } = startAdapter();
    watcher.on().ready();
    append(rollout(A), [rec.meta(A), rec.started()]);
    watcher.on().added(rollout(A));
    // Session A's own rollout drops out of the discovery window: it is not
    // replayed again.
    const old = new Date(clock.wall() - 3 * HOUR);
    utimesSync(rollout(A), old, old);
    append(rollout(SUB), [rec.spawned(SUB, A), rec.call('sub-call-1')]);

    watcher.on().folderRemoved(root);
    expect(emitted.at(-1)).toStrictEqual({ outputs: [], health: 'missing' });
    clock.advance(RECORDS_FOLDER_RECHECK_MS);
    expect(emitted.at(-1)).toStrictEqual({ outputs: [], health: 'ok' });
    const before = emitted.length;
    watcher.on().ready();
    expect(logged('info')).toContain(
      '[detection] codex: replayed 1 transcripts modified within the discovery window (1 rollouts; 2 transcripts in all)',
    );
    append(rollout(SUB), [rec.call('sub-call-2')]);
    watcher.on().changed(rollout(SUB));
    expect(emitted).toHaveLength(before);

    // Session A goes on: its rollout is read again, and its subagent counts.
    append(rollout(A), [rec.prompt()]);
    watcher.on().added(rollout(A));
    append(rollout(SUB), [rec.output('sub-call-1')]);
    watcher.on().changed(rollout(SUB));
    expect(batchesFrom(emitted, before)).toStrictEqual([
      [
        `${KEY_A} session.start replay`,
        `${KEY_A} session.meta "${FOLDER}" replay`,
        `${KEY_A} activity replay`,
        `${KEY_A} turn.start replay`,
        `${KEY_A} activity`,
        `${KEY_A} session.meta "${FOLDER}"`,
      ],
      [`${KEY_A} tool.end`, `${KEY_A} session.meta "${FOLDER}"`],
    ]);
  });
});

describe('a name index that fails', () => {
  it('no name index is no failure: said once, and again when one that was there is gone', () => {
    const detection = running();
    clock.advance(4 * POLL);
    expect(indexLines()).toStrictEqual([
      "[detection] codex: no name index; names are the working folders'",
    ]);

    nameThread(A, 'Fixture title');
    clock.advance(4 * POLL);
    expect(shown(detection)).toStrictEqual([
      [KEY_A, 'Fixture title', 'thinking'],
    ]);

    rmSync(indexFile);
    clock.advance(4 * POLL);
    expect(shown(detection)).toStrictEqual([[KEY_A, FOLDER, 'thinking']]);
    expect(
      logged('info').filter((entry) => entry.includes('name index')),
    ).toStrictEqual([
      "[detection] codex: no name index; names are the working folders'",
      '[detection] codex: reading the name index',
      "[detection] codex: no name index; names are the working folders'",
    ]);
    expect(logged('warn')).toStrictEqual([]);
    expect(logged('error')).toStrictEqual([]);
    expect(healthOf(detection)).toBe('ok');
  });

  it('it cannot be read: one warning with the error code only, the health as it was and the names read before kept; read again once it can be', () => {
    let denied = false;
    const fs = {
      ...nodeFs,
      statSync: (file: string) => {
        if (denied && file === indexFile) {
          throw failure('EACCES', file);
        }
        return nodeFs.statSync(file);
      },
    } as TranscriptFs;
    nameThread(A, 'Fixture title');
    const detection = running({ fs });
    expect(shown(detection)).toStrictEqual([
      [KEY_A, 'Fixture title', 'thinking'],
    ]);

    denied = true;
    nameThread(A, 'Second title');
    clock.advance(4 * POLL);
    // Not the folder's name: the one read before, also for a record read
    // meanwhile.
    write(rollout(A), rec.call('call-1'));
    expect(shown(detection)).toStrictEqual([
      [KEY_A, 'Fixture title', 'working'],
    ]);
    expect(logged('warn')).toStrictEqual([
      '[detection] codex: the name index cannot be read (EACCES); keeping the names read before',
    ]);
    expect(healthOf(detection)).toBe('ok');
    expect(heard.flatMap((change) => change.adapters ?? [])).toStrictEqual([]);

    denied = false;
    clock.advance(POLL);
    expect(shown(detection)).toStrictEqual([
      [KEY_A, 'Second title', 'working'],
    ]);
    expect(indexLines()).toStrictEqual([
      '[detection] codex: reading the name index',
      '[detection] codex: reading the name index',
      '[detection] codex: the name index cannot be read (EACCES); keeping the names read before',
    ]);
    expect(logged('error')).toStrictEqual([]);
  });

  it.each([
    ['the timings', 'timings'],
    ['emitting', 'emit'],
  ] as const)(
    'a look at it that throws (%s): logged by its error code, and the next look is as usual',
    (_label, where) => {
      let failing = false;
      const { emitted, context } = recording();
      const fail = (): void => {
        if (failing) {
          throw failure('EFAKE', indexFile);
        }
      };
      createAdapter().start({
        ...context,
        timings: () => {
          if (where === 'timings') {
            fail();
          }
          return context.timings();
        },
        emit: (outputs, health) => {
          if (where === 'emit') {
            fail();
          }
          context.emit(outputs, health);
        },
      });
      watcher.on().ready();
      write(rollout(A), rec.meta(A), rec.started());
      const before = emitted.length;

      failing = true;
      nameThread(A, 'Fixture title');
      clock.advance(POLL);
      expect(logged('error')).toStrictEqual([
        '[detection] codex: a name index read failed (EFAKE)',
      ]);
      expect(emitted).toHaveLength(before);
      // Its timer is set again.
      expect(clock.pendingCount()).toBe(1);

      failing = false;
      nameThread(A, 'Second title');
      clock.advance(POLL);
      expect(emitted.slice(before)).toStrictEqual([
        {
          outputs: [
            {
              type: 'session.meta',
              source: 'codex',
              sessionKey: KEY_A,
              ts: clock.wall(),
              via: 'log',
              confidence: 'exact',
              displayName: 'Second title',
            },
          ],
        },
      ]);
      expect(logged('error')).toHaveLength(1);
    },
  );

  it('thrown before the name was handed on, it is sent at the next look', () => {
    let failing = false;
    const { emitted, context } = recording();
    createAdapter().start({
      ...context,
      timings: () => {
        if (failing) {
          throw failure('EFAKE', indexFile);
        }
        return context.timings();
      },
    });
    watcher.on().ready();
    write(rollout(A), rec.meta(A), rec.started());
    const before = emitted.length;

    failing = true;
    nameThread(A, 'Fixture title');
    clock.advance(POLL);
    expect(emitted).toHaveLength(before);

    // The index did not change since: the name was read, not yet sent.
    failing = false;
    clock.advance(POLL);
    expect(batchesFrom(emitted, before)).toStrictEqual([
      [`${KEY_A} session.meta "Fixture title"`],
    ]);
  });

  it('a first look that throws does not keep the adapter from starting', () => {
    let calls = 0;
    const { emitted, context } = recording();
    createAdapter().start({
      ...context,
      timings: () => {
        calls += 1;
        if (calls === 1) {
          throw failure('EFAKE', indexFile);
        }
        return context.timings();
      },
    });
    expect(logged('error')).toStrictEqual([
      '[detection] codex: a name index read failed (EFAKE)',
    ]);
    expect(emitted).toStrictEqual([{ outputs: [], health: 'ok' }]);
    expect(clock.pendingCount()).toBe(1);

    watcher.on().ready();
    nameThread(A, 'Fixture title');
    clock.advance(POLL);
    write(rollout(A), rec.meta(A));
    expect(batchesFrom(emitted, 2)).toStrictEqual([
      [
        `${KEY_A} session.start`,
        `${KEY_A} session.meta "Fixture title"`,
        `${KEY_A} activity`,
        `${KEY_A} session.meta "Fixture title"`,
      ],
    ]);
  });
});

describe('stop()', () => {
  it('afterwards: no look at the name index, no emit and no timer', () => {
    const looks: string[] = [];
    const fs = {
      ...nodeFs,
      statSync: (file: string) => {
        looks.push(path.relative(tmp, file));
        return nodeFs.statSync(file);
      },
    } as TranscriptFs;
    const { adapter, emitted } = startAdapter({ fs });
    watcher.on().ready();
    write(rollout(A), rec.meta(A), rec.started());
    clock.advance(POLL);
    expect(looks.filter((file) => file === 'session_index.jsonl')).toHaveLength(
      2,
    );
    // A trailing read of the rollout would be waiting, and the next look.
    write(rollout(A), rec.call('call-1'));
    expect(clock.pendingCount()).toBe(2);

    adapter.stop();
    expect(clock.pendingCount()).toBe(0);
    expect(watcher.state.closed).toBe(1);
    const before = { emitted: emitted.length, looks: looks.length };
    nameThread(A, 'Fixture title');
    append(rollout(A), [rec.output('call-1')]);
    watcher.on().changed(rollout(A));
    clock.advance(10 * POLL);
    expect(emitted).toHaveLength(before.emitted);
    expect(looks).toHaveLength(before.looks);
    expect(clock.pendingCount()).toBe(0);
    expect(logged('info').at(-1)).toBe('[detection] codex: stopped');
    expect(logged('error')).toStrictEqual([]);
  });

  it('detection stopping stops it: nothing is told any more, and no timer is left', () => {
    const detection = running();
    nameThread(A, 'Fixture title');
    detection.stop();
    expect(clock.pendingCount()).toBe(0);
    const before = heard.length;
    clock.advance(10 * POLL);
    write(rollout(A), rec.complete());
    clock.advance(HOUR);
    expect(heard).toHaveLength(before);
    expect(clock.pendingCount()).toBe(0);
  });

  it('called from inside the emit of a name: the timer is not set again', () => {
    const { emitted, context } = recording();
    const adapter = createAdapter();
    adapter.start({
      ...context,
      emit: (outputs, health) => {
        context.emit(outputs, health);
        if (
          batchLines(outputs).includes(`${KEY_A} session.meta "Fixture title"`)
        ) {
          adapter.stop();
        }
      },
    });
    watcher.on().ready();
    write(rollout(A), rec.meta(A), rec.started());
    nameThread(A, 'Fixture title');
    clock.advance(POLL);
    expect(batchLines(emitted.at(-1)?.outputs ?? [])).toStrictEqual([
      `${KEY_A} session.meta "Fixture title"`,
    ]);
    expect(clock.pendingCount()).toBe(0);

    const before = emitted.length;
    nameThread(A, 'Second title');
    clock.advance(10 * POLL);
    expect(emitted).toHaveLength(before);
    expect(clock.pendingCount()).toBe(0);
  });

  it('called from inside its first emit: nothing more, and no timer', () => {
    const { emitted, context } = recording();
    const adapter = createAdapter();
    adapter.start({
      ...context,
      emit: (outputs, health) => {
        context.emit(outputs, health);
        adapter.stop();
      },
    });
    expect(emitted).toStrictEqual([{ outputs: [], health: 'ok' }]);
    expect(clock.pendingCount()).toBe(0);
    nameThread(A, 'Fixture title');
    clock.advance(10 * POLL);
    expect(emitted).toHaveLength(1);
    expect(clock.pendingCount()).toBe(0);
  });
});

describe('what is read, emitted and logged', () => {
  it('opens only rollouts and the name index, to read, and leaves every file as it was', () => {
    nameThread(A, 'Fixture title');
    seed(A, MINUTE);
    const day = path.dirname(rollout(A));
    // None of these is ever to be opened.
    const others = [
      `${rollout(B)}.zst`,
      path.join(day, 'notes.jsonl'),
      path.join(path.dirname(day), path.basename(rollout(B))),
      path.join(day, 'deeper', path.basename(rollout(B))),
      path.join(root, 'archived', '03', '01', path.basename(rollout(B))),
      `${indexFile}.lock`,
      path.join(tmp, 'history.jsonl'),
      path.join(tmp, 'config.toml'),
      path.join(tmp, 'archived_sessions', path.basename(rollout(B))),
    ];
    for (const other of others) {
      mkdirSync(path.dirname(other), { recursive: true });
      writeFileSync(other, lines([rec.meta(B), rec.started()]));
    }
    const untouched = fingerprintFiles(tmp);

    const opened: string[] = [];
    const fs = {
      ...nodeFs,
      openSync: (file: string, flags: 'r') => {
        opened.push(`${path.relative(tmp, file)} ${flags}`);
        return nodeFs.openSync(file, flags);
      },
    } as TranscriptFs;
    const { adapter, emitted } = startAdapter({ fs });
    watcher.on().ready();
    for (const other of others) {
      watcher.on().added(other);
      watcher.on().changed(other);
    }
    watcher.on().changed(rollout(A));
    clock.advance(4 * POLL);
    adapter.stop();

    expect(fingerprintFiles(tmp)).toStrictEqual(untouched);
    expect([...new Set(opened)].sort()).toStrictEqual(
      [
        `${path.relative(tmp, indexFile)} r`,
        `${path.relative(tmp, rollout(A))} r`,
      ].sort(),
    );
    // Only session A was read.
    expect(
      new Set(
        emitted.flatMap((batch) =>
          batch.outputs.map((output) =>
            output.type === 'sync.ready' ? output.type : output.sessionKey,
          ),
        ),
      ),
    ).toStrictEqual(new Set([KEY_A, 'sync.ready']));
  });

  it('every emitted event passes the shared schema', () => {
    nameThread(A, 'Fixture title');
    seed(B, MINUTE);
    const { emitted } = startAdapter();
    watcher.on().ready();
    write(
      rollout(A),
      rec.meta(A),
      rec.prompt(),
      rec.started(),
      rec.call('call-1'),
      rec.output('call-1'),
      rec.call('call-2', 'request_user_input'),
      rec.complete(0, { error: { message: 'x' } }),
      rec.aborted(),
    );
    write(
      rollout(SUB),
      rec.spawned(SUB, A),
      rec.call('sub-call-1'),
      rec.complete(),
    );
    nameThread(A, 'Second title');
    clock.advance(POLL);
    nameThread(A, '');
    clock.advance(POLL);

    const outputs = emitted.flatMap((batch) => batch.outputs);
    expect(new Set(outputs.map((output) => output.type))).toStrictEqual(
      new Set([
        'sync.ready',
        'session.start',
        'session.meta',
        'activity',
        'turn.start',
        'tool.start',
        'tool.end',
        'error',
        'turn.end',
      ]),
    );
    for (const output of outputs) {
      if (output.type !== 'sync.ready') {
        expect(detectionEventSchema.safeParse(output).success).toBe(true);
      }
    }
    // The names sent on their own, by the looks at the index.
    expect(batchesFrom(emitted, -2)).toStrictEqual([
      [`${KEY_A} session.meta "Second title"`],
      [`${KEY_A} session.meta "${FOLDER}"`],
    ]);
  });

  it('the log gets no path, no id, no name and no record content', () => {
    let denied = false;
    const fs = {
      ...nodeFs,
      statSync: (file: string) => {
        if (denied && file === indexFile) {
          throw failure('EACCES', file);
        }
        return nodeFs.statSync(file);
      },
    } as TranscriptFs;
    nameThread(A, 'Fixture title');
    seed(B, MINUTE);
    const detection = running({ fs });
    write(rollout(A), rec.call('call-1'), rec.complete(0, { error: {} }));
    write(rollout(SUB), rec.spawned(SUB, A), rec.call('sub-call-1'));
    // A first line that is no start, and lines that are no records.
    write(rollout(A, '02'), rec.started());
    appendFileSync(
      rollout(A),
      'secret text\n'.repeat(BAD_LINE_STREAK_DEGRADED),
    );
    watcher.on().changed(rollout(A));
    denied = true;
    nameThread(A, 'Second title');
    clock.advance(POLL);
    denied = false;
    clock.advance(POLL);
    rmSync(indexFile);
    clock.advance(POLL);
    watcher.on().folderRemoved(root);
    detection.stop();

    const all = consoleCalls();
    const prefix = '[detection] codex: ';
    // What was to be logged was: the test does not pass on silence.
    expect(
      all
        .filter((entry) => entry.startsWith(prefix))
        .map((entry) => entry.slice(prefix.length)),
    ).toStrictEqual([
      'reading the name index',
      'started; watching the sessions folder',
      'replayed 1 transcripts modified within the discovery window (1 rollouts; 1 transcripts in all); sync.ready',
      'reading the name index',
      "no name index; names are the working folders'",
      'stopped',
      "a transcript's first line is not a usable start; not followed",
      `${BAD_LINE_STREAK_DEGRADED} unreadable lines in a row; health degraded`,
      'the name index cannot be read (EACCES); keeping the names read before',
      'the sessions folder went away; health missing',
    ]);
    const text = all.join('\n');
    for (const secret of [
      tmp,
      'session_index',
      'rollout-',
      A,
      B,
      SUB,
      'aaaaaaaa',
      FOLDER,
      'workspace',
      'Fixture',
      'Second title',
      'exec_command',
      'call-1',
      'secret',
    ]) {
      expect(text).not.toContain(secret);
    }
  });
});
