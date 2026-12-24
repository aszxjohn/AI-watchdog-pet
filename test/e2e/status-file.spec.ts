/**
 * Claude Code's status files (Story 2.4) in real Electron: the production
 * build launched with a temporary HOME that holds two synthetic sessions'
 * transcripts and, for one, the status file of a process this test runs
 * (an idle Node.js, in place of Claude Code). The other session's process
 * is gone, so it never shows. The first waits for an answer when its status
 * file says so, exactly, and leaves once the process is killed, its status
 * file left behind as after a crash.
 *
 * The panel is opened by emitting `activate` in main (see
 * default-pack.spec.ts). Nothing is read from the screen, and nothing
 * connects anywhere but the app itself.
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
import {
  appendClaudeRecord,
  closeStage,
  LAUNCH_TIMEOUT_MS,
  launchStage,
  makeDirs,
  readStageView,
  removeDirs,
  WINDOW_TIMEOUT_MS,
  windowAt,
  writeClaudeSession,
  writeClaudeStatus,
  type E2eDirs,
  type SyntheticSession,
} from './helpers';

/** How long what the status file says may take to show, on a slow machine. */
const SHOWN_TIMEOUT_MS = 20_000;

test.describe.configure({ mode: 'serial' });

let dirs: E2eDirs;
let session: SyntheticSession;
let claude: ChildProcess;
let pid: number;
let app: ElectronApplication;
let panels: Page;

/** The sessions StageView lists, with their state and confidence. */
async function sessionsNow(): Promise<string[]> {
  const { view } = await readStageView(panels);
  return view.sessions.map(
    ({ sessionKey, state, confidence }) =>
      `${sessionKey} ${state} ${confidence}`,
  );
}

test.beforeAll(async () => {
  test.setTimeout(LAUNCH_TIMEOUT_MS + WINDOW_TIMEOUT_MS + 30_000);
  dirs = makeDirs();
  session = writeClaudeSession(dirs.home);
  // Its process ended before the app starts.
  writeClaudeSession(dirs.home);
  claude = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    stdio: 'ignore',
  });
  if (claude.pid === undefined) {
    throw new Error('the stand-in process did not start');
  }
  ({ pid } = claude);
  writeClaudeStatus(dirs.home, session, pid, { status: 'busy' });
  app = await launchStage(dirs);
  await windowAt(app, 'app://overlay/');
  await app.evaluate(({ app: electronApp }) => {
    electronApp.emit('activate');
  });
  panels = await windowAt(app, 'app://panels/');
});

// The run log goes with the test results (CI uploads them when a test
// fails) before the temporary folders are removed.
test.afterAll(async () => {
  claude?.kill();
  if (app !== undefined) {
    await closeStage(app);
  }
  if (dirs !== undefined) {
    if (fs.existsSync(dirs.logs)) {
      fs.cpSync(
        dirs.logs,
        path.join(test.info().project.outputDir, 'status-file-run-log'),
        { recursive: true },
      );
    }
    removeDirs(dirs);
  }
});

test('啟動: only the session whose process is there shows, and the adapter is ok', async () => {
  await expect
    .poll(sessionsNow, { timeout: SHOWN_TIMEOUT_MS })
    .toStrictEqual([`${session.sessionKey} thinking exact`]);
  const { view } = await readStageView(panels);
  expect(
    view.adapters.find(({ source }) => source === 'claude-code')?.health,
  ).toBe('ok');
});

test('要你決定: exact while the status file says waiting, over once it does not', async () => {
  appendClaudeRecord(dirs.home, session, 'ask');
  await expect
    .poll(sessionsNow, { timeout: SHOWN_TIMEOUT_MS })
    .toStrictEqual([`${session.sessionKey} working exact`]);
  writeClaudeStatus(dirs.home, session, pid, {
    status: 'waiting',
    waitingFor: 'input needed',
  });
  await expect
    .poll(sessionsNow, { timeout: SHOWN_TIMEOUT_MS })
    .toStrictEqual([`${session.sessionKey} decision exact`]);
  writeClaudeStatus(dirs.home, session, pid, { status: 'busy' });
  await expect
    .poll(sessionsNow, { timeout: SHOWN_TIMEOUT_MS })
    .toStrictEqual([`${session.sessionKey} working exact`]);
});

test('程式結束: the session leaves, though its status file is still there', async () => {
  claude.kill();
  await expect
    .poll(sessionsNow, { timeout: SHOWN_TIMEOUT_MS })
    .toStrictEqual([]);
  expect(
    fs.existsSync(path.join(dirs.home, '.claude', 'sessions', `${pid}.json`)),
  ).toBe(true);
});
