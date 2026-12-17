/**
 * A pack telling its actor to stay put and to turn (Story 4.8), in real
 * Electron: the production build (`.vite/`, from scripts/e2e-build.mjs)
 * launched by Playwright's `_electron` with a temporary HOME and userData.
 * A synthetic Claude Code session in that HOME gets a character of the
 * probe pack, here declaring API 1.1 so that its `frame` has `motion`. Its
 * `frame` handler (TURNING_FRAME) calls `stage.hold` and `stage.face` and
 * writes what `motion` then says with `stage.log`: the whole way from the
 * pack through the sandbox, the pack host and the world, and back. The
 * session's turn over, that sandbox fails with the actor still on hold, and
 * the one rebuilt sees it wander again.
 *
 * The test reads the run log only. Nothing is read from the screen, and
 * nothing connects anywhere but the app itself.
 */
import { expect, test, type ElectronApplication } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { WANDER_PAUSE_MS } from '../../src/shared/constants';
import {
  appendClaudeRecord,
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
  writtenSince,
  type E2eDirs,
  type RunLogLine,
  type SyntheticSession,
} from './helpers';

/** What starts the probe's `stage.log` line of what came of its calls. */
const FACE_PREFIX = 'awp-face ';

/** How long the sandbox may take to be ready once launched. */
const READY_TIMEOUT_MS = 90_000;

/**
 * How long the probe's line may take once its sandbox is ready: past a
 * wandering actor's longest stop, so an actor whose calls did nothing has
 * walked (and says so) by then.
 */
const TOLD_TIMEOUT_MS = WANDER_PAUSE_MS.medium.max + 20_000;

/**
 * A `frame` handler that, while the session is thinking, has its actor
 * stay put, turns it left, and once `motion` says left turns it right: it
 * then writes `awp-face right` when `motion` says right, or `awp-face
 * moved` should the actor walk meanwhile (an actor on hold never does, so a
 * `right` from a walk is not taken for one from the call). `face` is called
 * again at the next frame until `motion` shows it. The session no longer
 * thinking, a sandbox that had its actor stay put leaves a rejected promise
 * unhandled, so it fails with the actor still on hold; one that had not
 * (the rebuilt one) asks nothing and writes `awp-face walks` once the actor
 * walks.
 */
const TURNING_FRAME = `(function () {
      var held = false;
      var left = false;
      var told = {};
      function tell(what) {
        if (!told[what]) {
          told[what] = true;
          stage.log(${JSON.stringify(FACE_PREFIX)} + what);
        }
      }
      return function (message) {
        var own = message.actors[0];
        if (own === undefined) { return {}; }
        if (own.state !== 'thinking') {
          if (held) {
            Promise.reject(new Error('awp-crash'));
          } else if (own.motion.moving) {
            tell('walks');
          }
        } else if (!held) {
          held = true;
          stage.hold(own.actorId, true);
        } else if (told.right || told.moved) {
          return {};
        } else if (!left) {
          left = own.motion.facing === 'left' && !own.motion.moving;
          stage.face(own.actorId, left ? 'right' : 'left');
        } else if (own.motion.moving) {
          tell('moved');
        } else if (own.motion.facing === 'right') {
          tell('right');
        } else {
          stage.face(own.actorId, 'right');
        }
        return {};
      };
    })()`;

/** Whether `line` is the probe's, of what came of its calls: `what`. */
function faceLine(what = ''): (line: RunLogLine) => boolean {
  return probeLine(`stage.log: ${FACE_PREFIX}${what}`);
}

test.describe.configure({ mode: 'serial' });

let dirs: E2eDirs;
let session: SyntheticSession;
let app: ElectronApplication;

test.beforeAll(async () => {
  test.setTimeout(LAUNCH_TIMEOUT_MS + READY_TIMEOUT_MS + 30_000);
  dirs = makeDirs();
  session = writeClaudeSession(dirs.home);
  app = await launchStage(
    dirs,
    await writeProbePack(
      dirs.root,
      probeEntryWithFrame(TURNING_FRAME),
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
        path.join(test.info().project.outputDir, 'face-run-log'),
        { recursive: true },
      );
    }
    removeDirs(dirs);
  }
});

test.describe('I/O matrix', () => {
  test("轉向: an actor its pack had stay put (stage.hold) and then turned (stage.face 'right') is facing right in a later frame's motion, without having walked", async () => {
    test.setTimeout(TOLD_TIMEOUT_MS + 30_000);
    appendClaudeRecord(dirs.home, session, 'prompt');

    // `walks` may come first: the actor walking before the session thinks.
    const line = await waitForLine(
      dirs.logs,
      (each) => faceLine('right')(each) || faceLine('moved')(each),
      TOLD_TIMEOUT_MS,
      probeSandboxTrouble(),
    );

    expect(faceLine('right')(line), line.message).toBe(true);
  });

  test('沙盒沒了: the sandbox that had its actor stay put fails; the one rebuilt, which asks for nothing, sees the actor walk again', async () => {
    test.setTimeout(READY_TIMEOUT_MS + 2 * TOLD_TIMEOUT_MS + 30_000);
    appendClaudeRecord(dirs.home, session, 'answer');
    const failed = await waitForLine(
      dirs.logs,
      probeLine('sandbox failed'),
      TOLD_TIMEOUT_MS,
    );

    // Written since the failure: the rebuilt one's.
    await waitForLine(
      dirs.logs,
      writtenSince(failed.at, faceLine('walks')),
      READY_TIMEOUT_MS + TOLD_TIMEOUT_MS,
      probeSandboxTrouble(['unhandled-rejection']),
    );
  });
});
