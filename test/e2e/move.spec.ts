/**
 * A pack running a move (Story 4.9), in real Electron: the production
 * build (`.vite/`, from scripts/e2e-build.mjs) launched by Playwright's
 * `_electron` with a temporary HOME and userData. A synthetic Claude Code
 * session in that HOME gets a character of the probe pack, here declaring
 * API 1.1 so that its `frame` has `motion`; its `probe-one` declares the
 * contract pack's `dash` move (a `hold`, a `line`, a `hold`). Its `frame`
 * handler (MOVING_FRAME) calls `stage.move` and writes with `stage.log`
 * what `motion` then says: the whole way from the pack through the
 * sandbox, the pack host (its check of the key) and the world, and back.
 * Without that wiring `motion.move` stays null and the test times out.
 *
 * The test reads the run log only. Nothing is read from the screen, and
 * nothing connects anywhere but the app itself.
 */
import { expect, test, type ElectronApplication } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { manifestSchema, moveOf } from '../../src/shared/pack-api';
import { contractManifest } from '../helpers/awpet';
import {
  closeStage,
  LAUNCH_TIMEOUT_MS,
  launchStage,
  makeDirs,
  probeEntryWithFrame,
  probeLine,
  probeSandboxTrouble,
  removeDirs,
  waitForLine,
  writeClaudeSession,
  writeProbePack,
  type E2eDirs,
  type RunLogLine,
} from './helpers';

/** What starts the probe's `stage.log` line of what came of its call. */
const MOVE_PREFIX = 'awp-move ';

/** The move the probe runs: the contract pack's `probe-one` declares it. */
const MOVE_KEY = 'dash';

/** How long the sandbox may take to be ready once launched. */
const READY_TIMEOUT_MS = 90_000;

/**
 * How long the probe's line may take once its sandbox is ready: the move
 * runs whether the actor walks or stands, so its few seconds and some
 * slack for a busy machine.
 */
const TOLD_TIMEOUT_MS = 30_000;

/**
 * A `frame` handler that asks for MOVE_KEY (again every 15th frame until
 * `motion` shows it, should the first call come before the stage placed
 * the actor), notes whether the actor was `moving` in its `line` (step 1)
 * while it runs, and once `move` is null again writes `awp-move done` when
 * it was, else `awp-move partial <the steps it saw>`. Only the line is
 * required: the holds around it last about 9 ticks each, which a frame
 * skipped under load (section 8.3) may miss. A move that never shows
 * writes nothing.
 */
const MOVING_FRAME = `(function () {
      var frames = 0;
      var started = false;
      var told = false;
      var seen = {};
      var lineMoving = false;
      return function (message) {
        var own = message.actors[0];
        if (own === undefined || told) { return {}; }
        var motion = own.motion;
        if (motion.move === ${JSON.stringify(MOVE_KEY)}) {
          started = true;
          seen[motion.step] = true;
          if (motion.step === 1 && motion.moving) { lineMoving = true; }
        } else if (!started) {
          if (frames % 15 === 0) {
            stage.move(own.actorId, ${JSON.stringify(MOVE_KEY)});
          }
          frames += 1;
        } else {
          told = true;
          stage.log(${JSON.stringify(MOVE_PREFIX)} +
            (lineMoving ? 'done' : 'partial ' + Object.keys(seen).join(',')));
        }
        return {};
      };
    })()`;

/** Whether `line` is the probe's, of what came of its call: `what`. */
function moveLine(what = ''): (line: RunLogLine) => boolean {
  return probeLine(`stage.log: ${MOVE_PREFIX}${what}`);
}

/**
 * Whether `line` says the pack host dropped the probe's `stage.move` as a
 * move its actor's character does not declare: the session got the
 * probe's other character (the pool picks probe-one, the first, in a
 * userData with nothing else installed), which is not what is tested.
 */
function unknownMove(line: RunLogLine): boolean {
  return probeLine('dropped ')(line) && line.message.endsWith('(unknown-move)');
}

test.describe.configure({ mode: 'serial' });

let dirs: E2eDirs;
let app: ElectronApplication;

test.beforeAll(async () => {
  test.setTimeout(LAUNCH_TIMEOUT_MS + READY_TIMEOUT_MS + 30_000);
  dirs = makeDirs();
  writeClaudeSession(dirs.home);
  app = await launchStage(
    dirs,
    await writeProbePack(
      dirs.root,
      probeEntryWithFrame(MOVING_FRAME),
      '1.0.0',
      '1.1',
    ),
  );
  await waitForLine(
    dirs.logs,
    probeLine('sandbox ready'),
    READY_TIMEOUT_MS,
    probeSandboxTrouble(),
  );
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
        path.join(test.info().project.outputDir, 'move-run-log'),
        { recursive: true },
      );
    }
    removeDirs(dirs);
  }
});

test.describe('I/O matrix', () => {
  test("包觸發: after stage.move(actorId, 'dash'), a later frame's motion.move is 'dash', moving in its line (step 1), then move is null again", async () => {
    test.setTimeout(TOLD_TIMEOUT_MS + 30_000);
    // The probe's premise: the contract pack's probe-one declares the move
    // with three segments, a line in the middle.
    const probeOne = manifestSchema
      .parse(contractManifest())
      .characters.find(({ id }) => id === 'probe-one');
    expect(
      probeOne === undefined
        ? undefined
        : moveOf(probeOne, MOVE_KEY)?.map(({ type }) => type),
    ).toStrictEqual(['hold', 'line', 'hold']);

    const trouble = probeSandboxTrouble();
    const line = await waitForLine(
      dirs.logs,
      moveLine(),
      TOLD_TIMEOUT_MS,
      (each) => trouble(each) || unknownMove(each),
    );

    expect(moveLine('done')(line), line.message).toBe(true);
  });
});
