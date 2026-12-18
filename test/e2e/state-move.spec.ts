/**
 * A state's move run over and over (Story 4.12), in real Electron: the
 * production build (`.vite/`, from scripts/e2e-build.mjs) launched by
 * Playwright's `_electron` with a temporary HOME and userData. A synthetic
 * Claude Code session in that HOME (thinking: one user prompt) gets a
 * character of the probe pack, here declaring API 1.1 so that its `frame`
 * has `motion`. Its `probe-one` declares `stateMoves: { thinking: 'dash' }`
 * (the contract pack's move: a `hold`, a `line`, a `hold`) and its
 * wandering off, so it stays put and walks back to where it stands after
 * each lap. Its `frame` handler (LAPPING_FRAME) never calls `stage.move`:
 * it only writes with `stage.log` what `motion` says, the whole way from
 * StageView's state through wander-stage.ts (sentState, stateMoves) and
 * the world, and back. Without that wiring `motion.move` stays null and
 * the test times out.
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

/** What starts the probe's `stage.log` line of what it saw. */
const LAP_PREFIX = 'awp-lap ';

/** The move `probe-one` runs while thinking: the contract pack declares it. */
const MOVE_KEY = 'dash';

/** How long the sandbox may take to be ready once launched. */
const READY_TIMEOUT_MS = 90_000;

/**
 * How long the probe's line may take once its sandbox is ready: two laps
 * of the move and a walk back between them, a few seconds, and some slack
 * for a busy machine.
 */
const TOLD_TIMEOUT_MS = 30_000;

/**
 * `probe-one` running MOVE_KEY while thinking, its wandering off (so it
 * stays put and walks back between laps).
 */
function lappingManifest(manifest: Record<string, unknown>): void {
  const [probeOne, ...others] = manifest['characters'] as Record<
    string,
    unknown
  >[];
  manifest['characters'] = [
    {
      ...probeOne,
      stateMoves: { thinking: MOVE_KEY },
      defaults: { wander: { enabled: false } },
    },
    ...others,
  ];
}

/**
 * A `frame` handler that asks for nothing: once `motion.move` has been
 * MOVE_KEY (the first lap), then not (walking back), then MOVE_KEY again
 * (the second lap), it writes `awp-lap done` when `motion.returning` was
 * true in between, else `awp-lap partial`. Writes nothing while no lap
 * shows.
 */
const LAPPING_FRAME = `(function () {
      var phase = 0;
      var returning = false;
      var told = false;
      return function (message) {
        var own = message.actors[0];
        if (own === undefined || told) { return {}; }
        var motion = own.motion;
        if (motion.move === ${JSON.stringify(MOVE_KEY)}) {
          if (phase === 2) {
            told = true;
            stage.log(${JSON.stringify(LAP_PREFIX)} +
              (returning ? 'done' : 'partial'));
          } else {
            phase = 1;
          }
        } else if (phase > 0) {
          phase = 2;
          if (motion.returning) { returning = true; }
        }
        return {};
      };
    })()`;

/** Whether `line` is the probe's, of what it saw: `what`. */
function lapLine(what = ''): (line: RunLogLine) => boolean {
  return probeLine(`stage.log: ${LAP_PREFIX}${what}`);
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
      probeEntryWithFrame(LAPPING_FRAME),
      '1.0.0',
      '1.1',
      lappingManifest,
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
        path.join(test.info().project.outputDir, 'state-move-run-log'),
        { recursive: true },
      );
    }
    removeDirs(dirs);
  }
});

test.describe('I/O matrix', () => {
  test('狀態循環: with no stage.move, a thinking actor’s motion.move is dash, then null while it walks back (returning), then dash again: its second lap', async () => {
    test.setTimeout(TOLD_TIMEOUT_MS + 30_000);
    // The probe's premise: its manifest installs, probe-one's thinking
    // names a move that goes somewhere (a line), so it walks back.
    const manifest = contractManifest();
    lappingManifest(manifest);
    const probeOne = manifestSchema
      .parse({ ...manifest, apiVersion: '1.1' })
      .characters.find(({ id }) => id === 'probe-one');
    expect(probeOne?.stateMoves).toStrictEqual({ thinking: MOVE_KEY });
    expect(
      probeOne === undefined
        ? undefined
        : moveOf(probeOne, MOVE_KEY)?.map(({ type }) => type),
    ).toStrictEqual(['hold', 'line', 'hold']);

    const line = await waitForLine(
      dirs.logs,
      lapLine(),
      TOLD_TIMEOUT_MS,
      probeSandboxTrouble(),
    );

    expect(lapLine('done')(line), line.message).toBe(true);
  });
});
