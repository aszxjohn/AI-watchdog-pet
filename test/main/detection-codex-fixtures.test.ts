/**
 * The Codex CLI fixtures, the script that makes them, and the adapter's
 * read-only promise (Story 2.5).
 *
 * The fixtures are synthetic. No real Codex CLI rollout was at hand, so
 * their input was written by hand after what Codex CLI 0.180.0 writes, as
 * read from its source, and passed through scripts/deidentify-codex.mjs
 * (test/fixtures/codex/README.md). The records made up here are no real
 * ones either, and nothing here touches the real ~/.codex.
 *
 * - the fixtures hold only what the de-identification allowlist keeps, no
 *   home-folder path, and the two turns they are for;
 * - the de-identification script drops or replaces everything else, and
 *   writes nothing when anything is out of order;
 * - the fixtures through the adapter and main/detection: every event the
 *   adapter emits for them and the one session shown, replayed at start;
 *   and the states shown when they are written at their own pace;
 * - the whole adapter, real watcher included, run over a copy of the
 *   fixtures, leaves every file exactly as it was, and opens only the
 *   rollout and the name index, to read; after the sync it reads an append
 *   and a rollout in a day folder made since, and still only reads.
 */
import nodeFs, {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CODEX_CODES,
  CODEX_NAMESPACES,
  CODEX_TOOLS,
  createRenumbering,
  deidentifyIndexRecord,
  deidentifyRecord,
  FIXTURE_CWD,
  FIXTURE_ORIGIN,
  FIXTURE_TITLE,
  FIXTURE_TOOL,
  FIXTURE_VALUE,
  fixtureProblems,
  fixtureThreadId,
} from '../../scripts/deidentify-codex.mjs';
import type {
  AdapterContext,
  DetectionAdapter,
} from '../../src/main/detection/adapter';
import { createCodexAdapter } from '../../src/main/detection/adapters/codex/codex';
import { startRollout } from '../../src/main/detection/adapters/codex/translate';
import type { TranscriptFs } from '../../src/main/detection/adapters/jsonl/read';
import {
  createDetection,
  type Detection,
} from '../../src/main/detection/detection';
import { CODEX_NAME_INDEX_POLL_MS } from '../../src/shared/constants';
import type {
  AdapterOutput,
  SessionKey,
} from '../../src/shared/detection-events';
import { SETTINGS_DEFAULTS } from '../../src/shared/settings';
import {
  type AdapterHealth,
  SOURCE_CAPABILITIES,
} from '../../src/shared/sources';
import { fakeClock, type FakeClock, WALL_START } from '../helpers/fake-clock';
import { fakeSettings } from '../helpers/fake-settings';
import {
  arrives,
  diagnose,
  fakeWatcher,
  filesUnder,
  fingerprintFiles,
  REAL_WATCH_TEST_MS,
  REAL_WATCH_WAIT_MS,
  startReal,
  stopReal,
} from '../helpers/jsonl-adapter';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, '../fixtures/codex');
const SCRIPT = path.join(HERE, '../../scripts/deidentify-codex.mjs');

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const POLL = CODEX_NAME_INDEX_POLL_MS;
const {
  approvalInferMs: APPROVAL,
  doneMs: DONE,
  idleMs: IDLE,
} = SETTINGS_DEFAULTS;

/** The fixture thread, and the next one the script would number. */
const THREAD = '00000000-0000-4000-8000-000000000001';
const THREAD_2 = '00000000-0000-4000-8000-000000000002';
const KEY: SessionKey = `codex:${THREAD}`;
const KEY_2: SessionKey = `codex:${THREAD_2}`;
/** The fixture thread's name in the name index, and its working folder's. */
const NAME = '範例標題';
const FOLDER = 'fixture-project';
/** What a kept `session_meta` of a thread started from the terminal says. */
const CLI = {
  cwd: '/workspace/fixture-project',
  originator: 'codex_cli_rs',
  cli_version: '0.180.0',
  source: 'cli',
  thread_source: 'user',
};
/** The fixture files, below the fixtures folder (laid out as `~/.codex`). */
const INDEX = 'session_index.jsonl';
const ROLLOUT = path.join(
  'sessions',
  '2026',
  '01',
  '01',
  `rollout-2026-01-01T00-00-00-${THREAD}.jsonl`,
);
/** When the fixtures' times start, epoch ms. */
const ORIGIN = Date.parse('2026-01-01T00:00:00.000Z');
/** When the fixture rollout's last record was written, ms after ORIGIN. */
const LAST_MS = 46_510;
/** When the fixture thread was renamed, ms after ORIGIN. */
const RENAMED_MS = 55_000;

const HOME_PATH = /\/Users\/|\/home\/|[A-Za-z]:(\\\\|\\|\/)Users/i;

type Rec = Record<string, unknown>;

/** The lines of `file`. */
const linesOf = (file: string): string[] =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line !== '');

/** The records on the lines of `file`. */
const recordsOf = (file: string): Rec[] =>
  linesOf(file).map((line) => JSON.parse(line) as Rec);

/** `records` as JSON Lines. */
const jsonl = (records: readonly unknown[]): string =>
  records.map((record) => `${JSON.stringify(record)}\n`).join('');

/** The time `ms` after `base` (epoch ms), as Codex CLI writes one. */
const iso = (base: number, ms: number): string =>
  new Date(base + ms).toISOString();

/** When `record` was written, ms after ORIGIN. */
const msOf = (record: Rec): number =>
  Date.parse(String(record.timestamp)) - ORIGIN;

/** A line of a fixture's rollout: written `ms` after ORIGIN. */
const kept = (ms: number, type: string, payload: Rec) => ({
  timestamp: iso(ORIGIN, ms),
  type,
  payload,
});
const keptItem = (ms: number, payload: Rec) =>
  kept(ms, 'response_item', payload);
const keptEvent = (ms: number, payload: Rec) => kept(ms, 'event_msg', payload);

/** An event of a rollout's record, for session `sessionKey`, dated `ts`. */
const eventOf = (
  sessionKey: SessionKey,
  ts: number,
  type: string,
  more: Rec = {},
) => ({
  type,
  source: 'codex',
  sessionKey,
  ts,
  via: 'log',
  confidence: 'exact',
  ...more,
});

/**
 * The fixture rollout as the adapter replays it: every event, in order,
 * each dated by its record (ms after ORIGIN here). A `session.meta` carries
 * the name the name index has for the thread, not its working folder's.
 */
const REPLAYED_ROWS: readonly (readonly [number, string, Rec?])[] = [
  // session_meta: the first record starts the session and names it.
  [12, 'session.start'],
  [12, 'session.meta', { displayName: NAME }],
  [12, 'activity'],
  // turn_context, task_started, the user's message, reasoning.
  [15, 'activity'],
  [17, 'turn.start'],
  [20, 'activity'],
  [2340, 'activity'],
  // exec_command and its output; apply_patch and its output.
  [2880, 'tool.start', { toolCallId: 'call_1', toolName: 'exec_command' }],
  [3905, 'tool.end', { toolCallId: 'call_1' }],
  [6410, 'tool.start', { toolCallId: 'call_2', toolName: 'apply_patch' }],
  [6455, 'tool.end', { toolCallId: 'call_2' }],
  // The assistant's message, token_count, task_complete.
  [8120, 'activity'],
  [8130, 'activity'],
  [8135, 'turn.end'],
  // The second turn: its exec_command's output comes 15 s after the call.
  [28_500, 'turn.start'],
  [28_503, 'activity'],
  [30_250, 'tool.start', { toolCallId: 'call_3', toolName: 'exec_command' }],
  [45_250, 'tool.end', { toolCallId: 'call_3' }],
  [46_500, 'activity'],
  [46_510, 'turn.end'],
  // The name again, after a read that gave events.
  [LAST_MS, 'session.meta', { displayName: NAME }],
];
const REPLAYED = REPLAYED_ROWS.map(([ms, type, more]) =>
  eventOf(KEY, ORIGIN + ms, type, { ...more, replay: true }),
);
const SYNC_READY = { type: 'sync.ready', source: 'codex' };

/** A batch an adapter emitted. */
interface Emitted {
  outputs: AdapterOutput[];
  health?: AdapterHealth;
}

/** `adapter`, with every batch it emits also kept in `emitted`. */
function tapped(
  adapter: DetectionAdapter,
  emitted: Emitted[],
): DetectionAdapter {
  return {
    source: adapter.source,
    start(context) {
      adapter.start({
        ...context,
        emit(outputs, health) {
          emitted.push(
            health === undefined
              ? { outputs: [...outputs] }
              : { outputs: [...outputs], health },
          );
          context.emit(outputs, health);
        },
      });
    },
    stop() {
      adapter.stop();
    },
  };
}

/**
 * Copies the fixtures into `dir`, laid out as `~/.codex`: the sessions
 * folder and the name index.
 */
function copyFixtures(dir: string): void {
  cpSync(path.join(FIXTURES, 'sessions'), path.join(dir, 'sessions'), {
    recursive: true,
  });
  cpSync(path.join(FIXTURES, INDEX), path.join(dir, INDEX));
}

function silenceConsole(): void {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
}

describe('the fixtures', () => {
  const files = filesUnder(FIXTURES);
  const rollout = () => recordsOf(path.join(FIXTURES, ROLLOUT));

  it('are one rollout in its day folder, the name index, and the note that says they are synthetic', () => {
    expect(files).toStrictEqual(['README.md', INDEX, ROLLOUT]);
    expect(readFileSync(path.join(FIXTURES, 'README.md'), 'utf8')).toContain(
      'These records are synthetic, not real.',
    );
  });

  it.each(files)('%s: no home-folder path anywhere', (file) => {
    const text = readFileSync(path.join(FIXTURES, file), 'utf8');
    expect(text).not.toMatch(HOME_PATH);
  });

  it.each([
    [ROLLOUT, 'rollout', 18],
    [INDEX, 'index', 1],
  ] as const)(
    '%s: every line keeps only what the allowlist keeps',
    (file, kind, count) => {
      const text = readFileSync(path.join(FIXTURES, file), 'utf8');
      // One record a line, every line ended.
      expect(text.endsWith('\n')).toBe(true);
      const lines = text.slice(0, -1).split('\n');
      expect(lines.length).toBe(count);
      for (const line of lines) {
        expect(fixtureProblems(JSON.parse(line), kind)).toStrictEqual([]);
      }
    },
  );

  it('are as the script writes them: passed through it again, they come out the same', () => {
    const renumber = createRenumbering(ORIGIN);
    expect(
      jsonl(rollout().map((record) => deidentifyRecord(record, renumber))),
    ).toBe(readFileSync(path.join(FIXTURES, ROLLOUT), 'utf8'));
    expect(
      jsonl(
        recordsOf(path.join(FIXTURES, INDEX)).map((record) =>
          deidentifyIndexRecord(record, renumber),
        ),
      ),
    ).toBe(readFileSync(path.join(FIXTURES, INDEX), 'utf8'));
  });

  it('the rollout is one thread started from the terminal: a plain turn, then a turn with one command', () => {
    const call = (ms: number, type: string, name: string, more: Rec) =>
      keptItem(ms, { type, ...more, name });
    expect(rollout()).toStrictEqual([
      kept(12, 'session_meta', {
        id: THREAD,
        session_id: THREAD,
        timestamp: '2026-01-01T00:00:00.000Z',
        ...CLI,
      }),
      kept(15, 'turn_context', {}),
      keptEvent(17, { type: 'task_started', turn_id: 'turn_1' }),
      keptItem(20, { type: 'message', role: 'user' }),
      keptItem(2340, { type: 'reasoning' }),
      call(2880, 'function_call', 'exec_command', { call_id: 'call_1' }),
      keptItem(3905, { type: 'function_call_output', call_id: 'call_1' }),
      call(6410, 'custom_tool_call', 'apply_patch', {
        status: 'completed',
        call_id: 'call_2',
      }),
      keptItem(6455, { type: 'custom_tool_call_output', call_id: 'call_2' }),
      keptItem(8120, { type: 'message', role: 'assistant' }),
      keptEvent(8130, { type: 'token_count' }),
      keptEvent(8135, { type: 'task_complete', turn_id: 'turn_1' }),
      keptEvent(28_500, { type: 'task_started', turn_id: 'turn_2' }),
      keptItem(28_503, { type: 'message', role: 'user' }),
      call(30_250, 'function_call', 'exec_command', { call_id: 'call_3' }),
      keptItem(45_250, { type: 'function_call_output', call_id: 'call_3' }),
      keptItem(46_500, { type: 'message', role: 'assistant' }),
      keptEvent(LAST_MS, { type: 'task_complete', turn_id: 'turn_2' }),
    ]);
  });

  it(`every tool call has its output: the first two well within approvalInferMs (${APPROVAL} ms), the third 15 s after its call`, () => {
    /** Per `call_id`: when its call and its output were written. */
    const written = new Map<string, number[]>();
    for (const record of rollout()) {
      const id = (record.payload as Rec).call_id;
      if (typeof id === 'string') {
        written.set(id, [...(written.get(id) ?? []), msOf(record)]);
      }
    }
    expect([...written]).toStrictEqual([
      ['call_1', [2880, 3905]],
      ['call_2', [6410, 6455]],
      ['call_3', [30_250, 45_250]],
    ]);
    const waits = [...written.values()].map(
      ([call = 0, output = 0]) => output - call,
    );
    expect(waits).toStrictEqual([1025, 45, 15 * SECOND]);
    expect(waits.map((wait) => wait >= APPROVAL)).toStrictEqual([
      false,
      false,
      true,
    ]);
  });

  it('the name index has one line: the thread, renamed after its second turn', () => {
    const index = recordsOf(path.join(FIXTURES, INDEX));
    expect(index).toStrictEqual([
      {
        id: THREAD,
        thread_name: NAME,
        updated_at: '2026-01-01T00:00:55.000Z',
      },
    ]);
    // The times the tests below go by: the rollout's last record, and the
    // rename 8490 ms after it.
    const last = Math.max(...rollout().map(msOf));
    const renamed = Date.parse(String(index[0]?.updated_at)) - ORIGIN;
    expect([last, renamed, renamed - last]).toStrictEqual([
      LAST_MS,
      RENAMED_MS,
      8490,
    ]);
  });
});

describe('the de-identification script', () => {
  /** When the made-up records start. */
  const REAL_START = Date.parse('2025-06-01T08:00:00.000Z');
  /** A time of the made-up records: `ms` after REAL_START. */
  const real = (ms: number) => iso(REAL_START, ms);
  const renumber = () => createRenumbering(REAL_START);

  /** A made-up record, written `ms` after REAL_START. */
  const line = (ms: number, type: string, payload: unknown) => ({
    timestamp: real(ms),
    type,
    payload,
  });
  /**
   * Made-up records as Codex CLI would write them. Nothing of what they
   * say may reach a fixture: only that they are there.
   */
  const made = {
    started: (ms: number, turnId: string) =>
      line(ms, 'event_msg', {
        type: 'task_started',
        turn_id: turnId,
        model_context_window: 272_000,
      }),
    ended: (ms: number, type: string, turnId: string, more: Rec = {}) =>
      line(ms, 'event_msg', {
        type,
        turn_id: turnId,
        last_agent_message: 'a secret answer',
        ...more,
      }),
    prompt: (ms: number) =>
      line(ms, 'response_item', {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: 'my secret prompt' }],
      }),
    call: (ms: number, name: string, callId: string, more: Rec = {}) =>
      line(ms, 'response_item', {
        type: 'function_call',
        name,
        arguments: '{"cmd":"cat /home/someone/.ssh/id_secret"}',
        call_id: callId,
        ...more,
      }),
    output: (ms: number, callId: string) =>
      line(ms, 'response_item', {
        type: 'function_call_output',
        call_id: callId,
        output: 'secret rows',
      }),
  };

  it('its fixed values are the ones the fixtures hold', () => {
    expect(FIXTURE_ORIGIN).toBe(ORIGIN);
    expect(FIXTURE_TITLE).toBe(NAME);
    expect(FIXTURE_CWD).toBe('/workspace/fixture-project');
    expect(FIXTURE_TOOL).toBe('fixture_tool');
    expect(FIXTURE_VALUE).toBe('fixture');
    expect([fixtureThreadId(0), fixtureThreadId(1)]).toStrictEqual([
      THREAD,
      THREAD_2,
    ]);
  });

  it('the tool names it keeps include every one main/detection knows by name', () => {
    const { questionTools, noInferTools } = SOURCE_CAPABILITIES.codex;
    expect(
      [
        ...questionTools,
        ...noInferTools,
        // The fixed names of a local_shell_call and a tool_search_call.
        'local_shell',
        'tool_search',
      ].filter((name) => !CODEX_TOOLS.includes(name)),
    ).toStrictEqual([]);
    expect(CODEX_NAMESPACES).toStrictEqual(['multi_agent_v1', 'clock']);
  });

  it('keeps of a session_meta its ids renumbered, its times shifted, a fixed cwd and its codes; drops everything else', () => {
    const out = deidentifyRecord(
      {
        ...line(250, 'session_meta', {
          id: 'real-thread',
          session_id: 'real-thread',
          forked_from_id: 'real-older-thread',
          parent_thread_id: '',
          timestamp: real(0),
          cwd: '/home/someone/secret-project',
          originator: 'codex_cli_rs',
          cli_version: '0.180.0',
          source: 'cli',
          thread_source: 'user',
          history_mode: 'legacy',
          model_provider: 'secret-provider',
          base_instructions: { text: 'A secret system prompt.' },
          git: {
            branch: 'secret-branch',
            repository_url: 'https://example.com/someone/secret.git',
          },
          agent_nickname: 'Secret Helper',
          agent_role: 'secret role',
          agent_path: '/root/secret',
          dynamic_tools: [{ name: 'secret_tool' }],
        }),
        ordinal: 0,
        note: 'secret',
      },
      renumber(),
    );
    expect(out).toStrictEqual({
      timestamp: '2026-01-01T00:00:00.250Z',
      ordinal: 0,
      type: 'session_meta',
      payload: {
        id: THREAD,
        session_id: THREAD,
        forked_from_id: THREAD_2,
        timestamp: '2026-01-01T00:00:00.000Z',
        cwd: '/workspace/fixture-project',
        originator: 'codex_cli_rs',
        cli_version: '0.180.0',
        source: 'cli',
        thread_source: 'user',
        history_mode: 'legacy',
      },
    });
    expect(fixtureProblems(out)).toStrictEqual([]);
  });

  it('keeps no value that only looks like a code: a client, a person or a product named in a field is dropped', () => {
    const numbers = renumber();
    const secret = 'acme_internal_ide';
    const meta = deidentifyRecord(
      line(0, 'session_meta', {
        id: 'real-thread',
        originator: secret,
        source: secret,
        thread_source: secret,
        history_mode: secret,
      }),
      numbers,
    );
    expect(meta).toStrictEqual(kept(0, 'session_meta', { id: THREAD }));
    const out = [
      line(0, 'session_meta', {
        id: 'real-thread',
        source: { subagent: secret, internal: secret },
      }),
      line(1000, 'event_msg', { type: secret, reason: secret }),
      line(2000, 'response_item', {
        type: secret,
        role: secret,
        status: secret,
      }),
      line(3000, 'turn_context', { type: secret }),
      line(4000, secret, { type: secret }),
    ].map((record) => deidentifyRecord(record, numbers));
    expect(out).toStrictEqual([
      kept(0, 'session_meta', {
        id: THREAD,
        source: { subagent: 'fixture', internal: 'fixture' },
      }),
      keptEvent(1000, {}),
      keptItem(2000, {}),
      kept(3000, 'turn_context', {}),
      { timestamp: iso(ORIGIN, 4000), payload: {} },
    ]);
    for (const record of [meta, ...out]) {
      expect(JSON.stringify(record)).not.toContain(secret);
      expect(fixtureProblems(record)).toStrictEqual([]);
    }
    // And a fixture that has one all the same is refused.
    expect(
      fixtureProblems(
        kept(0, 'session_meta', {
          id: THREAD,
          originator: secret,
          thread_source: secret,
          history_mode: secret,
          source: secret,
        }),
      ),
    ).toStrictEqual([
      'value of payload.originator',
      'value of payload.thread_source',
      'value of payload.history_mode',
      'value of payload.source',
    ]);
    expect(
      fixtureProblems(keptEvent(0, { type: secret, reason: secret })),
    ).toStrictEqual(['value of payload.type', 'value of payload.reason']);
    expect(
      fixtureProblems(
        keptItem(0, { type: secret, role: secret, status: secret }),
      ),
    ).toStrictEqual([
      'value of payload.type',
      'value of payload.role',
      'value of payload.status',
    ]);
  });

  it('drops a session_meta field that is not what it should be: an id, a string, a code, a version', () => {
    const out = deidentifyRecord(
      line(0, 'session_meta', {
        id: 42,
        session_id: ['real-thread'],
        cwd: { path: '/home/someone/secret-project' },
        originator: 'Secret App 2',
        cli_version: 'secret build',
        thread_source: 'not a code',
        history_mode: 7,
      }),
      renumber(),
    );
    expect(out).toStrictEqual(kept(0, 'session_meta', {}));
  });

  it.each<[string, unknown, unknown, 'main' | 'subagent' | 'ignored']>([
    ['a code', 'cli', 'cli', 'main'],
    ['a string that is no code', 'Secret App', undefined, 'main'],
    ['neither a string nor an object', 42, undefined, 'main'],
    ['an object with none of the three', { secret: 'x' }, {}, 'main'],
    ['custom', { custom: 'Secret App' }, { custom: 'fixture' }, 'main'],
    [
      'internal, a code',
      { internal: 'memory_consolidation' },
      { internal: 'memory_consolidation' },
      'ignored',
    ],
    [
      'internal, no code',
      { internal: { secret: 'x' } },
      { internal: 'fixture' },
      'ignored',
    ],
    [
      'the review subagent',
      { subagent: 'review' },
      { subagent: 'review' },
      'subagent',
    ],
    [
      'a subagent that is another code',
      { subagent: 'compact' },
      { subagent: 'compact' },
      'ignored',
    ],
    [
      'a subagent that is no code',
      { subagent: 'secret words' },
      { subagent: 'fixture' },
      'ignored',
    ],
    [
      'a spawned subagent',
      {
        subagent: {
          thread_spawn: {
            parent_thread_id: 'real-root',
            depth: 1,
            agent_nickname: 'Secret Helper',
            agent_role: 'secret role',
          },
        },
      },
      { subagent: { thread_spawn: { parent_thread_id: THREAD_2, depth: 1 } } },
      'subagent',
    ],
    [
      'a spawned subagent whose depth is no count',
      {
        subagent: {
          thread_spawn: { parent_thread_id: 'real-root', depth: -1 },
        },
      },
      { subagent: { thread_spawn: { parent_thread_id: THREAD_2 } } },
      'subagent',
    ],
    [
      'a thread_spawn that is no object',
      { subagent: { thread_spawn: 'secret' } },
      { subagent: { thread_spawn: {} } },
      'subagent',
    ],
    [
      'another kind of subagent',
      { subagent: { other: 'secret label' } },
      { subagent: { other: 'fixture' } },
      'ignored',
    ],
  ])(
    'source, %s: only its structure is kept, and the adapter takes the rollout for what it was',
    (_label, source, keptSource, kind) => {
      const record = line(0, 'session_meta', {
        id: 'real-thread',
        session_id: 'real-root',
        source,
      });
      const out = deidentifyRecord(record, renumber());
      expect(out).toStrictEqual(
        kept(0, 'session_meta', {
          id: THREAD,
          session_id: THREAD_2,
          ...(keptSource === undefined ? {} : { source: keptSource }),
        }),
      );
      expect(fixtureProblems(out)).toStrictEqual([]);
      expect(startRollout(record)?.kind).toBe(kind);
      const started = startRollout(out);
      expect([started?.kind, started?.sessionKey]).toStrictEqual([
        kind,
        kind === 'main' ? KEY : kind === 'subagent' ? KEY_2 : null,
      ]);
    },
  );

  it('keeps of the other lines their types, turns, calls and Codex CLI’s own tool names; ids renumbered and still matching', () => {
    const numbers = renumber();
    const out = [
      line(1000, 'turn_context', {
        cwd: '/home/someone/secret-project',
        model: 'secret-model',
        approval_policy: 'on-request',
      }),
      made.started(1500, 'real-turn-a'),
      made.prompt(2000),
      line(2500, 'response_item', {
        type: 'reasoning',
        summary: [{ type: 'summary_text', text: 'a secret thought' }],
        encrypted_content: 'secret-bytes',
      }),
      made.call(3000, 'exec_command', 'real-call-a', {
        namespace: 'secret_namespace',
      }),
      made.call(3500, 'company_db__query', 'real-call-b'),
      made.call(4000, 'wait_agent', 'real-call-c', {
        namespace: 'multi_agent_v1',
      }),
      made.output(4500, 'real-call-b'),
      made.output(5000, 'real-call-a'),
      line(5500, 'response_item', {
        type: 'custom_tool_call',
        status: 'completed',
        call_id: 'real-call-d',
        name: 'apply_patch',
        input: '*** a secret patch',
      }),
      line(6000, 'response_item', {
        type: 'local_shell_call',
        call_id: 'real-call-e',
        status: 'in progress',
        action: { command: ['cat', 'secret'] },
      }),
      made.call(6500, '', ''),
      made.ended(7000, 'turn_aborted', 'real-turn-a', {
        reason: 'interrupted',
      }),
      made.ended(7500, 'task_complete', 'real-turn-b', {
        error: { message: 'a secret failure' },
      }),
      made.ended(8000, 'task_complete', 'real-turn-b', {
        reason: 'a secret reason',
        error: 'a secret failure',
      }),
      line(8500, 'compacted', {
        message: 'a secret summary',
        replacement_history: [],
      }),
      line(9000, 'world_state', {
        type: 'snapshot',
        files: ['/home/someone/secret'],
      }),
      line(9500, 'response_item', 'secret'),
      line(10_000, 'a secret type', { type: 'a secret type' }),
      // Nothing in these two is what it should be.
      line(10_500, 'event_msg', {
        type: 'a secret type',
        turn_id: 7,
        reason: ['secret'],
        error: null,
      }),
      line(11_000, 'response_item', {
        type: 'a secret type',
        role: 'a secret role',
        status: 7,
        name: { secret: 'tool' },
        namespace: 7,
        call_id: ['real-call-a'],
      }),
    ].map((record) => deidentifyRecord(record, numbers));
    const call = (ms: number, name: string, callId: string, more: Rec = {}) =>
      keptItem(ms, { type: 'function_call', name, ...more, call_id: callId });
    expect(out).toStrictEqual([
      kept(1000, 'turn_context', {}),
      keptEvent(1500, { type: 'task_started', turn_id: 'turn_1' }),
      keptItem(2000, { type: 'message', role: 'user' }),
      keptItem(2500, { type: 'reasoning' }),
      call(3000, 'exec_command', 'call_1'),
      // Not one of Codex CLI's own tools (an MCP server's, here).
      call(3500, 'fixture_tool', 'call_2'),
      call(4000, 'wait_agent', 'call_3', { namespace: 'multi_agent_v1' }),
      // Each output still has its call's id.
      keptItem(4500, { type: 'function_call_output', call_id: 'call_2' }),
      keptItem(5000, { type: 'function_call_output', call_id: 'call_1' }),
      keptItem(5500, {
        type: 'custom_tool_call',
        status: 'completed',
        name: 'apply_patch',
        call_id: 'call_4',
      }),
      // A status that is no code is dropped.
      keptItem(6000, { type: 'local_shell_call', call_id: 'call_5' }),
      // An empty name or id is none.
      keptItem(6500, { type: 'function_call' }),
      keptEvent(7000, {
        type: 'turn_aborted',
        turn_id: 'turn_1',
        reason: 'interrupted',
      }),
      // Of an error, only that there is one.
      keptEvent(7500, { type: 'task_complete', turn_id: 'turn_2', error: {} }),
      keptEvent(8000, { type: 'task_complete', turn_id: 'turn_2' }),
      kept(8500, 'compacted', {}),
      // A line of a type Codex CLI is not known to write keeps its time only.
      { timestamp: iso(ORIGIN, 9000), payload: {} },
      keptItem(9500, {}),
      { timestamp: iso(ORIGIN, 10_000), payload: {} },
      keptEvent(10_500, {}),
      keptItem(11_000, {}),
    ]);
    for (const record of out) {
      expect(fixtureProblems(record)).toStrictEqual([]);
    }
    expect(JSON.stringify(out)).not.toMatch(/secret|someone|real-|company/i);
  });

  it('shifts every time by the same amount, whatever its zone; one that cannot be read becomes null, which fixtureProblems refuses', () => {
    const numbers = createRenumbering(Date.parse('2025-10-20T09:15:30.000Z'));
    const shift = (record: Rec) => deidentifyRecord(record, numbers);
    expect(
      shift({
        timestamp: '2025-10-20T09:15:30.012Z',
        type: 'session_meta',
        payload: { timestamp: '2025-10-20T09:15:30.000Z' },
      }),
    ).toStrictEqual({
      timestamp: '2026-01-01T00:00:00.012Z',
      type: 'session_meta',
      payload: { timestamp: '2026-01-01T00:00:00.000Z' },
    });
    // A day, an hour and a quarter later, written with a zone's offset.
    expect(
      shift({ timestamp: '2025-10-21T18:30:30.250+08:00', type: 'compacted' }),
    ).toStrictEqual({
      timestamp: '2026-01-02T01:15:00.250Z',
      type: 'compacted',
      payload: {},
    });
    // A line with no time gets none.
    expect(shift({ type: 'compacted', payload: {} })).toStrictEqual({
      type: 'compacted',
      payload: {},
    });
    const unreadable = [
      shift({ timestamp: 'yesterday', type: 'compacted' }),
      shift({ timestamp: 1_760_951_730_000, type: 'compacted' }),
      shift({ timestamp: null, type: 'compacted' }),
      shift({
        timestamp: '2025-10-20T09:15:31.000Z',
        type: 'session_meta',
        payload: { timestamp: 'soon' },
      }),
    ];
    expect(unreadable).toStrictEqual([
      { timestamp: null, type: 'compacted', payload: {} },
      { timestamp: null, type: 'compacted', payload: {} },
      { timestamp: null, type: 'compacted', payload: {} },
      {
        timestamp: '2026-01-01T00:00:01.000Z',
        type: 'session_meta',
        payload: { timestamp: null },
      },
    ]);
    expect(unreadable.map((record) => fixtureProblems(record))).toStrictEqual([
      ['value of timestamp'],
      ['value of timestamp'],
      ['value of timestamp'],
      ['value of payload.timestamp'],
    ]);
    const indexLine = deidentifyIndexRecord(
      { id: 'real-thread', thread_name: 'A secret plan', updated_at: 'never' },
      numbers,
    );
    expect(indexLine).toStrictEqual({
      id: THREAD,
      thread_name: NAME,
      updated_at: null,
    });
    expect(fixtureProblems(indexLine, 'index')).toStrictEqual([
      'value of updated_at',
    ]);
  });

  it('keeps an ordinal that is a whole number from 0, and no other', () => {
    const numbers = renumber();
    expect(
      [0, 7, -1, 1.5, '3', null].map(
        (ordinal) =>
          deidentifyRecord({ ...line(0, 'compacted', {}), ordinal }, numbers)
            .ordinal,
      ),
    ).toStrictEqual([0, 7, undefined, undefined, undefined, undefined]);
  });

  it('a code is one of CODEX_CODES, however much another value looks like one; a version is three numbers and at most a short tag', () => {
    const numbers = renumber();
    expect(CODEX_CODES).toContain('session_meta');
    expect(new Set(CODEX_CODES).size).toBe(CODEX_CODES.length);
    const codes = [...CODEX_CODES];
    const others = [
      // What a client, a person or a product could be called.
      'acme_internal_ide',
      'Secret',
      'someone',
      'Session_meta',
      'session_meta ',
      FIXTURE_VALUE,
      'a',
      '',
      7,
      null,
    ];
    for (const type of codes) {
      const out = deidentifyRecord({ ...line(0, 'x', {}), type }, numbers);
      expect(out.type).toBe(type);
      expect(fixtureProblems(out)).toStrictEqual([]);
    }
    for (const type of others) {
      const record = { ...line(0, 'x', {}), type };
      expect(deidentifyRecord(record, numbers)).toStrictEqual({
        timestamp: iso(ORIGIN, 0),
        payload: {},
      });
      expect(fixtureProblems({ ...kept(0, 'x', {}), type })).toStrictEqual([
        'value of type',
      ]);
    }

    const versionOf = (version: unknown) =>
      (
        deidentifyRecord(
          line(0, 'session_meta', { cli_version: version }),
          numbers,
        ).payload as Rec
      ).cli_version;
    const versions = ['0.180.0', '12.0.3', '0.181.0-alpha.2', '1.2.3-beta'];
    expect(versions.map(versionOf)).toStrictEqual(versions);
    const noVersions = [
      '0.180',
      'v0.180.0',
      '0.180.0 (secret)',
      '0.180.0-Secret',
      '0.180.0-alpha.2.secret',
      '0.180.0\nsecret',
      '',
      180,
    ];
    expect(noVersions.map(versionOf)).toStrictEqual(
      noVersions.map(() => undefined),
    );
    expect(
      [...versions, ...noVersions].map(
        (version) =>
          fixtureProblems(kept(0, 'session_meta', { cli_version: version }))
            .length,
      ),
    ).toStrictEqual([0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it('keeps of a name index line its thread renumbered as in the rollouts, its time shifted, and whether it has a name', () => {
    const numbers = renumber();
    // The rollouts are read first: their threads have their numbers.
    deidentifyRecord(
      line(0, 'session_meta', {
        id: 'real-thread-a',
        forked_from_id: 'real-thread-b',
      }),
      numbers,
    );
    expect(numbers.hasThread('real-thread-b')).toBe(true);
    expect(numbers.hasThread('real-thread-c')).toBe(false);
    const out = [
      {
        id: 'real-thread-b',
        thread_name: 'A secret plan',
        updated_at: real(60_000),
        note: 'secret',
      },
      { id: 'real-thread-a', thread_name: '   ', updated_at: real(61_000) },
      { id: 'real-thread-a', thread_name: 42 },
      { id: '', thread_name: '' },
    ].map((record) => deidentifyIndexRecord(record, numbers));
    expect(out).toStrictEqual([
      {
        id: THREAD_2,
        thread_name: NAME,
        updated_at: '2026-01-01T00:01:00.000Z',
      },
      // A blank name takes the thread's name away: kept blank.
      { id: THREAD, thread_name: '', updated_at: '2026-01-01T00:01:01.000Z' },
      { id: THREAD },
      { thread_name: '' },
    ]);
    for (const record of out) {
      expect(fixtureProblems(record, 'index')).toStrictEqual([]);
    }
  });

  it('fixtureProblems names what breaks the allowlist, by field only', () => {
    const timestamp = '2026-01-01T00:00:00.000Z';
    expect(
      fixtureProblems({
        timestamp: '2025-06-01T08:00:00Z',
        ordinal: -1,
        type: 'session_meta',
        payload: {
          id: 'real-thread',
          cwd: '/home/someone/secret-project',
          cli_version: 'latest',
          originator: 'Secret App',
          source: {
            subagent: {
              thread_spawn: {
                parent_thread_id: 'real-root',
                depth: 1.5,
                agent_nickname: 'Secret Helper',
              },
              other: 'secret label',
            },
            internal: 'not a code',
            custom: 'Secret App',
            note: 'secret',
          },
          git: {},
        },
        note: 'secret',
      }),
    ).toStrictEqual([
      'value of timestamp',
      'value of ordinal',
      'value of payload.id',
      'value of payload.cwd',
      'value of payload.cli_version',
      'value of payload.originator',
      'value of payload.source.subagent.thread_spawn.parent_thread_id',
      'value of payload.source.subagent.thread_spawn.depth',
      'field payload.source.subagent.thread_spawn.agent_nickname',
      'value of payload.source.subagent.other',
      'value of payload.source.internal',
      'value of payload.source.custom',
      'field payload.source.note',
      'field payload.git',
      'field note',
      'a home-folder path',
    ]);
    expect(
      fixtureProblems({
        timestamp,
        type: 'event_msg',
        payload: {
          type: 'task_complete',
          turn_id: 'real-turn',
          reason: 'a secret reason',
          error: { message: 'a secret failure' },
          last_agent_message: 'a secret answer',
        },
      }),
    ).toStrictEqual([
      'value of payload.turn_id',
      'value of payload.reason',
      'value of payload.error',
      'field payload.last_agent_message',
    ]);
    expect(
      fixtureProblems({
        timestamp,
        type: 'response_item',
        payload: {
          type: 'function_call',
          role: 'a secret role',
          status: 'in progress',
          name: 'company_db__query',
          namespace: 'mcp__company',
          call_id: 'real-call',
          arguments: '{}',
        },
      }),
    ).toStrictEqual([
      'value of payload.role',
      'value of payload.status',
      'value of payload.name',
      'value of payload.namespace',
      'value of payload.call_id',
      'field payload.arguments',
    ]);
    // Any other line keeps its payload's type only.
    expect(
      fixtureProblems({
        timestamp,
        type: 'turn_context',
        payload: { type: 'a secret type', cwd: '/workspace/fixture-project' },
      }),
    ).toStrictEqual(['value of payload.type', 'field payload.cwd']);
    expect(
      fixtureProblems({ timestamp, type: 'response_item', payload: 'secret' }),
    ).toStrictEqual(['value of payload']);
    expect(
      fixtureProblems({
        timestamp,
        type: 'a secret type',
        payload: { type: 'C:\\Users\\someone' },
      }),
    ).toStrictEqual([
      'value of type',
      'value of payload.type',
      'a home-folder path',
    ]);
    expect(
      fixtureProblems(
        {
          id: 'real-thread',
          thread_name: 'A secret plan',
          updated_at: 'never',
          note: 'secret',
        },
        'index',
      ),
    ).toStrictEqual([
      'value of id',
      'value of thread_name',
      'value of updated_at',
      'field note',
    ]);
    // A name index line is no rollout line, and the other way round.
    expect(
      fixtureProblems({ id: THREAD, thread_name: NAME, updated_at: timestamp }),
    ).toStrictEqual(['field id', 'field thread_name', 'field updated_at']);
    expect(
      fixtureProblems({ timestamp, type: 'compacted', payload: {} }, 'index'),
    ).toStrictEqual(['field timestamp', 'field type', 'field payload']);
    expect(fixtureProblems([])).toStrictEqual(['not an object']);
    expect(fixtureProblems(null, 'index')).toStrictEqual(['not an object']);
    // A path in a home folder, however it is written, wherever it is.
    expect(
      [
        '/Users/someone/project',
        '/home/someone/project',
        'C:\\Users\\someone\\project',
        'c:/users/someone/project',
        '/workspace/fixture-project',
        '/workspace/another-project',
      ].map((cwd) =>
        fixtureProblems(kept(0, 'session_meta', { cwd })).join('; '),
      ),
    ).toStrictEqual([
      'value of payload.cwd; a home-folder path',
      'value of payload.cwd; a home-folder path',
      'value of payload.cwd; a home-folder path',
      'value of payload.cwd; a home-folder path',
      '',
      'value of payload.cwd',
    ]);
    expect(
      fixtureProblems(
        { id: THREAD, thread_name: '/home/someone', updated_at: timestamp },
        'index',
      ),
    ).toStrictEqual(['value of thread_name', 'a home-folder path']);
  });

  describe('run on files', () => {
    let dir: string;

    beforeEach(() => {
      dir = realpathSync(
        mkdtempSync(path.join(os.tmpdir(), 'awp-deid-codex-')),
      );
      mkdirSync(path.join(dir, 'in'));
    });

    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    const inputs = () => path.join(dir, 'in');
    const out = () => path.join(dir, 'out');
    const script = (...args: string[]) =>
      spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
    /** The script, writing to the output folder. */
    const run = (...args: string[]) => script('--out', out(), ...args);
    /** An input file holding `text`. */
    const inputText = (name: string, text: string) => {
      const file = path.join(inputs(), name);
      writeFileSync(file, text);
      return file;
    };
    /** An input file holding `records`, one a line. */
    const input = (name: string, records: readonly unknown[]) =>
      inputText(name, jsonl(records));

    /**
     * The first line of made-up thread `id`'s rollout, written at `ms`: the
     * thread was made 12 ms before.
     */
    const realMeta = (id: string, ms: number, more: Rec = {}) =>
      line(ms, 'session_meta', {
        id,
        session_id: id,
        timestamp: real(ms - 12),
        cwd: '/home/someone/secret-project',
        originator: 'codex_cli_rs',
        cli_version: '0.180.0',
        source: 'cli',
        thread_source: 'user',
        model_provider: 'secret-provider',
        base_instructions: { text: 'You are a secret agent. (Made up.)' },
        git: {
          commit_hash: '0123abcd',
          branch: 'secret-branch',
          repository_url: 'https://example.com/someone/secret-project.git',
        },
        ...more,
      });

    /**
     * A made-up thread: one turn, two tool calls whose outputs come the
     * other way round.
     */
    const realThread = () => [
      realMeta('real-thread-a', 12),
      made.started(20, 'real-turn-a'),
      made.prompt(30),
      made.call(1000, 'exec_command', 'real-call-a'),
      made.call(1500, 'company_db__query', 'real-call-b'),
      made.output(2000, 'real-call-b'),
      made.output(2500, 'real-call-a'),
      made.ended(3000, 'task_complete', 'real-turn-a'),
    ];

    /** What realThread() becomes. */
    const fixtureThread = [
      kept(12, 'session_meta', {
        id: THREAD,
        session_id: THREAD,
        timestamp: '2026-01-01T00:00:00.000Z',
        ...CLI,
      }),
      keptEvent(20, { type: 'task_started', turn_id: 'turn_1' }),
      keptItem(30, { type: 'message', role: 'user' }),
      keptItem(1000, {
        type: 'function_call',
        name: 'exec_command',
        call_id: 'call_1',
      }),
      keptItem(1500, {
        type: 'function_call',
        name: 'fixture_tool',
        call_id: 'call_2',
      }),
      keptItem(2000, { type: 'function_call_output', call_id: 'call_2' }),
      keptItem(2500, { type: 'function_call_output', call_id: 'call_1' }),
      keptEvent(3000, { type: 'task_complete', turn_id: 'turn_1' }),
    ];

    /** The line of the name index that names made-up thread `id`. */
    const named = (id: string, name: string, updatedAt: string) => ({
      id,
      thread_name: name,
      updated_at: updatedAt,
    });

    it('writes each rollout into its day folder and the name index beside them: ids matching across them, times shifted together, nothing of their contents; it prints counts only', () => {
      const first = input('first.jsonl', realThread());
      // A subagent the thread spawned, whose rollout starts the next day.
      const startsAt = DAY + 2 * HOUR + 3 * MINUTE + 4 * SECOND + 5;
      const second = input('second.jsonl', [
        realMeta('real-thread-b', startsAt, {
          session_id: 'real-thread-a',
          parent_thread_id: 'real-thread-a',
          source: {
            subagent: {
              thread_spawn: {
                parent_thread_id: 'real-thread-a',
                depth: 1,
                agent_nickname: 'Secret Helper',
              },
            },
          },
          thread_source: 'subagent',
          agent_nickname: 'Secret Helper',
        }),
        made.call(startsAt + 1000, 'exec_command', 'real-call-c'),
      ]);
      const index = input('index.jsonl', [
        // No thread of the rollouts given: left out, and its time counts
        // for nothing.
        named(
          'real-thread-other',
          'Another secret plan',
          '2024-01-01T00:00:00.000Z',
        ),
        named('real-thread-a', 'A secret plan', real(4000)),
        named('real-thread-b', '  ', real(5000)),
        named('real-thread-a', 'A secret plan, renamed', real(6000)),
      ]);
      const before = fingerprintFiles(inputs());

      const result = run('--index', index, first, second);
      expect(result.stderr).toBe('');
      expect(result.stdout).toBe(
        [
          'rollouts: 2 read, 10 records',
          'name index: 4 records read, 3 kept',
          'files written: 3',
          '',
        ].join('\n'),
      );
      expect(result.status).toBe(0);

      const secondRollout = path.join(
        'sessions',
        '2026',
        '01',
        '02',
        `rollout-2026-01-02T02-03-04-${THREAD_2}.jsonl`,
      );
      expect(filesUnder(out())).toStrictEqual([INDEX, ROLLOUT, secondRollout]);
      expect(recordsOf(path.join(out(), ROLLOUT))).toStrictEqual(fixtureThread);
      expect(recordsOf(path.join(out(), secondRollout))).toStrictEqual([
        {
          timestamp: '2026-01-02T02:03:04.005Z',
          type: 'session_meta',
          payload: {
            ...CLI,
            id: THREAD_2,
            session_id: THREAD,
            parent_thread_id: THREAD,
            timestamp: '2026-01-02T02:03:03.993Z',
            source: {
              subagent: {
                thread_spawn: { parent_thread_id: THREAD, depth: 1 },
              },
            },
            thread_source: 'subagent',
          },
        },
        {
          timestamp: '2026-01-02T02:03:05.005Z',
          type: 'response_item',
          payload: {
            type: 'function_call',
            name: 'exec_command',
            call_id: 'call_3',
          },
        },
      ]);
      expect(recordsOf(path.join(out(), INDEX))).toStrictEqual([
        named(THREAD, NAME, '2026-01-01T00:00:04.000Z'),
        named(THREAD_2, '', '2026-01-01T00:00:05.000Z'),
        named(THREAD, NAME, '2026-01-01T00:00:06.000Z'),
      ]);
      for (const file of filesUnder(out())) {
        const text = readFileSync(path.join(out(), file), 'utf8');
        expect(text.endsWith('\n')).toBe(true);
        expect(text).not.toMatch(/secret|someone|real-|company/i);
        expect(text).not.toMatch(HOME_PATH);
        for (const written of text.slice(0, -1).split('\n')) {
          expect(
            fixtureProblems(
              JSON.parse(written),
              file === INDEX ? 'index' : 'rollout',
            ),
          ).toStrictEqual([]);
        }
      }
      // The inputs were only read.
      expect(fingerprintFiles(inputs())).toStrictEqual(before);
    });

    it('the earliest time of all becomes the origin: a later input’s, or a kept name index line’s', () => {
      /** A thread made at `ms`, whose rollout starts half a second later. */
      const startOf = (id: string, ms: number) =>
        line(ms + 500, 'session_meta', { id, timestamp: real(ms) });
      /** The same, as written: made `ms` after ORIGIN. */
      const writtenStartOf = (id: string, ms: number) =>
        kept(ms + 500, 'session_meta', { id, timestamp: iso(ORIGIN, ms) });
      const fileOf = (time: string, id: string) =>
        path.join(
          'sessions',
          '2026',
          '01',
          '01',
          `rollout-2026-01-01T${time}-${id}.jsonl`,
        );
      // The rollout given second is the older one, by an hour.
      const newer = input('newer.jsonl', [startOf('real-thread-a', HOUR)]);
      const older = input('older.jsonl', [startOf('real-thread-b', 0)]);

      expect(run(newer, older).status).toBe(0);
      expect(filesUnder(out())).toStrictEqual([
        fileOf('00-00-00', THREAD_2),
        fileOf('01-00-00', THREAD),
      ]);
      expect(
        recordsOf(path.join(out(), fileOf('00-00-00', THREAD_2))),
      ).toStrictEqual([writtenStartOf(THREAD_2, 0)]);
      expect(
        recordsOf(path.join(out(), fileOf('01-00-00', THREAD))),
      ).toStrictEqual([writtenStartOf(THREAD, HOUR)]);

      // A kept name index line, written a second before either.
      rmSync(out(), { recursive: true });
      const index = input('index.jsonl', [
        named('real-thread-a', 'A secret plan', real(-SECOND)),
      ]);
      expect(run('--index', index, newer, older).status).toBe(0);
      expect(filesUnder(out())).toStrictEqual([
        INDEX,
        fileOf('00-00-01', THREAD_2),
        fileOf('01-00-01', THREAD),
      ]);
      expect(recordsOf(path.join(out(), INDEX))).toStrictEqual([
        named(THREAD, NAME, '2026-01-01T00:00:00.000Z'),
      ]);
      expect(
        recordsOf(path.join(out(), fileOf('00-00-01', THREAD_2))),
      ).toStrictEqual([writtenStartOf(THREAD_2, SECOND)]);
      expect(
        recordsOf(path.join(out(), fileOf('01-00-01', THREAD))),
      ).toStrictEqual([writtenStartOf(THREAD, HOUR + SECOND)]);
    });

    it('without --index it writes no name index; with one that names none of the threads, an empty one', () => {
      const rollout = input('first.jsonl', realThread());
      const first = run(rollout);
      expect(first.stdout).toBe(
        'rollouts: 1 read, 8 records\nfiles written: 1\n',
      );
      expect(first.status).toBe(0);
      expect(filesUnder(out())).toStrictEqual([ROLLOUT]);

      rmSync(out(), { recursive: true });
      const index = input('index.jsonl', [
        named('real-thread-other', 'Another secret plan', real(0)),
      ]);
      const second = run('--index', index, rollout);
      expect(second.stdout).toBe(
        [
          'rollouts: 1 read, 8 records',
          'name index: 1 records read, 0 kept',
          'files written: 2',
          '',
        ].join('\n'),
      );
      expect(second.status).toBe(0);
      expect(filesUnder(out())).toStrictEqual([INDEX, ROLLOUT]);
      expect(readFileSync(path.join(out(), INDEX), 'utf8')).toBe('');
      expect(recordsOf(path.join(out(), ROLLOUT))).toStrictEqual(fixtureThread);
    });

    it('skips lines that are no JSON objects, and counts them', () => {
      const [meta, started] = realThread();
      const rollout = inputText(
        'first.jsonl',
        `${JSON.stringify(meta)}\nnot json, and secret\n[1,2]\n\n${JSON.stringify(started)}\n`,
      );
      const index = inputText(
        'index.jsonl',
        `secret\n${jsonl([named('real-thread-a', 'A secret plan', real(4000))])}`,
      );
      const result = run('--index', index, rollout);
      expect(result.stderr).toBe('');
      expect(result.stdout).toBe(
        [
          'rollouts: 1 read, 2 records, 2 bad lines skipped',
          'name index: 1 records read, 1 kept, 1 bad lines skipped',
          'files written: 2',
          '',
        ].join('\n'),
      );
      expect(result.status).toBe(0);
      expect(recordsOf(path.join(out(), ROLLOUT))).toStrictEqual(
        fixtureThread.slice(0, 2),
      );
    });

    it('a time that cannot be read breaks the allowlist: how many of which field, nothing written, a failing exit', () => {
      const [, ...rest] = realThread();
      const rollout = input('first.jsonl', [
        realMeta('real-thread-a', 12, { timestamp: 'soon' }),
        ...rest,
        { timestamp: 'yesterday', type: 'compacted', payload: {} },
        { timestamp: 1_760_951_730_000, type: 'compacted', payload: {} },
      ]);
      const index = input('index.jsonl', [
        named('real-thread-a', 'A secret plan', 'never'),
      ]);
      const result = run('--index', index, rollout);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe(
        [
          '1 x allowlist: value of payload.timestamp',
          '2 x allowlist: value of timestamp',
          '1 x allowlist: value of updated_at',
          '4 problems; nothing written',
          '',
        ].join('\n'),
      );
      expect(existsSync(out())).toBe(false);
    });

    it('an output file that is there already is never written over, and then nothing is written', () => {
      const rollout = input('first.jsonl', realThread());
      const index = input('index.jsonl', [
        named('real-thread-a', 'A secret plan', real(4000)),
      ]);
      expect(run('--index', index, rollout).status).toBe(0);
      const before = fingerprintFiles(out());
      expect(before.length).toBe(2);

      const again = run('--index', index, rollout);
      expect(again.status).toBe(1);
      expect(again.stdout).toBe('');
      expect(again.stderr).toBe(
        '2 x an output file is there already\n2 problems; nothing written\n',
      );
      expect(fingerprintFiles(out())).toStrictEqual(before);

      // With one of the two gone, the other still stops everything.
      rmSync(path.join(out(), ROLLOUT));
      const third = run('--index', index, rollout);
      expect(third.status).toBe(1);
      expect(third.stderr).toBe(
        '1 x an output file is there already\n1 problems; nothing written\n',
      );
      expect(fingerprintFiles(out())).toStrictEqual(
        before.filter((file) => file.startsWith(INDEX)),
      );
    });

    it.each([
      ['a .codex folder', ['.codex']],
      ['a folder in a .codex folder', ['.codex', 'fixtures']],
    ])(
      'an output folder that is %s is refused: nothing written, and the folder is not made',
      (_label, parts) => {
        const rollout = input('first.jsonl', realThread());
        const folder = path.join(dir, ...parts);
        const result = script('--out', folder, rollout);
        expect(result.status).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toBe(
          'the output folder is in a .codex folder; nothing written\n',
        );
        expect(existsSync(path.join(dir, '.codex'))).toBe(false);
      },
    );

    it('two inputs that would be written to one file: nothing written', () => {
      const rollout = input('first.jsonl', realThread());
      const copy = input('copy.jsonl', realThread());
      const result = run(rollout, copy);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe(
        '1 x two inputs give the same output file\n1 problems; nothing written\n',
      );
      expect(existsSync(out())).toBe(false);
    });

    it('a write that fails: the error code only, and what the run had written is taken back', () => {
      const first = input('first.jsonl', realThread());
      const failed = /^cannot write \([A-Z_]+\); nothing written\n$/;

      // The output folder is a file.
      const noFolder = path.join(dir, 'secret-name');
      writeFileSync(noFolder, 'kept\n');
      const stopped = script('--out', noFolder, first);
      expect(stopped.status).toBe(1);
      expect(stopped.stdout).toBe('');
      expect(stopped.stderr).toMatch(failed);
      expect(readFileSync(noFolder, 'utf8')).toBe('kept\n');

      // A second rollout, a day later, whose day folder cannot be made: a
      // file has its name.
      const second = input('second.jsonl', [
        realMeta('real-thread-b', DAY + 12),
      ]);
      const firstDay = path.join(out(), path.dirname(ROLLOUT));
      const inTheWay = path.join(path.dirname(path.dirname(ROLLOUT)), '02');
      mkdirSync(path.dirname(path.join(out(), inTheWay)), { recursive: true });
      writeFileSync(path.join(out(), inTheWay), 'kept\n');
      expect(existsSync(firstDay)).toBe(false);
      const partWay = run(first, second);
      expect(partWay.status).toBe(1);
      expect(partWay.stdout).toBe('');
      expect(partWay.stderr).toMatch(failed);
      // The first rollout's day folder was made for it, and the rollout
      // written there is gone again.
      expect(nodeFs.readdirSync(firstDay)).toStrictEqual([]);
      expect(filesUnder(out())).toStrictEqual([inTheWay]);
    });

    it('a file it cannot read: its number or kind and the error code only, nothing written', () => {
      const rollout = input('first.jsonl', realThread());
      const result = run(
        '--index',
        path.join(inputs(), 'secret-index.jsonl'),
        rollout,
        path.join(inputs(), 'secret-name.jsonl'),
      );
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe(
        [
          'input 2: ENOENT',
          'name index: ENOENT',
          '2 files unreadable; nothing written',
          '',
        ].join('\n'),
      );
      expect(existsSync(out())).toBe(false);
    });

    it.each<[string, (meta: Rec) => string]>([
      [
        'is cut off',
        (meta) => `${JSON.stringify(meta).slice(0, 40)}\n${jsonl([meta])}`,
      ],
      [
        'is no session_meta',
        (meta) => jsonl([{ ...meta, type: 'event_msg' }, meta]),
      ],
      [
        'has no thread id',
        (meta) =>
          jsonl([{ ...meta, payload: { cwd: '/home/someone/secret' } }]),
      ],
      [
        'has an empty thread id',
        (meta) => jsonl([{ ...meta, payload: { id: '' } }]),
      ],
      [
        'has a payload that is no object',
        (meta) => jsonl([{ ...meta, payload: 'secret' }]),
      ],
      [
        'has no time that can be read',
        (meta) => jsonl([{ ...meta, timestamp: 'yesterday' }]),
      ],
    ])(
      'a rollout whose first line %s is not one to write: nothing written',
      (_label, text) => {
        const good = input('first.jsonl', realThread());
        const bad = inputText(
          'second.jsonl',
          text(realMeta('real-thread-b', 12)),
        );
        const result = run(good, bad);
        expect(result.status).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toBe(
          [
            'input 2: its first line is not a session_meta with a thread id and a timestamp',
            '1 inputs unusable; nothing written',
            '',
          ].join('\n'),
        );
        expect(existsSync(out())).toBe(false);
      },
    );

    it.each<[string, (rollout: string) => string[]]>([
      ['no arguments', () => []],
      ['no output folder', (rollout) => [rollout]],
      ['no rollout', () => ['--out', out()]],
      ['--out with nothing after it', (rollout) => [rollout, '--out']],
      ['--out twice', (rollout) => ['--out', out(), '--out', out(), rollout]],
      [
        '--index with nothing after it',
        (rollout) => ['--out', out(), rollout, '--index'],
      ],
      [
        'an option it does not know',
        (rollout) => ['--out', out(), '--force', rollout],
      ],
    ])('%s: how to call it, and exit 2', (_label, args) => {
      const rollout = input('first.jsonl', realThread());
      const result = script(...args(rollout));
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe(
        'usage: node scripts/deidentify-codex.mjs --out <folder> [--index <session_index.jsonl>] <rollout-*.jsonl>...\n',
      );
      expect(filesUnder(dir)).toStrictEqual([path.join('in', 'first.jsonl')]);
    });
  });
});

describe('the fixtures through the adapter', () => {
  let tmp: string;
  let root: string;
  let indexFile: string;
  let clock: FakeClock;
  let watcher: ReturnType<typeof fakeWatcher>;

  beforeEach(() => {
    // Resolved: the adapter watches the sessions folder's real path.
    tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'awp-codex-fx-')));
    root = path.join(tmp, 'sessions');
    indexFile = path.join(tmp, INDEX);
    clock = fakeClock();
    watcher = fakeWatcher();
    silenceConsole();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(tmp, { recursive: true, force: true });
  });

  /**
   * main/detection on the fake clocks, running the adapter on the temporary
   * folder; what the adapter emits is also kept in `emitted`.
   */
  function startDetection(emitted: Emitted[] = []): Detection {
    return createDetection({
      settings: fakeSettings(),
      monotonic: clock.monotonic,
      wall: clock.wall,
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
      adapters: [
        tapped(
          createCodexAdapter({ root, indexFile, watch: watcher.watch }),
          emitted,
        ),
      ],
    });
  }

  /** `<name> <state>`, `(inferred)` when inferred, per session. */
  const shown = (detection: Detection) =>
    detection
      .get()
      .sessions.map(
        (s) =>
          `${s.displayName} ${s.state}${s.confidence === 'inferred' ? ' (inferred)' : ''}`,
      );

  it('replayed at start: every event in full, and one session named from the name index, 等你回覆 and then 休息中', () => {
    copyFixtures(tmp);
    // As Codex CLI left it: last written with its last record. The stage
    // starts a minute later.
    const written = new Date(ORIGIN + LAST_MS);
    utimesSync(path.join(tmp, ROLLOUT), written, written);
    clock.sleep(ORIGIN + LAST_MS + MINUTE - WALL_START);
    const emitted: Emitted[] = [];
    const detection = startDetection(emitted);
    expect(detection.get().sessions).toStrictEqual([]);
    watcher.on().ready();

    expect(emitted).toStrictEqual([
      { outputs: [], health: 'ok' },
      { outputs: REPLAYED },
      { outputs: [SYNC_READY] },
    ]);
    expect(detection.get()).toStrictEqual({
      sessions: [
        {
          sessionKey: KEY,
          source: 'codex',
          displayName: NAME,
          state: 'waiting',
          confidence: 'exact',
        },
      ],
      adapters: [{ source: 'codex', health: 'ok' }],
    });
    // 休息中 idleMs after its last record, a minute of which had passed.
    clock.advance(IDLE - MINUTE - 1);
    expect(shown(detection)).toStrictEqual([`${NAME} waiting`]);
    clock.advance(1);
    expect(shown(detection)).toStrictEqual([`${NAME} idle`]);
    // Nothing more came from the adapter, and nothing was complained of.
    expect(emitted.length).toBe(3);
    expect(console.warn).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
    detection.stop();
  });

  it(`written at their own pace: the states the stage shows, 要你批准 guessed ${APPROVAL} ms into the second turn's command, and the new name at the next look at the name index`, () => {
    // The stage starts when the thread does, with an empty sessions folder
    // and no name index.
    mkdirSync(root);
    clock.sleep(ORIGIN - WALL_START);
    const detection = startDetection();
    /** Each change of the session shown: ms after ORIGIN, name, state. */
    const seen: (string | number | null)[][] = [];
    detection.onChange(({ sessions }) => {
      for (const s of sessions ?? []) {
        seen.push([
          clock.wall() - ORIGIN,
          s.displayName,
          `${s.state}${s.confidence === 'inferred' ? ' (inferred)' : ''}`,
        ]);
      }
    });
    watcher.on().ready();

    // Each line is written when its timestamp says.
    const file = path.join(tmp, ROLLOUT);
    mkdirSync(path.dirname(file), { recursive: true });
    for (const written of linesOf(path.join(FIXTURES, ROLLOUT))) {
      const { timestamp } = JSON.parse(written) as { timestamp: string };
      clock.advance(Date.parse(timestamp) - clock.wall());
      const added = !existsSync(file);
      appendFileSync(file, `${written}\n`);
      if (added) {
        watcher.on().added(file);
      } else {
        watcher.on().changed(file);
      }
    }
    // So is the rename: the name index is written then.
    clock.advance(ORIGIN + RENAMED_MS - clock.wall());
    cpSync(path.join(FIXTURES, INDEX), indexFile);
    clock.advance(IDLE);

    expect(seen).toStrictEqual([
      // The first turn.
      [12, FOLDER, 'waiting'],
      [17, FOLDER, 'thinking'],
      [2880, FOLDER, 'working'],
      [3905, FOLDER, 'thinking'],
      [6410, FOLDER, 'working'],
      [6455, FOLDER, 'thinking'],
      [8135, FOLDER, 'done'],
      [8135 + DONE, FOLDER, 'waiting'],
      // The second: its command's output comes 15 s after the call.
      [28_500, FOLDER, 'thinking'],
      [30_250, FOLDER, 'working'],
      [30_250 + APPROVAL, FOLDER, 'approval (inferred)'],
      [45_250, FOLDER, 'thinking'],
      [LAST_MS, FOLDER, 'done'],
      [LAST_MS + DONE, FOLDER, 'waiting'],
      // The name index is looked at every CODEX_NAME_INDEX_POLL_MS.
      [Math.ceil(RENAMED_MS / POLL) * POLL, NAME, 'waiting'],
      [LAST_MS + IDLE, NAME, 'idle'],
    ]);
    expect(console.warn).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
    detection.stop();
  });
});

describe('the whole adapter on a copy of the fixtures, real watcher included', () => {
  let tmp: string;
  let root: string;
  let indexFile: string;
  let rolloutFile: string;

  beforeEach(() => {
    // Resolved: the adapter watches the sessions folder's real path.
    tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'awp-codex-ro-')));
    root = path.join(tmp, 'sessions');
    indexFile = path.join(tmp, INDEX);
    rolloutFile = path.join(tmp, ROLLOUT);
    copyFixtures(tmp);
    // Written just now, whatever the copy kept of the fixture's times: it
    // is within the discovery window of the real clock.
    const now = new Date();
    utimesSync(rolloutFile, now, now);
    silenceConsole();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    // Windows may still hold the closed watcher's handles for a moment.
    rmSync(tmp, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    });
  });

  /** A file system that works as node's, and keeps what was asked of it. */
  function recordingFs() {
    const calls: string[] = [];
    const opened: { file: string; flags: string }[] = [];
    const fs: TranscriptFs = {
      readdirSync: (dir, options) => {
        calls.push('readdirSync');
        return nodeFs.readdirSync(dir, options);
      },
      statSync: (file) => {
        calls.push('statSync');
        return nodeFs.statSync(file);
      },
      realpathSync: (file) => {
        calls.push('realpathSync');
        return nodeFs.realpathSync(file);
      },
      openSync: (file, flags) => {
        calls.push('openSync');
        opened.push({ file, flags });
        return nodeFs.openSync(file, flags);
      },
      fstatSync: (fd) => {
        calls.push('fstatSync');
        return nodeFs.fstatSync(fd);
      },
      readSync: (fd, buffer, offset, length, position) => {
        calls.push('readSync');
        return nodeFs.readSync(fd, buffer, offset, length, position);
      },
      closeSync: (fd) => {
        calls.push('closeSync');
        nodeFs.closeSync(fd);
      },
    };
    return {
      fs,
      /** Which of its functions were called. */
      called: () => new Set(calls),
      /** The files that were opened, below the temporary folder. */
      openedFiles: () =>
        new Set(opened.map((open) => path.relative(tmp, open.file))),
      /** The flags they were opened with. */
      openedWith: () => new Set(opened.map((open) => open.flags)),
    };
  }

  it(
    'changes nothing and opens only the rollout and the name index, to read',
    async () => {
      // What Codex CLI keeps beside them, and what is no rollout under the
      // sessions folder: never opened.
      const name = path.basename(rolloutFile);
      const others = [
        path.join(tmp, 'auth.json'),
        path.join(tmp, 'config.toml'),
        path.join(tmp, 'history.jsonl'),
        path.join(tmp, 'state.sqlite'),
        path.join(tmp, `${INDEX}.lock`),
        path.join(tmp, 'archived_sessions', name),
        // Compressed; not named as a rollout; not in a day folder; in a
        // folder that is no year.
        `${rolloutFile}.zst`,
        path.join(path.dirname(rolloutFile), 'notes.jsonl'),
        path.join(root, name),
        path.join(root, '2026', name),
        path.join(root, 'backup', '01', '01', name),
      ];
      for (const file of others) {
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, '{}\n');
      }
      const before = fingerprintFiles(tmp);
      expect(before.length).toBe(2 + others.length);

      const recording = recordingFs();
      const outputs: AdapterOutput[] = [];
      let health: AdapterHealth | undefined;
      // Real delays: the name index is looked at as often as in the app.
      const context: AdapterContext = {
        emit(batch, reported) {
          outputs.push(...batch);
          if (reported !== undefined) {
            health = reported;
          }
        },
        timings: () => SETTINGS_DEFAULTS,
        wallNow: Date.now,
        setTimer: (run, delayMs) => setTimeout(run, delayMs),
        clearTimer: (handle) => {
          clearTimeout(handle as ReturnType<typeof setTimeout>);
        },
      };
      const adapter = createCodexAdapter({
        root,
        indexFile,
        fs: recording.fs,
      });
      adapter.start(context);
      try {
        await vi.waitFor(
          () => {
            expect(
              outputs.some((output) => output.type === 'sync.ready'),
              diagnose(outputs, health),
            ).toBe(true);
          },
          { timeout: REAL_WATCH_WAIT_MS, interval: 20 },
        );
      } finally {
        await stopReal(adapter);
      }

      expect(fingerprintFiles(tmp)).toStrictEqual(before);
      // The rollout and the name index were read; nothing else was opened.
      expect(recording.openedFiles()).toStrictEqual(new Set([INDEX, ROLLOUT]));
      expect(recording.openedWith()).toStrictEqual(new Set(['r']));
      expect(recording.called()).toStrictEqual(
        new Set([
          'readdirSync',
          'statSync',
          'realpathSync',
          'openSync',
          'fstatSync',
          'readSync',
          'closeSync',
        ]),
      );
      // What it read is the fixture thread, replayed, and nothing else.
      expect(outputs).toStrictEqual([...REPLAYED, SYNC_READY]);
      expect(health).toBe('ok');
    },
    REAL_WATCH_TEST_MS,
  );

  it(
    'after the sync it reads an append, and a rollout in a day folder made since; still it only reads',
    async () => {
      const recording = recordingFs();
      const { adapter, outputs, state } = await startReal(
        createCodexAdapter({ root, indexFile, fs: recording.fs }),
      );
      /** A thread started on a day whose folder is not there yet. */
      const nextRollout = path.join(
        'sessions',
        '2026',
        '01',
        '02',
        `rollout-2026-01-02T00-00-00-${THREAD_2}.jsonl`,
      );
      /** When the append and the new rollout were written. */
      let appended = 0;
      let started = 0;
      /** What the append added to the rollout. */
      let thirdTurn = '';
      /** Every file, once both were written. */
      let written: string[] = [];
      try {
        expect(outputs).toStrictEqual([...REPLAYED, SYNC_READY]);

        // (a) An append to the rollout: a third turn starts now.
        appended = Date.now();
        thirdTurn = jsonl([
          {
            timestamp: iso(appended, 0),
            type: 'event_msg',
            payload: { type: 'task_started', turn_id: 'turn_3' },
          },
        ]);
        appendFileSync(rolloutFile, thirdTurn);
        await arrives(
          outputs,
          (output) =>
            output.sessionKey === KEY &&
            output.type === 'turn.start' &&
            output.replay !== true,
        );

        // (b) The new thread's rollout, in its new day folder.
        started = Date.now();
        mkdirSync(path.dirname(path.join(tmp, nextRollout)));
        writeFileSync(
          path.join(tmp, nextRollout),
          jsonl([
            {
              timestamp: iso(started, 0),
              type: 'session_meta',
              payload: {
                id: THREAD_2,
                session_id: THREAD_2,
                timestamp: iso(started, 0),
                ...CLI,
              },
            },
            {
              timestamp: iso(started, 5),
              type: 'event_msg',
              payload: { type: 'task_started', turn_id: 'turn_1' },
            },
          ]),
        );
        written = fingerprintFiles(tmp);
        await arrives(
          outputs,
          (output) =>
            output.sessionKey === KEY_2 &&
            output.type === 'turn.start' &&
            output.replay !== true,
        );
      } finally {
        await stopReal(adapter);
      }

      // Both were read as they are, live; the old thread keeps the name
      // index's name, the new one has its working folder's.
      expect(outputs.slice(REPLAYED.length + 1)).toStrictEqual([
        eventOf(KEY, appended, 'turn.start'),
        eventOf(KEY, appended, 'session.meta', { displayName: NAME }),
        eventOf(KEY_2, started, 'session.start'),
        eventOf(KEY_2, started, 'session.meta', { displayName: FOLDER }),
        eventOf(KEY_2, started, 'activity'),
        eventOf(KEY_2, started + 5, 'turn.start'),
        eventOf(KEY_2, started + 5, 'session.meta', { displayName: FOLDER }),
      ]);
      expect(state.health).toBe('ok');
      // Reading them changed nothing: the three files are as they were
      // written, and no other is there.
      expect(written.map((print) => print.split(' ')[0])).toStrictEqual([
        INDEX,
        ROLLOUT,
        nextRollout,
      ]);
      expect(fingerprintFiles(tmp)).toStrictEqual(written);
      expect(readFileSync(rolloutFile, 'utf8')).toBe(
        readFileSync(path.join(FIXTURES, ROLLOUT), 'utf8') + thirdTurn,
      );
      // And only they were opened, to read.
      expect(recording.openedFiles()).toStrictEqual(
        new Set([INDEX, ROLLOUT, nextRollout]),
      );
      expect(recording.openedWith()).toStrictEqual(new Set(['r']));
    },
    REAL_WATCH_TEST_MS,
  );
});
