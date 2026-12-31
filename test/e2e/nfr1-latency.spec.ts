/**
 * NFR1, "a certain state change shows within 2 seconds" (Epic 2 retro B10),
 * measured in real Electron: the production build launched with a temporary
 * HOME that holds synthetic sessions of Claude Code (its transcripts, and
 * the status files of processes this test runs: idle Node.js in place of
 * Claude Code), Gemini CLI and Cursor. A recorder in the panels window and
 * in the overlay window (test/helpers/nfr1-latency recordInPage) logs, by
 * the window's clock, each StageView the window is given and each change
 * of the panel's session table. For each change written here, the latency
 * is that time minus the time taken right before the write.
 *
 * What is measured, per source: single records with nothing written for a
 * while before them; the second of two records written right after one
 * another (its change is reported late or, within the watcher's 50 ms, not
 * at all: then main's read TRAILING_READ_MS after a change gets it); a new
 * session in a project followed already, and in a new project folder; for
 * the status files, a rewrite at stepped moments of main's read every
 * STATUS_FILE_POLL_MS, and the session's process ending.
 *
 * No latency is asserted: a run on a slow machine must not fail for being
 * slow. A test fails only when a state does not show at all within
 * SHOWN_TIMEOUT_MS (in the panel's table, a state that changes by itself
 * may show as what it changed into: see lateRowStateOf). The numbers go to
 * `nfr1-latency/latency.json` in the test results (CI uploads them) and to
 * the output, in lines that start with `[nfr1]`; main's own waits are
 * proven on a fake clock in test/main/nfr1-latency.test.ts.
 *
 * The panel is opened by emitting `activate` in main (see
 * default-pack.spec.ts). No pack is installed: the overlay draws nothing,
 * it is only given StageView. Nothing connects anywhere but the app itself.
 */
import {
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SOURCE_DISPLAY_NAMES } from '../../src/shared/sources';
import type { StateCode } from '../../src/shared/states';
import {
  firstAt,
  latencyFileProblems,
  mergeLatencyFile,
  recordInPage,
  resultLines,
  resultOf,
  rowShown,
  sessionShown,
  type LatencyFile,
  type MeasuredSource,
  type RecorderEntry,
  type RowIdentity,
  type Sample,
  type SampleKind,
} from '../helpers/nfr1-latency';
import {
  createSyntheticLog,
  makeRecordRoots,
  STEP_STATES,
  writeStatusFile,
  type SyntheticLog,
  type SyntheticSource,
  type SyntheticStatus,
  type SyntheticStep,
} from '../helpers/synthetic-sessions';
import {
  closeStage,
  LAUNCH_TIMEOUT_MS,
  launchStage,
  makeDirs,
  pause,
  removeDirs,
  WINDOW_TIMEOUT_MS,
  windowAt,
  type E2eDirs,
} from './helpers';

/**
 * How long a state may take to show before the test fails: far over NFR1,
 * for a slow machine (as status-file.spec.ts).
 */
const SHOWN_TIMEOUT_MS = 20_000;

/** How long the sessions written before the launch may take to show. */
const STARTUP_TIMEOUT_MS = 30_000;

/**
 * The pause before a single record: past the 50 ms in which the watcher
 * reports one change per file, and past main's read TRAILING_READ_MS after
 * a change, so the record goes the plain way (reported, then read).
 */
const SETTLE_MS = 300;

/**
 * Between the two records of a burst: within the watcher's 50 ms, so the
 * second one's change is reported late or not at all.
 */
const BURST_GAP_MS = 20;

/** How often the recorders are read while waiting. */
const POLL_MS = 20;

/** Turns of four single records, per source. */
const CYCLES = 5;

/** Bursts, per source. */
const BURSTS = 5;

/** New sessions in the project followed already, per source. */
const NEW_SESSIONS = 3;

/** Rewrites of the status file. */
const STATUS_SAMPLES = 10;

/**
 * The pause before the status file's first rewrite, and how much longer
 * each next one waits: the rewrites fall at stepped moments of main's read
 * every STATUS_FILE_POLL_MS.
 */
const STATUS_FIRST_MS = 50;
const STATUS_STEP_MS = 100;

/** The pauses before each Claude Code process is ended. */
const PROCESS_END_PAUSES_MS = [150, 450, 750];

/**
 * How long a stand-in process lives when nothing ends it: longer than the
 * four measuring tests may take together, so none is left behind for good
 * when a run is killed before afterAll.
 */
const STAND_IN_LIFE_MS = 60 * 60_000;

/** A turn, from a prompt's `thinking` back to it. */
const TURN: readonly SyntheticStep[] = [
  'tool-start',
  'tool-end',
  'turn-end',
  'prompt',
];

/**
 * The samples of a source whose records a watcher follows: the turns, each
 * burst and the prompt after it, the new sessions and the new project.
 */
const RECORD_SAMPLES = CYCLES * TURN.length + BURSTS * 2 + NEW_SESSIONS + 1;

/**
 * A measuring test's timeout: each of its `samples` may take
 * SHOWN_TIMEOUT_MS, and the pause before it. So a slow machine never fails
 * a test; a state that does not show does.
 */
const timeoutFor = (samples: number): number =>
  samples * (SHOWN_TIMEOUT_MS + 1_000) + 30_000;

/** A session as the measurement looks for it. */
interface Watched {
  readonly sessionKey: string;
  readonly row: RowIdentity;
}

/** A synthetic session and how to find it in the windows. */
interface Session {
  readonly log: SyntheticLog;
  readonly watched: Watched;
}

/** A project of one source, and how many sessions it has so far. */
interface Project {
  readonly source: SyntheticSource;
  readonly name: string;
  sessions: number;
}

/** A Claude Code session with its stand-in process. */
interface LiveSession extends Session {
  readonly child: ChildProcess;
  readonly pid: number;
}

/**
 * What the state `step` leads to changes into by itself, which the panel's
 * table may show in its place; undefined for a state that stays.
 *
 * main times a record from when it reads it, however late that is: it
 * sends `done` and, 5 s (doneMs) later, `waiting`; for a tool call of
 * Gemini CLI or Cursor, `working` and, 10 s (approvalInferMs) later, a
 * guessed `approval` (Claude Code's process says what it waits for, so
 * nothing is guessed). A window is given each of the two, so its StageView
 * always shows the first: only that one counts there. The table is drawn
 * from the latest: a panels window that stood still for those seconds
 * draws the two as one change, and the first never shows in it. Such a
 * sample was late, not lost: it is recorded with the time the later state
 * showed, so a slow machine fails no test.
 */
function lateRowStateOf(
  source: SyntheticSource,
  step: SyntheticStep,
): StateCode | undefined {
  if (step === 'turn-end') {
    return 'waiting';
  }
  if (step === 'tool-start' && source !== 'claude-code') {
    return 'approval';
  }
  return undefined;
}

/** A change to write and wait for. */
interface Change {
  readonly kind: SampleKind;
  readonly step: string;
  /** The state it leads to; null when the session leaves. */
  readonly state: StateCode | null;
  /** What the table may show in place of `state` (lateRowStateOf). */
  readonly lateRow?: StateCode;
  /**
   * The session, when it is there before the write: checked not to show
   * `state` already.
   */
  readonly known?: Watched;
  /** Runs before the write's time is taken: a burst's first record. */
  readonly lead?: () => Promise<void>;
  /** Writes it (synchronous); the session that is to show it. */
  readonly write: () => Watched;
}

let dirs: E2eDirs;
let app: ElectronApplication | undefined;
let panels: Page;
let overlay: Page;
let children: ChildProcess[] = [];
let claude: LiveSession;
let ending: LiveSession[];
let gemini: Session;
let cursor: Session;
let projects: Record<SyntheticSource, Project>;

const project = (source: SyntheticSource, name: string): Project => ({
  source,
  name,
  sessions: 0,
});

/** A new session in `in_`, the last of its source and name in the table. */
function openSession(in_: Project): Session {
  const log = createSyntheticLog(dirs.home, in_.source, in_.name);
  const nth = in_.sessions;
  in_.sessions += 1;
  return {
    log,
    watched: {
      sessionKey: log.sessionKey,
      row: { source: SOURCE_DISPLAY_NAMES[in_.source], name: log.name, nth },
    },
  };
}

/**
 * A new Claude Code session in `in_` with a process that has it: an idle
 * Node.js in place of Claude Code, its status file saying `busy`.
 */
function openLiveSession(in_: Project): LiveSession {
  const child = spawn(
    process.execPath,
    ['-e', `setTimeout(() => {}, ${STAND_IN_LIFE_MS})`],
    { stdio: 'ignore' },
  );
  children.push(child);
  const { pid } = child;
  if (pid === undefined) {
    throw new Error('the stand-in process did not start');
  }
  const session = openSession(in_);
  writeStatusFile(dirs.home, session.log.sessionKey, pid, { status: 'busy' });
  return { ...session, child, pid };
}

/** What a window's recorder logged from entry `from` on. */
function entriesFrom(page: Page, from: number): Promise<RecorderEntry[]> {
  return page.evaluate((start) => {
    const scope = globalThis as unknown as {
      awpNfr1?: { entries: RecorderEntry[] };
    };
    return (scope.awpNfr1?.entries ?? []).slice(start);
  }, from);
}

/**
 * How many entries a window's recorder logged so far, and the last
 * StageView and the last reading of the table among them.
 */
function logNow(page: Page): Promise<{
  count: number;
  view: RecorderEntry | null;
  rows: RecorderEntry | null;
}> {
  return page.evaluate(() => {
    const scope = globalThis as unknown as {
      awpNfr1?: { entries: RecorderEntry[] };
    };
    const entries = scope.awpNfr1?.entries ?? [];
    return {
      count: entries.length,
      view: entries.findLast((entry) => entry.kind === 'view') ?? null,
      rows: entries.findLast((entry) => entry.kind === 'rows') ?? null,
    };
  });
}

/** A session's state in a StageView entry, for a failure message. */
function stateIn(entry: RecorderEntry | null, sessionKey: string): string {
  if (entry === null || entry.kind !== 'view') {
    return 'no StageView';
  }
  const found = entry.sessions.find((each) => each.sessionKey === sessionKey);
  return found === undefined ? 'gone' : `${found.state} ${found.confidence}`;
}

/**
 * Writes `change` and waits until the panels' StageView, the panel's table
 * (there, its state or `lateRow`) and the overlay's StageView show it: the
 * sample, with the times the windows logged. Throws when it does not show
 * within SHOWN_TIMEOUT_MS, or showed already before the write.
 */
async function measure(change: Change): Promise<Sample> {
  const expected = change.state ?? 'gone';
  const { lateRow } = change;
  /** Whether `entry` is a reading of the table that shows it in `row`. */
  const rowShows = (entry: RecorderEntry, row: RowIdentity): boolean =>
    rowShown(entry, row, change.state) ||
    (lateRow !== undefined && rowShown(entry, row, lateRow));
  const [panelsLog, overlayLog] = await Promise.all([
    logNow(panels),
    logNow(overlay),
  ]);
  if (
    change.known !== undefined &&
    panelsLog.view !== null &&
    sessionShown(panelsLog.view, change.known.sessionKey, change.state)
  ) {
    throw new Error(
      `nfr1: ${change.step} would change nothing, the session is ${expected} already`,
    );
  }
  await change.lead?.();
  const writtenAt = Date.now();
  const { sessionKey, row } = change.write();
  const deadline = writtenAt + SHOWN_TIMEOUT_MS;
  for (;;) {
    const [inPanels, inOverlay] = await Promise.all([
      entriesFrom(panels, panelsLog.count),
      entriesFrom(overlay, overlayLog.count),
    ]);
    const panelsViewAt = firstAt(inPanels, (entry) =>
      sessionShown(entry, sessionKey, change.state),
    );
    const panelRowAt = firstAt(inPanels, (entry) => rowShows(entry, row));
    const overlayViewAt = firstAt(inOverlay, (entry) =>
      sessionShown(entry, sessionKey, change.state),
    );
    if (
      panelsViewAt !== null &&
      panelRowAt !== null &&
      overlayViewAt !== null
    ) {
      return {
        kind: change.kind,
        step: change.step,
        expected,
        writtenAt,
        panelsViewAt,
        overlayViewAt,
        panelRowAt,
      };
    }
    if (Date.now() > deadline) {
      const [nowPanels, nowOverlay] = await Promise.all([
        logNow(panels),
        logNow(overlay),
      ]);
      const seen = (at: number | null): string =>
        at === null ? 'not shown' : `shown after ${at - writtenAt} ms`;
      throw new Error(
        [
          `nfr1: ${change.kind} ${change.step} did not show as ${expected} within ${SHOWN_TIMEOUT_MS} ms`,
          `panels StageView ${seen(panelsViewAt)} (now ${stateIn(nowPanels.view, sessionKey)})`,
          `panel row ${seen(panelRowAt)} (rows now ${JSON.stringify(nowPanels.rows?.kind === 'rows' ? nowPanels.rows.rows : null)})`,
          `overlay StageView ${seen(overlayViewAt)} (now ${stateIn(nowOverlay.view, sessionKey)})`,
        ].join('; '),
      );
    }
    await pause(POLL_MS);
  }
}

/** Which of `sessions` do not show as `thinking` everywhere yet. */
async function notShownYet(sessions: readonly Session[]): Promise<string[]> {
  const [panelsLog, overlayLog] = await Promise.all([
    logNow(panels),
    logNow(overlay),
  ]);
  const missing: string[] = [];
  for (const { log, watched } of sessions) {
    const { sessionKey, row } = watched;
    const where = `${log.source} ${log.name}`;
    if (
      panelsLog.view === null ||
      !sessionShown(panelsLog.view, sessionKey, 'thinking')
    ) {
      missing.push(`${where}: panels StageView`);
    }
    if (panelsLog.rows === null || !rowShown(panelsLog.rows, row, 'thinking')) {
      missing.push(`${where}: panel row`);
    }
    if (
      overlayLog.view === null ||
      !sessionShown(overlayLog.view, sessionKey, 'thinking')
    ) {
      missing.push(`${where}: overlay StageView`);
    }
  }
  return missing;
}

/** The result file's folder in the test results. */
function resultFolder(): string {
  return path.join(test.info().project.outputDir, 'nfr1-latency');
}

/**
 * Prints `source`'s lines and puts its samples into the result file,
 * keeping the sources this run measured before.
 */
function save(source: MeasuredSource, samples: readonly Sample[]): void {
  const result = resultOf(samples);
  // Printed first: the numbers are in the output whatever becomes of the
  // file.
  for (const line of resultLines(source, result)) {
    console.log(line);
  }
  const folder = resultFolder();
  const file = path.join(folder, 'latency.json');
  fs.mkdirSync(folder, { recursive: true });
  let before: LatencyFile | null = null;
  if (fs.existsSync(file)) {
    try {
      before = JSON.parse(fs.readFileSync(file, 'utf8')) as LatencyFile;
    } catch {
      // Cut short by a run that was killed while writing it: the file is
      // begun anew (the last test then names the sources it lacks).
      console.log('[nfr1] the result file could not be read: begun anew');
    }
  }
  const merged = mergeLatencyFile(
    before,
    {
      platform: process.platform,
      arch: process.arch,
      ci: process.env.CI !== undefined && process.env.CI !== '',
      measuredAt: new Date().toISOString(),
    },
    source,
    result,
  );
  fs.writeFileSync(file, `${JSON.stringify(merged, null, 2)}\n`);
}

/**
 * The samples of a source whose records are followed by a watcher: `main`
 * is its session, `own` the project it is in.
 */
async function measureRecords(main: Session, own: Project): Promise<Sample[]> {
  const samples: Sample[] = [];
  const single = async (step: SyntheticStep): Promise<void> => {
    await pause(SETTLE_MS);
    samples.push(
      await measure({
        kind: 'single',
        step,
        state: STEP_STATES[step],
        lateRow: lateRowStateOf(own.source, step),
        known: main.watched,
        write() {
          main.log.append(step);
          return main.watched;
        },
      }),
    );
  };

  for (let cycle = 0; cycle < CYCLES; cycle += 1) {
    for (const step of TURN) {
      await single(step);
    }
  }

  for (let burst = 0; burst < BURSTS; burst += 1) {
    await pause(SETTLE_MS);
    samples.push(
      await measure({
        kind: 'burst',
        step: 'turn-end right after tool-start',
        state: STEP_STATES['turn-end'],
        lateRow: lateRowStateOf(own.source, 'turn-end'),
        known: main.watched,
        async lead() {
          main.log.append('tool-start');
          await pause(BURST_GAP_MS);
        },
        write() {
          main.log.append('turn-end');
          return main.watched;
        },
      }),
    );
    await single('prompt');
  }

  const fresh = (kind: SampleKind, in_: Project): Promise<Sample> =>
    measure({
      kind,
      step: 'first prompt',
      state: STEP_STATES.prompt,
      write: () => openSession(in_).watched,
    });
  for (let made = 0; made < NEW_SESSIONS; made += 1) {
    await pause(SETTLE_MS);
    samples.push(await fresh('new-session', own));
  }
  await pause(SETTLE_MS);
  samples.push(
    await fresh('new-project', project(own.source, `${own.name}-new`)),
  );
  return samples;
}

test.describe('量測', () => {
  test.beforeAll(async () => {
    test.setTimeout(
      LAUNCH_TIMEOUT_MS + 2 * WINDOW_TIMEOUT_MS + STARTUP_TIMEOUT_MS + 30_000,
    );
    dirs = makeDirs();
    // Before the launch: an adapter whose folder is missing looks for it
    // again only half a minute later.
    makeRecordRoots(dirs.home);
    children = [];
    projects = {
      'claude-code': project('claude-code', 'nfr1-claude'),
      gemini: project('gemini', 'nfr1-gemini'),
      cursor: project('cursor', 'nfr1-cursor'),
    };
    claude = openLiveSession(projects['claude-code']);
    ending = PROCESS_END_PAUSES_MS.map((_, index) =>
      openLiveSession(project('claude-code', `nfr1-end-${index + 1}`)),
    );
    gemini = openSession(projects.gemini);
    cursor = openSession(projects.cursor);

    app = await launchStage(dirs);
    overlay = await windowAt(app, 'app://overlay/');
    await app.evaluate(({ app: electronApp }) => {
      electronApp.emit('activate');
    });
    panels = await windowAt(app, 'app://panels/');
    await panels.evaluate(recordInPage, true);
    await overlay.evaluate(recordInPage, false);
    await expect
      .poll(() => notShownYet([claude, ...ending, gemini, cursor]), {
        timeout: STARTUP_TIMEOUT_MS,
      })
      .toStrictEqual([]);
  });

  // The run log goes with the test results (CI uploads them) before the
  // temporary folders are removed. One folder per worker: after a test
  // fails, a new worker launches the app again for the tests left, and its
  // log must not replace the failed launch's (a log file is named after
  // its hour).
  test.afterAll(async () => {
    for (const child of children) {
      child.kill();
    }
    if (app !== undefined) {
      await closeStage(app);
      app = undefined;
    }
    if (dirs !== undefined) {
      if (fs.existsSync(dirs.logs)) {
        fs.cpSync(
          dirs.logs,
          path.join(resultFolder(), `run-log-${test.info().workerIndex}`),
          { recursive: true },
        );
      }
      removeDirs(dirs);
    }
  });

  test('Claude Code 的 transcript: each certain change shows in both windows and in the panel’s table', async () => {
    test.setTimeout(timeoutFor(RECORD_SAMPLES));
    save(
      'claude-code-transcript',
      await measureRecords(claude, projects['claude-code']),
    );
  });

  test('Gemini CLI: each certain change shows in both windows and in the panel’s table', async () => {
    test.setTimeout(timeoutFor(RECORD_SAMPLES));
    save('gemini', await measureRecords(gemini, projects.gemini));
  });

  test('Cursor: each certain change shows in both windows and in the panel’s table', async () => {
    test.setTimeout(timeoutFor(RECORD_SAMPLES));
    save('cursor', await measureRecords(cursor, projects.cursor));
  });

  test('Claude Code 的狀態檔: what it says, and its process ending, show in both windows and in the panel’s table', async () => {
    test.setTimeout(timeoutFor(STATUS_SAMPLES + PROCESS_END_PAUSES_MS.length));
    const samples: Sample[] = [];
    for (let index = 0; index < STATUS_SAMPLES; index += 1) {
      // Even rewrites wait (for an answer, then for an approval, in
      // turn); odd ones are busy again.
      const waiting = index % 2 === 0;
      const asks = index % 4 === 0;
      const status: SyntheticStatus = !waiting
        ? { status: 'busy' }
        : asks
          ? { status: 'waiting', waitingFor: 'input needed' }
          : { status: 'waiting' };
      const state: StateCode = !waiting
        ? 'thinking'
        : asks
          ? 'decision'
          : 'approval';
      await pause(STATUS_FIRST_MS + index * STATUS_STEP_MS);
      samples.push(
        await measure({
          kind: 'status',
          step: `status ${status.status}${asks && waiting ? ', input needed' : ''}`,
          state,
          known: claude.watched,
          write() {
            writeStatusFile(
              dirs.home,
              claude.log.sessionKey,
              claude.pid,
              status,
            );
            return claude.watched;
          },
        }),
      );
    }

    for (const [index, session] of ending.entries()) {
      await pause(PROCESS_END_PAUSES_MS[index]);
      samples.push(
        await measure({
          kind: 'process-end',
          step: 'process killed',
          state: null,
          known: session.watched,
          write() {
            session.child.kill();
            return session.watched;
          },
        }),
      );
    }
    save('claude-code-status-file', samples);
  });
});

test('結果檔: every measured source has its samples, each with its times, and its spreads', () => {
  const file = path.join(resultFolder(), 'latency.json');

  expect(
    fs.existsSync(file),
    'the measuring tests write the result file: run them together with this one',
  ).toBe(true);
  expect(
    latencyFileProblems(JSON.parse(fs.readFileSync(file, 'utf8'))),
  ).toStrictEqual([]);
});
