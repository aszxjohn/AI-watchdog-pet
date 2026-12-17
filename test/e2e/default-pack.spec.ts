/**
 * The character pack the app ships with (Story 3.10), in real Electron: the
 * production build (`.vite/`, from scripts/e2e-build.mjs, the pack next to
 * main.cjs) launched by Playwright's `_electron` with a temporary HOME, a
 * userData nothing was ever installed in, and one synthetic Claude Code
 * session. No `.awpet` is handed over: the app installs its own, the
 * session gets one of its characters, drawn from the pack's own sandbox.
 * Then the pack is removed on the 角色包 page and the app launched again
 * with the same userData: it does not come back.
 *
 * The panel is opened by emitting `activate` in main, as launching the
 * running app again does; its controls get a dispatched click (see
 * crash.spec.ts: the stage window lies over the panel). Nothing is read
 * from the screen, and nothing connects anywhere but the app itself.
 */
import {
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page,
} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {
  REMOVE_BUTTON_LABEL,
  REMOVE_CONFIRM_LABEL,
} from '../../src/panels/pack-list';
import { manifestSchema } from '../../src/shared/pack-api';
import { characterKey } from '../../src/shared/packs';
import { panelPageHash } from '../../src/shared/panels';
import {
  closeStage,
  LAUNCH_TIMEOUT_MS,
  launchStage,
  linesSince,
  makeDirs,
  pause,
  readOverlayData,
  readRunLog,
  readStageView,
  removeDirs,
  ROOT,
  waitForLine,
  WINDOW_TIMEOUT_MS,
  windowAt,
  writeClaudeSession,
  writtenSince,
  type E2eDirs,
  type RunLogLine,
  type SyntheticSession,
} from './helpers';

/** The shipped pack's manifest. */
const MANIFEST = manifestSchema.parse(
  JSON.parse(
    fs.readFileSync(
      path.join(
        ROOT,
        'resources',
        'default-pack',
        'default-buddies',
        'manifest.json',
      ),
      'utf8',
    ),
  ),
);

const CHARACTER_KEYS: readonly string[] = MANIFEST.characters.map(({ id }) =>
  characterKey(MANIFEST.id, id),
);

/** How long the pack's sandbox may take to be ready once launched. */
const READY_TIMEOUT_MS = 90_000;

/** How long a draw, or what StageView says, may take to show. */
const SHOWN_TIMEOUT_MS = 20_000;

/** How long the second launch is watched for an install that must not come. */
const INSTALL_QUIET_MS = 5_000;

test.describe.configure({ mode: 'serial' });

let dirs: E2eDirs;
let session: SyntheticSession;
let app: ElectronApplication;
let panels: Page;

/** A run log line of main/packs starting with `text`. */
function packsLine(text: string): (line: RunLogLine) => boolean {
  return (line) => line.category === 'packs' && line.message.startsWith(text);
}

/** Whether `line` says the pack, its sandbox or its draws went wrong. */
function packTrouble(line: RunLogLine): boolean {
  return [
    'could not ',
    'refused ',
    `pack ${MANIFEST.id}: sandbox failed`,
    `pack ${MANIFEST.id}: has an actor but gets no sandbox`,
    `pack ${MANIFEST.id}: dropped`,
    `pack ${MANIFEST.id}: not drawn`,
  ].some((text) => packsLine(text)(line));
}

/** Opens the panel (no `.awpet` was handed over, so none is open). */
async function openPanel(): Promise<Page> {
  await app.evaluate(({ app: electronApp }) => {
    electronApp.emit('activate');
  });
  return windowAt(app, 'app://panels/');
}

/** Presses `button` once it is enabled, with a dispatched click. */
async function press(button: Locator): Promise<void> {
  await expect(button).toBeEnabled();
  await button.dispatchEvent('click');
}

/** What StageView says is installed and on stage. */
async function stageNow() {
  const { view } = await readStageView(panels);
  return {
    packs: view.packs.installed.map(({ id, version }) => `${id}@${version}`),
    sessions: view.sessions.map(({ sessionKey }) => sessionKey),
    actors: view.actors.map(({ sessionKey }) => sessionKey),
  };
}

test.beforeAll(async () => {
  test.setTimeout(
    LAUNCH_TIMEOUT_MS + READY_TIMEOUT_MS + WINDOW_TIMEOUT_MS + 30_000,
  );
  dirs = makeDirs({ firstStart: true });
  session = writeClaudeSession(dirs.home);
  app = await launchStage(dirs);
  await waitForLine(
    dirs.logs,
    packsLine(`pack ${MANIFEST.id}: sandbox ready`),
    READY_TIMEOUT_MS,
    packTrouble,
  );
  panels = await openPanel();
});

// The run log goes with the test results (CI uploads them when a test
// fails) before the temporary folders are removed.
test.afterAll(async () => {
  if (app !== undefined) {
    await closeStage(app);
  }
  if (dirs !== undefined) {
    if (fs.existsSync(dirs.logs)) {
      fs.cpSync(
        dirs.logs,
        path.join(test.info().project.outputDir, 'default-pack-run-log'),
        { recursive: true },
      );
    }
    removeDirs(dirs);
  }
});

test.describe('I/O matrix', () => {
  test('第一次啟動: the shipped pack is installed by itself and listed on 角色包; the session has one of its characters, drawn by the pack (no placeholder), and its sandbox has no trouble', async () => {
    await expect.poll(stageNow, { timeout: SHOWN_TIMEOUT_MS }).toStrictEqual({
      packs: [`${MANIFEST.id}@${MANIFEST.version}`],
      sessions: [session.sessionKey],
      actors: [session.sessionKey],
    });
    const { view } = await readStageView(panels);
    expect(CHARACTER_KEYS).toContain(view.actors[0]?.characterKey);

    const overlay = await windowAt(app, 'app://overlay/');
    await expect
      .poll(
        async () => {
          const data = await readOverlayData(overlay);
          return {
            actors: data.drawnActors,
            placeholders: data.drawnPlaceholders,
            // A body and a face at least, their texture loaded.
            person: Number(data.drawnSprites) >= 2,
          };
        },
        { timeout: SHOWN_TIMEOUT_MS },
      )
      .toStrictEqual({ actors: '1', placeholders: '0', person: true });

    await panels.evaluate((hash) => {
      (globalThis as unknown as { location: { hash: string } }).location.hash =
        hash;
    }, panelPageHash('packs'));
    await expect(panels.locator('.pack-item .pack-name')).toHaveText([
      MANIFEST.name,
    ]);
    expect(readRunLog(dirs.logs).filter(packTrouble)).toStrictEqual([]);
  });

  test('移除後再啟動: removed on 角色包, it is gone, and the next launch with the same userData does not install it again', async () => {
    test.setTimeout(
      LAUNCH_TIMEOUT_MS +
        READY_TIMEOUT_MS +
        2 * WINDOW_TIMEOUT_MS +
        INSTALL_QUIET_MS +
        30_000,
    );
    const removed = {
      packs: [],
      sessions: [session.sessionKey],
      actors: [],
    };
    await press(
      panels.locator('.pack-item-actions button', {
        hasText: REMOVE_BUTTON_LABEL,
      }),
    );
    await press(
      panels.locator('.pack-remove-confirm button', {
        hasText: REMOVE_CONFIRM_LABEL,
      }),
    );
    await expect
      .poll(stageNow, { timeout: SHOWN_TIMEOUT_MS })
      .toStrictEqual(removed);

    await closeStage(app);
    const relaunchedAt = Date.now();
    app = await launchStage(dirs);
    // The canvas is up: the start-up steps, this one included, have run.
    await waitForLine(
      dirs.logs,
      writtenSince(
        relaunchedAt,
        (line) =>
          line.category === 'windows' &&
          line.message.startsWith('canvas ready ('),
      ),
      READY_TIMEOUT_MS,
    );
    panels = await openPanel();
    await pause(INSTALL_QUIET_MS);

    expect(await stageNow()).toStrictEqual(removed);
    expect(
      linesSince(dirs.logs, relaunchedAt).filter(
        (line) =>
          packsLine(`checked pack ${MANIFEST.id}`)(line) ||
          packsLine(`installed pack ${MANIFEST.id}`)(line) ||
          packTrouble(line),
      ),
    ).toStrictEqual([]);
  });
});
