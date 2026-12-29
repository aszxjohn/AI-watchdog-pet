/**
 * NFR1, "a certain state change shows within 2 seconds" (Epic 2 retro B10),
 * as far as main decides it. The real Claude Code, Gemini CLI and Cursor
 * adapters read synthetic records in a temporary HOME (fake watchers, a
 * fake clock), wired to main/detection, main/pool's assigner and StageView
 * in main.ts's order, with two fake windows subscribed (the panels and the
 * overlay). On that clock:
 *
 * - a record the watcher reports reaches both windows within the call that
 *   reports it: nothing in between waits on a timer;
 * - a record no change was reported for shows TRAILING_READ_MS after the
 *   read before it;
 * - what a status file says, and its process ending, show within
 *   STATUS_FILE_POLL_MS; a status file that could not be read (caught half
 *   written) shows one read later.
 *
 * What only real Electron shows (how long the system takes to report a
 * change, the IPC, the panel's render) is measured by
 * test/e2e/nfr1-latency.spec.ts. Its recorder, and what finds and sums up
 * its samples, are tested here too.
 */
import nodeFs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createClaudeCodeAdapter } from '../../src/main/detection/adapters/claude-code/claude-code';
import type { StatusFs } from '../../src/main/detection/adapters/claude-code/status-files';
import { createCursorAdapter } from '../../src/main/detection/adapters/cursor/cursor';
import { createGeminiAdapter } from '../../src/main/detection/adapters/gemini/gemini';
import {
  createDetection,
  type Detection,
} from '../../src/main/detection/detection';
import { createAssigner } from '../../src/main/pool/assign';
import { loadPool } from '../../src/main/pool/store';
import { createStageView } from '../../src/main/stage-view/stage-view';
import { createWindowsStageSource } from '../../src/main/windows/stage-sources';
import {
  STATUS_FILE_POLL_MS,
  TRAILING_READ_MS,
} from '../../src/shared/constants';
import type { SessionKey } from '../../src/shared/detection-events';
import type { StageSession, StageViewDelta } from '../../src/shared/stage-view';
import { fakeClock, type FakeClock } from '../helpers/fake-clock';
import * as fake from '../helpers/fake-electron';
import { fakeSettings } from '../helpers/fake-settings';
import { fakeWatcher } from '../helpers/jsonl-adapter';
import {
  firstAt,
  latencyFileProblems,
  MEASURED_SOURCES,
  mergeLatencyFile,
  NFR1_BUDGET_MS,
  recordInPage,
  resultLines,
  resultOf,
  rowShown,
  sessionShown,
  spreadOf,
  type LatencyFile,
  type LatencyRun,
  type RecorderEntry,
  type Sample,
} from '../helpers/nfr1-latency';
import {
  createSyntheticLog,
  makeRecordRoots,
  recordRootsOf,
  STEP_STATES,
  writeStatusFile,
  type SyntheticLog,
  type SyntheticSource,
  type SyntheticStep,
} from '../helpers/synthetic-sessions';

vi.mock('electron', () => import('../helpers/fake-electron'));

const SECOND = 1000;

const SOURCES: readonly SyntheticSource[] = ['claude-code', 'gemini', 'cursor'];

/** A turn, from a prompt's `thinking` back to it. */
const TURN: readonly SyntheticStep[] = [
  'tool-start',
  'tool-end',
  'turn-end',
  'prompt',
];

/** The process that has the Claude Code session, in the tests' eyes. */
const PID = 4242;

// ---------------------------------------------------------------------------
// The adapters, main/detection, the assigner and StageView on a fake clock.

describe('main: from a record to both windows', () => {
  let home: string;
  let clock: FakeClock;
  let alive: Set<number>;
  let detection: Detection | undefined;

  beforeEach(() => {
    // Resolved: the adapters watch their folders' real paths.
    home = nodeFs.realpathSync(
      nodeFs.mkdtempSync(path.join(os.tmpdir(), 'awp-nfr1-')),
    );
    makeRecordRoots(home);
    clock = fakeClock();
    alive = new Set();
    detection = undefined;
    for (const level of ['info', 'warn', 'error'] as const) {
      vi.spyOn(console, level).mockImplementation(() => {});
    }
    // main/pool's store flushes on a global timer: it never fires here.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    detection?.stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
    nodeFs.rmSync(home, { recursive: true, force: true });
  });

  /**
   * A session of `source` with one prompt, dated now. Claude Code's has a
   * running process with a `busy` status file, as a real one does (without
   * one, a session found at start is held back).
   */
  function session(source: SyntheticSource, project = 'nfr1'): SyntheticLog {
    const log = createSyntheticLog(home, source, project, { at: clock.wall() });
    if (source === 'claude-code') {
      alive.add(PID);
      writeStatusFile(
        home,
        log.sessionKey,
        PID,
        { status: 'busy' },
        { at: clock.wall() },
      );
    }
    return log;
  }

  /**
   * Starts the three adapters, main/detection, the assigner and StageView,
   * wired in main.ts's order, with the panels and the overlay windows
   * subscribed.
   */
  function start(statusFs?: StatusFs) {
    fake.resetFakeElectron();
    const roots = recordRootsOf(home);
    const watchers = {
      'claude-code': fakeWatcher(),
      gemini: fakeWatcher(),
      cursor: fakeWatcher(),
    } satisfies Record<SyntheticSource, ReturnType<typeof fakeWatcher>>;
    const settings = fakeSettings();
    const started = createDetection({
      settings,
      monotonic: clock.monotonic,
      wall: clock.wall,
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
      adapters: [
        createClaudeCodeAdapter({
          root: roots.claudeProjects,
          watch: watchers['claude-code'].watch,
          statusRoot: roots.claudeSessions,
          statusFs,
          isAlive: (pid) => alive.has(pid),
        }),
        createGeminiAdapter({
          root: roots.geminiTmp,
          watch: watchers.gemini.watch,
        }),
        createCursorAdapter({
          root: roots.cursorProjects,
          watch: watchers.cursor.watch,
          // No folder is named after a project: its name stays as it is.
          stat: () => {
            throw Object.assign(new Error('missing'), { code: 'ENOENT' });
          },
          platform: 'darwin',
        }),
      ],
    });
    detection = started;
    const packs = {
      get: () => ({ packs: { installed: [] } }),
      onChange: () => () => {},
    };
    const assigner = createAssigner({
      detection: started,
      store: loadPool({
        file: path.join(home, 'assignments.json'),
        now: clock.wall,
      }),
      settings,
      packs,
    });
    started.onSynced((reported, unconfirmed) => {
      assigner.sync(reported, unconfirmed);
    });
    const hub = createStageView({
      settings,
      windows: createWindowsStageSource(),
      assigner,
      packs,
      packImport: {
        get: () => ({ packImport: { phase: 'idle' } }),
        onChange: () => () => {},
      },
      packExport: {
        get: () => ({ packExport: { phase: 'idle' } }),
        onChange: () => () => {},
      },
      characters: {
        get: () => ({ characters: {} }),
        onChange: () => () => {},
      },
    });
    assigner.watchPool();
    const windows = [
      fake.createFakeWebContents(1, 'app://panels/index.html', false),
      fake.createFakeWebContents(2, 'app://overlay/index.html', false),
    ].map((contents) => ({
      contents,
      subscribed: hub.subscribe(contents).view.sessions,
    }));

    /** The sessions a window was last told of. */
    const sessionsOf = ({
      contents,
      subscribed,
    }: (typeof windows)[number]): readonly StageSession[] =>
      contents.sent
        .map(({ args }) => args[0] as StageViewDelta)
        .findLast((delta) => delta.sections.sessions !== undefined)?.sections
        .sessions ?? subscribed;

    return {
      /** Every watcher's initial scan is done: the adapters replay. */
      ready() {
        for (const watcher of Object.values(watchers)) {
          watcher.on().ready();
        }
      },
      /** The watcher of `log`'s source reports that its file changed. */
      changed(log: SyntheticLog) {
        watchers[log.source].on().changed(log.file);
      },
      /** The watcher of `log`'s source reports its file as new. */
      added(log: SyntheticLog) {
        watchers[log.source].on().added(log.file);
      },
      /**
       * What each window (the panels, then the overlay) was last told of
       * the session: `<state> <confidence>`, or `gone`.
       */
      shown(sessionKey: SessionKey): string[] {
        return windows.map((window) => {
          const found = sessionsOf(window).find(
            (each) => each.sessionKey === sessionKey,
          );
          return found === undefined
            ? 'gone'
            : `${found.state} ${found.confidence}`;
        });
      },
      /**
       * The name each window (the panels, then the overlay) was last told
       * the session has; undefined when it is not listed.
       */
      named(sessionKey: SessionKey): (string | null | undefined)[] {
        return windows.map(
          (window) =>
            sessionsOf(window).find((each) => each.sessionKey === sessionKey)
              ?.displayName,
        );
      },
      /** How many pushes each window got. */
      pushes: () => windows.map(({ contents }) => contents.sent.length),
    };
  }

  /** Both windows show `text`. */
  const both = (text: string): string[] => [text, text];

  describe.each(SOURCES)('%s', (source) => {
    it('每一步: a record the watcher reports reaches both windows within that call, read not guessed', () => {
      const log = session(source);
      const stage = start();
      stage.ready();
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('thinking exact'));
      // The end-to-end measurement finds the panel's row by this name.
      expect(stage.named(log.sessionKey)).toStrictEqual(both(log.name));

      for (const step of TURN) {
        clock.advance(SECOND);
        log.append(step, { at: clock.wall() });
        const before = stage.pushes();

        stage.changed(log);

        // The clock has not moved, so no timer ran: the new state went out
        // within the call.
        expect(stage.shown(log.sessionKey), step).toStrictEqual(
          both(`${STEP_STATES[step]} exact`),
        );
        for (const [index, count] of stage.pushes().entries()) {
          expect(count, step).toBeGreaterThan(before[index]);
        }
      }
    });

    it('新的 session: a record file made while running shows in both windows within the call that reports it', () => {
      session(source);
      const stage = start();
      stage.ready();
      clock.advance(SECOND);

      const fresh = createSyntheticLog(home, source, 'nfr1-new', {
        at: clock.wall(),
      });
      expect(stage.shown(fresh.sessionKey)).toStrictEqual(both('gone'));
      stage.added(fresh);

      expect(stage.shown(fresh.sessionKey)).toStrictEqual(
        both('thinking exact'),
      );
      expect(stage.named(fresh.sessionKey)).toStrictEqual(both(fresh.name));
    });

    it(`通知漏掉: a record no change is reported for shows ${TRAILING_READ_MS} ms after the read before it, not sooner`, () => {
      const log = session(source);
      const stage = start();
      stage.ready();
      clock.advance(SECOND);
      log.append('tool-start', { at: clock.wall() });
      stage.changed(log);
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('working exact'));

      // Written 20 ms later; the watcher drops its change (chokidar reports
      // one change per file per 50 ms).
      const gap = 20;
      clock.advance(gap);
      log.append('turn-end', { at: clock.wall() });
      clock.advance(TRAILING_READ_MS - gap - 1);
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('working exact'));

      clock.advance(1);
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('done exact'));
    });
  });

  describe('claude-code status files', () => {
    it(`要你決定: what the status file says shows at the next read, ${STATUS_FILE_POLL_MS} ms at most, and is over one read after it says busy`, () => {
      const log = session('claude-code');
      const stage = start();
      stage.ready();
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('thinking exact'));

      // Written right after a read: the longest wait.
      writeStatusFile(
        home,
        log.sessionKey,
        PID,
        { status: 'waiting', waitingFor: 'input needed' },
        { at: clock.wall() },
      );
      clock.advance(STATUS_FILE_POLL_MS - 1);
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('thinking exact'));
      clock.advance(1);
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('decision exact'));

      writeStatusFile(
        home,
        log.sessionKey,
        PID,
        { status: 'busy' },
        { at: clock.wall() },
      );
      clock.advance(STATUS_FILE_POLL_MS - 1);
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('decision exact'));
      clock.advance(1);
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('thinking exact'));
    });

    it('要你批准: waiting for anything but input is an approval, read not guessed', () => {
      const log = session('claude-code');
      const stage = start();
      stage.ready();

      writeStatusFile(
        home,
        log.sessionKey,
        PID,
        { status: 'waiting' },
        { at: clock.wall() },
      );
      clock.advance(STATUS_FILE_POLL_MS);

      expect(stage.shown(log.sessionKey)).toStrictEqual(both('approval exact'));
    });

    it(`行程結束: the session leaves both windows at the next read, ${STATUS_FILE_POLL_MS} ms at most`, () => {
      const log = session('claude-code');
      const stage = start();
      stage.ready();
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('thinking exact'));

      alive.delete(PID);
      clock.advance(STATUS_FILE_POLL_MS - 1);
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('thinking exact'));
      clock.advance(1);
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('gone'));
    });

    it(`讀到壞內容: a status file unreadable at a read, and at once again, shows one read later: ${2 * STATUS_FILE_POLL_MS} ms at most`, () => {
      let broken = 0;
      const reads: string[] = [];
      const statusFs: StatusFs = {
        readdirSync: (dir, options) => nodeFs.readdirSync(dir, options),
        statSync: (file) => nodeFs.statSync(file),
        readFileSync(file, encoding) {
          if (broken > 0) {
            broken -= 1;
            reads.push('broken');
            // As a file caught half written.
            return '{';
          }
          reads.push('whole');
          return nodeFs.readFileSync(file, encoding);
        },
      };
      const log = session('claude-code');
      const stage = start(statusFs);
      stage.ready();
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('thinking exact'));

      writeStatusFile(
        home,
        log.sessionKey,
        PID,
        { status: 'waiting', waitingFor: 'input needed' },
        { at: clock.wall() },
      );
      // The next read, and the one it tries at once after it.
      broken = 2;
      reads.length = 0;
      clock.advance(2 * STATUS_FILE_POLL_MS - 1);
      expect(reads).toStrictEqual(['broken', 'broken']);
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('thinking exact'));

      clock.advance(1);
      expect(reads).toStrictEqual(['broken', 'broken', 'whole']);
      expect(stage.shown(log.sessionKey)).toStrictEqual(both('decision exact'));
    });
  });
});

// ---------------------------------------------------------------------------
// What main may wait, against NFR1.

describe('the waits main is built with, against NFR1', () => {
  it(`the read that makes up for a dropped change (${TRAILING_READ_MS} ms) is within ${NFR1_BUDGET_MS} ms`, () => {
    expect(TRAILING_READ_MS).toBeLessThan(NFR1_BUDGET_MS);
  });

  it(`a status file is read every ${STATUS_FILE_POLL_MS} ms: within ${NFR1_BUDGET_MS} ms`, () => {
    expect(STATUS_FILE_POLL_MS).toBeLessThan(NFR1_BUDGET_MS);
  });

  it('a status file unreadable at one read shows at the next: not over NFR1, with nothing to spare', () => {
    expect(2 * STATUS_FILE_POLL_MS).toBeLessThanOrEqual(NFR1_BUDGET_MS);
  });
});

// ---------------------------------------------------------------------------
// Synthetic sessions.

describe('synthetic sessions', () => {
  let home: string;

  beforeEach(() => {
    home = nodeFs.mkdtempSync(path.join(os.tmpdir(), 'awp-nfr1-synthetic-'));
  });

  afterEach(() => {
    nodeFs.rmSync(home, { recursive: true, force: true });
  });

  it('makeRecordRoots makes the four folders the adapters read', () => {
    const roots = makeRecordRoots(home);

    expect(roots).toStrictEqual(recordRootsOf(home));
    expect(
      Object.values(roots).map((folder) => path.relative(home, folder)),
    ).toStrictEqual([
      path.join('.claude', 'projects'),
      path.join('.claude', 'sessions'),
      path.join('.gemini', 'tmp'),
      path.join('.cursor', 'projects'),
    ]);
    for (const folder of Object.values(roots)) {
      expect(nodeFs.statSync(folder).isDirectory()).toBe(true);
    }
  });

  it.each(SOURCES)(
    '%s: each step is one whole line appended; the key and the name are the session’s',
    (source) => {
      const log = createSyntheticLog(home, source, 'nfr1-project');
      const linesNow = () =>
        nodeFs.readFileSync(log.file, 'utf8').split('\n').slice(0, -1);
      const first = linesNow();
      // Gemini CLI's chat log starts with its header.
      expect(first).toHaveLength(source === 'gemini' ? 2 : 1);

      for (const step of TURN) {
        log.append(step);
      }

      const lines = linesNow();
      expect(lines).toHaveLength(first.length + TURN.length);
      expect(lines.slice(0, first.length)).toStrictEqual(first);
      for (const line of lines) {
        expect(JSON.parse(line)).toBeTypeOf('object');
      }
      expect(nodeFs.readFileSync(log.file, 'utf8').endsWith('\n')).toBe(true);
      expect(log.sessionKey.startsWith(`${source}:`)).toBe(true);
      expect(log.name).toBe('nfr1-project');
      expect(log.file.startsWith(home)).toBe(true);
    },
  );

  it.each(SOURCES)(
    '%s: a time given dates the file too; tool-end with no tool call open throws',
    (source) => {
      const at = Date.UTC(2026, 0, 2, 3, 4, 5);
      const log = createSyntheticLog(home, source, 'nfr1-project', { at });
      expect(nodeFs.statSync(log.file).mtimeMs).toBe(at);

      log.append('tool-start', { at: at + SECOND });
      expect(nodeFs.statSync(log.file).mtimeMs).toBe(at + SECOND);

      log.append('tool-end');
      expect(() => log.append('tool-end')).toThrow('no tool call open');
    },
  );

  it('gemini: tool-end is the message of tool-start written again as it was, with its tool calls dated later', () => {
    const at = Date.UTC(2026, 0, 2, 3, 4, 5);
    const log = createSyntheticLog(home, 'gemini', 'nfr1-project', { at });
    log.append('tool-start', { at: at + SECOND });
    log.append('tool-end', { at: at + 2 * SECOND });

    const [begun, ended] = nodeFs
      .readFileSync(log.file, 'utf8')
      .split('\n')
      .slice(-3, -1)
      .map(
        (line) =>
          JSON.parse(line) as {
            type: string;
            id: string;
            timestamp: string;
            toolCalls?: { timestamp: string }[];
          },
      );
    expect(begun.type).toBe('gemini');
    expect(begun.timestamp).toBe(new Date(at + SECOND).toISOString());
    expect(begun.toolCalls).toBeUndefined();
    expect(ended.type).toBe('gemini');
    expect(ended.id).toBe(begun.id);
    expect(ended.timestamp).toBe(begun.timestamp);
    expect(ended.toolCalls?.map((call) => call.timestamp)).toStrictEqual([
      new Date(at + 2 * SECOND).toISOString(),
    ]);
  });

  it('the real home folder is refused: nothing is written into it', () => {
    // The home the helper is told of is this test's folder: were it not
    // refused, the files would land here, not in a real home.
    vi.spyOn(os, 'homedir').mockReturnValue(home);
    try {
      expect(() => makeRecordRoots(home)).toThrow('not in the real home');
      expect(() => createSyntheticLog(home, 'cursor', 'nfr1-project')).toThrow(
        'not in the real home',
      );
      expect(() =>
        writeStatusFile(home, 'claude-code:nfr1', 77, { status: 'busy' }),
      ).toThrow('not in the real home');
      expect(nodeFs.readdirSync(home)).toStrictEqual([]);

      // A folder under it is none of the real home.
      const under = path.join(home, 'made-by-a-test');
      expect(makeRecordRoots(under)).toStrictEqual(recordRootsOf(under));
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('a project that is not letters, digits and - is refused: nothing is written', () => {
    expect(() => createSyntheticLog(home, 'cursor', '../outside')).toThrow(
      'letters, digits and -',
    );
    expect(nodeFs.readdirSync(home)).toStrictEqual([]);
  });

  it('writeStatusFile writes <pid>.json for a Claude Code session only', () => {
    const at = Date.UTC(2026, 0, 2, 3, 4, 5);
    const log = createSyntheticLog(home, 'claude-code', 'nfr1-project');

    writeStatusFile(
      home,
      log.sessionKey,
      77,
      { status: 'waiting', waitingFor: 'input needed' },
      { at },
    );

    const file = path.join(recordRootsOf(home).claudeSessions, '77.json');
    expect(JSON.parse(nodeFs.readFileSync(file, 'utf8'))).toStrictEqual({
      pid: 77,
      sessionId: log.sessionKey.slice('claude-code:'.length),
      status: 'waiting',
      waitingFor: 'input needed',
      statusUpdatedAt: at,
    });
    const gemini = createSyntheticLog(home, 'gemini', 'nfr1-project');
    expect(() =>
      writeStatusFile(home, gemini.sessionKey, 78, { status: 'busy' }),
    ).toThrow('only Claude Code');
  });
});

// ---------------------------------------------------------------------------
// Finding a state in the recorder's log.

const view = (
  at: number,
  ...sessions: [key: string, state: string, confidence?: string][]
): RecorderEntry => ({
  kind: 'view',
  at,
  rev: at,
  sessions: sessions.map(([sessionKey, state, confidence = 'exact']) => ({
    sessionKey,
    state,
    confidence,
    displayName: null,
  })),
});

const rows = (
  at: number,
  ...list: [source: string, name: string, state: string][]
): RecorderEntry => ({
  kind: 'rows',
  at,
  rows: list.map(([source, name, state]) => ({ source, name, state })),
});

describe('sessionShown', () => {
  it('a StageView that lists the session in that state, read not guessed', () => {
    const entry = view(1, ['cursor:a', 'working'], ['cursor:b', 'done']);

    expect(sessionShown(entry, 'cursor:a', 'working')).toBe(true);
    expect(sessionShown(entry, 'cursor:a', 'done')).toBe(false);
    expect(sessionShown(entry, 'cursor:c', 'working')).toBe(false);
    expect(
      sessionShown(
        view(1, ['cursor:a', 'approval', 'inferred']),
        'cursor:a',
        'approval',
      ),
    ).toBe(false);
  });

  it('with no state: a StageView that does not list the session', () => {
    const entry = view(1, ['cursor:a', 'working']);

    expect(sessionShown(entry, 'cursor:b', null)).toBe(true);
    expect(sessionShown(entry, 'cursor:a', null)).toBe(false);
    expect(sessionShown(view(1), 'cursor:a', null)).toBe(true);
  });

  it('a reading of the table is no StageView', () => {
    expect(sessionShown(rows(1), 'cursor:a', null)).toBe(false);
  });
});

describe('rowShown', () => {
  const table = rows(
    1,
    ['Claude Code', 'nfr1', 'thinking'],
    ['Claude Code', 'other', 'done'],
    ['Claude Code', 'nfr1', 'working'],
    ['Cursor', 'nfr1', 'done'],
  );

  it('the nth row of that source and name, in that state', () => {
    const first = { source: 'Claude Code', name: 'nfr1', nth: 0 };
    const second = { source: 'Claude Code', name: 'nfr1', nth: 1 };

    expect(rowShown(table, first, 'thinking')).toBe(true);
    expect(rowShown(table, first, 'working')).toBe(false);
    expect(rowShown(table, second, 'working')).toBe(true);
    expect(
      rowShown(table, { source: 'Cursor', name: 'nfr1', nth: 0 }, 'done'),
    ).toBe(true);
    expect(
      rowShown(table, { source: 'Gemini CLI', name: 'nfr1', nth: 0 }, 'done'),
    ).toBe(false);
  });

  it('with no state: a reading that has no such row', () => {
    expect(
      rowShown(table, { source: 'Claude Code', name: 'nfr1', nth: 2 }, null),
    ).toBe(true);
    expect(
      rowShown(table, { source: 'Claude Code', name: 'nfr1', nth: 1 }, null),
    ).toBe(false);
    expect(
      rowShown(rows(1), { source: 'Cursor', name: 'nfr1', nth: 0 }, null),
    ).toBe(true);
  });

  it('a StageView is no reading of the table', () => {
    expect(
      rowShown(view(1), { source: 'Cursor', name: 'nfr1', nth: 0 }, null),
    ).toBe(false);
  });
});

describe('firstAt', () => {
  it('when the first entry that shows it was logged; null when none does', () => {
    const entries = [
      view(10, ['cursor:a', 'thinking']),
      view(20, ['cursor:a', 'working']),
      view(30, ['cursor:a', 'working']),
    ];

    expect(
      firstAt(entries, (entry) => sessionShown(entry, 'cursor:a', 'working')),
    ).toBe(20);
    expect(
      firstAt(entries, (entry) => sessionShown(entry, 'cursor:a', 'done')),
    ).toBeNull();
    expect(firstAt([], () => true)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Summing up samples.

const sample = (
  kind: Sample['kind'],
  panelsView: number,
  overlayView: number,
  panelRow: number,
  writtenAt = 1_000_000,
): Sample => ({
  kind,
  step: 'tool-start',
  expected: 'working',
  writtenAt,
  panelsViewAt: writtenAt + panelsView,
  overlayViewAt: writtenAt + overlayView,
  panelRowAt: writtenAt + panelRow,
});

describe('spreadOf', () => {
  it('count, min, median and max; the median of an even count is the mean of the middle two', () => {
    expect(spreadOf([30, 10, 20])).toStrictEqual({
      count: 3,
      min: 10,
      median: 20,
      max: 30,
    });
    expect(spreadOf([40, 10, 30, 21])).toStrictEqual({
      count: 4,
      min: 10,
      median: 25.5,
      max: 40,
    });
    expect(spreadOf([7])).toStrictEqual({
      count: 1,
      min: 7,
      median: 7,
      max: 7,
    });
  });

  it('none: null; the values are left in their order', () => {
    const values = [3, 1, 2];

    expect(spreadOf([])).toBeNull();
    spreadOf(values);
    expect(values).toStrictEqual([3, 1, 2]);
  });
});

describe('resultOf', () => {
  it('each latency is a time in the window minus the write’s, in all and by kind', () => {
    const samples = [
      sample('single', 10, 11, 14),
      sample('single', 20, 22, 26, 2_000_000),
      sample('burst', 90, 91, 95, 3_000_000),
    ];

    const result = resultOf(samples);

    expect(result.samples).toStrictEqual(samples);
    expect(result.all).toStrictEqual({
      panelsView: { count: 3, min: 10, median: 20, max: 90 },
      overlayView: { count: 3, min: 11, median: 22, max: 91 },
      panelRow: { count: 3, min: 14, median: 26, max: 95 },
    });
    expect(Object.keys(result.byKind)).toStrictEqual(['single', 'burst']);
    expect(result.byKind.single?.panelRow).toStrictEqual({
      count: 2,
      min: 14,
      median: 20,
      max: 26,
    });
    expect(result.byKind.burst?.panelsView).toStrictEqual({
      count: 1,
      min: 90,
      median: 90,
      max: 90,
    });
    expect(result.withinBudget).toBe(true);
  });

  it(`within budget up to ${NFR1_BUDGET_MS} ms; one latency over it is not`, () => {
    expect(
      resultOf([sample('status', 5, 5, NFR1_BUDGET_MS)]).withinBudget,
    ).toBe(true);
    expect(
      resultOf([sample('status', 5, 5, 6), sample('status', 5, 2001, 6)])
        .withinBudget,
    ).toBe(false);
  });

  it('no sample: throws', () => {
    expect(() => resultOf([])).toThrow('no sample');
  });
});

describe('resultLines', () => {
  it('one line for the source, one per kind it has; min/median/max in ms', () => {
    const lines = resultLines(
      'gemini',
      resultOf([
        sample('single', 10, 11, 14),
        sample('single', 21, 22, 25),
        sample('new-project', 300, 301, 305),
      ]),
    );

    expect(lines).toStrictEqual([
      '[nfr1] gemini n=3: panel row 14/25/305 ms; StageView in panels 10/21/300 ms, in overlay 11/22/301 ms; within 2000 ms: yes',
      '[nfr1] gemini single n=2: panel row 14/19.5/25 ms; StageView in panels 10/15.5/21 ms, in overlay 11/16.5/22 ms',
      '[nfr1] gemini new-project n=1: panel row 305/305/305 ms; StageView in panels 300/300/300 ms, in overlay 301/301/301 ms',
    ]);
  });

  it('over the budget: says NO', () => {
    const [line] = resultLines(
      'cursor',
      resultOf([sample('single', 10, 11, 2500)]),
    );

    expect(line.endsWith('within 2000 ms: NO')).toBe(true);
  });
});

describe('the result file', () => {
  const run: LatencyRun = {
    platform: 'darwin',
    arch: 'arm64',
    ci: false,
    measuredAt: '2026-12-24T00:00:00.000Z',
  };
  const result = resultOf([sample('single', 10, 11, 14)]);

  it('mergeLatencyFile: a first source begins the file; a later one keeps the others', () => {
    const first = mergeLatencyFile(null, run, 'gemini', result);
    expect(first).toStrictEqual({
      schema: 1,
      budgetMs: NFR1_BUDGET_MS,
      ...run,
      sources: { gemini: result },
    });

    const later = { ...run, measuredAt: '2026-12-24T00:01:00.000Z' };
    const other = resultOf([sample('burst', 90, 91, 95)]);
    const second = mergeLatencyFile(first, later, 'cursor', other);
    expect(second.measuredAt).toBe(later.measuredAt);
    expect(second.sources).toStrictEqual({ gemini: result, cursor: other });

    const again = mergeLatencyFile(second, later, 'gemini', other);
    expect(again.sources).toStrictEqual({ gemini: other, cursor: other });
  });

  it('mergeLatencyFile: a file of another platform, or of a CI run, is not carried on', () => {
    const first = mergeLatencyFile(null, run, 'gemini', result);

    for (const other of [
      { ...run, platform: 'win32' },
      { ...run, arch: 'x64' },
      { ...run, ci: true },
    ]) {
      expect(
        mergeLatencyFile(first, other, 'cursor', result).sources,
      ).toStrictEqual({ cursor: result });
    }
  });

  it('mergeLatencyFile: a file of another layout is not carried on', () => {
    const first = mergeLatencyFile(null, run, 'gemini', result);
    const older = { ...first, schema: 0 } as unknown as LatencyFile;

    expect(mergeLatencyFile(older, run, 'cursor', result)).toStrictEqual({
      schema: 1,
      budgetMs: NFR1_BUDGET_MS,
      ...run,
      sources: { cursor: result },
    });
  });

  it('latencyFileProblems: none when every measured source has its samples and spreads', () => {
    let file = mergeLatencyFile(null, run, MEASURED_SOURCES[0], result);
    for (const source of MEASURED_SOURCES.slice(1)) {
      file = mergeLatencyFile(file, run, source, result);
    }

    // As the test reads it back.
    expect(latencyFileProblems(JSON.parse(JSON.stringify(file)))).toStrictEqual(
      [],
    );
  });

  it('latencyFileProblems: names the source not measured, the missing time and the missing number', () => {
    let file = mergeLatencyFile(null, run, 'gemini', result);
    file = mergeLatencyFile(file, run, 'cursor', {
      ...result,
      samples: [],
    });
    const broken = JSON.parse(
      JSON.stringify(
        mergeLatencyFile(file, run, 'claude-code-transcript', result),
      ),
    ) as {
      sources: Record<
        string,
        { samples: Record<string, unknown>[]; all: Record<string, unknown> }
      >;
    };
    delete broken.sources['claude-code-transcript'].samples[0].panelRowAt;
    broken.sources['claude-code-transcript'].all.overlayView = { count: 1 };

    expect(latencyFileProblems(broken)).toStrictEqual([
      'claude-code-transcript: sample 0 has no panelRowAt',
      'claude-code-transcript: overlayView has no min',
      'claude-code-transcript: overlayView has no median',
      'claude-code-transcript: overlayView has no max',
      'claude-code-status-file: not measured',
      'cursor: no samples',
    ]);
    expect(latencyFileProblems(null)).toStrictEqual([
      'the file has no sources',
    ]);
    expect(latencyFileProblems({ sources: [] })).toStrictEqual([
      'the file has no sources',
    ]);
  });
});

// ---------------------------------------------------------------------------
// The recorder, run from its text as page.evaluate runs it, in a made-up
// window: a StageView subscription, a document and a MutationObserver.

describe('recordInPage', () => {
  interface Cell {
    readonly textContent: string | null;
    readonly firstChild?: { readonly textContent: string | null } | null;
  }
  interface TableRow {
    readonly children: Cell[];
    readonly dataset: Record<string, string | undefined>;
  }
  interface Snapshot {
    readonly rev: number;
    readonly view: { readonly sessions: readonly Record<string, unknown>[] };
  }

  const ROOT = { nodeName: 'HTML' };
  let table: TableRow[];
  let selectors: string[];
  let listeners: ((snapshot: Snapshot) => void)[];
  let observers: {
    readonly callback: () => void;
    readonly observed: { target: unknown; options: unknown }[];
  }[];
  let now: number;

  /**
   * The function from its text, in the global scope: all page.evaluate
   * keeps of it. Anything of this module it named would not be there.
   */
  const inPage = (withRows: boolean): void => {
    (
      new Function(
        `return (${String(recordInPage)}).apply(null, arguments);`,
      ) as (withRows: boolean) => void
    )(withRows);
  };

  const page = () =>
    globalThis as unknown as { awpNfr1?: { entries: RecorderEntry[] } };
  const logged = (): RecorderEntry[] => page().awpNfr1?.entries ?? [];

  /** A table row: 鎖定, 來源, 名稱 (with a mark after the name), then the rest. */
  const tableRow = (
    source: string,
    name: string,
    state: string,
    mark = '',
  ): TableRow => ({
    children: [
      { textContent: '' },
      { textContent: source },
      { textContent: `${name}${mark}`, firstChild: { textContent: name } },
      { textContent: state },
    ],
    dataset: { state },
  });

  beforeEach(() => {
    table = [];
    selectors = [];
    listeners = [];
    observers = [];
    now = 5_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    vi.stubGlobal('awp', {
      stageView: {
        subscribe(listener: (snapshot: Snapshot) => void) {
          listeners.push(listener);
          return () => {};
        },
      },
    });
    vi.stubGlobal('document', {
      documentElement: ROOT,
      querySelectorAll(selector: string) {
        selectors.push(selector);
        return table;
      },
    });
    vi.stubGlobal(
      'MutationObserver',
      class {
        readonly observed: { target: unknown; options: unknown }[] = [];
        constructor(readonly callback: () => void) {
          observers.push(this);
        }
        observe(target: unknown, options: unknown): void {
          this.observed.push({ target, options });
        }
      },
    );
  });

  afterEach(() => {
    delete page().awpNfr1;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('logs each StageView the window is given: when, its rev, and four fields of each session', () => {
    inPage(false);
    expect(listeners).toHaveLength(1);
    expect(logged()).toStrictEqual([]);

    now = 5_010;
    listeners[0]({
      rev: 7,
      view: {
        sessions: [
          {
            sessionKey: 'gemini:a',
            source: 'gemini',
            displayName: 'nfr1',
            state: 'working',
            confidence: 'exact',
          },
          {
            sessionKey: 'cursor:b',
            source: 'cursor',
            displayName: null,
            state: 'approval',
            confidence: 'inferred',
          },
        ],
      },
    });
    now = 5_020;
    listeners[0]({ rev: 8, view: { sessions: [] } });

    expect(logged()).toStrictEqual([
      {
        kind: 'view',
        at: 5_010,
        rev: 7,
        sessions: [
          {
            sessionKey: 'gemini:a',
            state: 'working',
            confidence: 'exact',
            displayName: 'nfr1',
          },
          {
            sessionKey: 'cursor:b',
            state: 'approval',
            confidence: 'inferred',
            displayName: null,
          },
        ],
      },
      { kind: 'view', at: 5_020, rev: 8, sessions: [] },
    ]);
  });

  it('without rows: no observer, and the table is never read', () => {
    inPage(false);

    expect(observers).toStrictEqual([]);
    expect(selectors).toStrictEqual([]);
  });

  it('with rows: reads the table at once, then logs a reading only when the rows differ', () => {
    table = [tableRow('Cursor', 'nfr1', 'thinking')];
    inPage(true);

    expect(selectors).toStrictEqual(['table.session-table tbody tr']);
    expect(logged()).toStrictEqual([
      {
        kind: 'rows',
        at: 5_000,
        rows: [{ source: 'Cursor', name: 'nfr1', state: 'thinking' }],
      },
    ]);

    // A change elsewhere in the page: the rows are the same.
    now = 5_100;
    observers[0].callback();
    expect(logged()).toHaveLength(1);

    now = 5_200;
    table = [
      tableRow('Cursor', 'nfr1', 'working'),
      tableRow('Cursor', 'nfr1', 'thinking'),
    ];
    observers[0].callback();
    expect(logged().slice(1)).toStrictEqual([
      {
        kind: 'rows',
        at: 5_200,
        rows: [
          { source: 'Cursor', name: 'nfr1', state: 'working' },
          { source: 'Cursor', name: 'nfr1', state: 'thinking' },
        ],
      },
    ]);

    // The table is gone (no session left): logged as no rows.
    now = 5_300;
    table = [];
    observers[0].callback();
    expect(logged().at(-1)).toStrictEqual({
      kind: 'rows',
      at: 5_300,
      rows: [],
    });
  });

  it('with rows: the name is the cell’s first text, without the mark after it; a row that lacks a cell reads empty', () => {
    table = [
      tableRow('Claude Code', 'nfr1', 'done', '已釋放'),
      { children: [], dataset: {} },
    ];
    inPage(true);

    expect(logged()).toStrictEqual([
      {
        kind: 'rows',
        at: 5_000,
        rows: [
          { source: 'Claude Code', name: 'nfr1', state: 'done' },
          { source: '', name: '', state: '' },
        ],
      },
    ]);
  });

  it('with rows: watches the whole document for rows added, removed, renamed or in another state', () => {
    inPage(true);

    expect(observers).toHaveLength(1);
    expect(observers[0].observed).toStrictEqual([
      {
        target: ROOT,
        options: {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['data-state'],
        },
      },
    ]);
  });

  it('a second call changes nothing: one subscription, one observer, the log kept', () => {
    inPage(true);
    listeners[0]({ rev: 1, view: { sessions: [] } });
    const before = logged();
    expect(before).toHaveLength(2);

    inPage(true);
    inPage(false);

    expect(listeners).toHaveLength(1);
    expect(observers).toHaveLength(1);
    expect(logged()).toBe(before);
    expect(logged()).toHaveLength(2);
  });
});
