/**
 * Same-pack interaction (Story 4.7) in real Electron: the production build
 * (`.vite/`, from scripts/e2e-build.mjs) launched by Playwright's
 * `_electron` with a temporary HOME and userData. Two synthetic Claude Code
 * sessions in that HOME, the second one written while the app runs, get the
 * two characters of the pair probe pack: the contract test pack under
 * another id, declaring API 1.1, its characters standing still in the
 * bottom middle cell, each with a `near` area reaching 2000 base pixels to
 * either side (the same either way it faces), far more than that cell is
 * wide, so that once both are there each is near the other. Its entry is the contract
 * pack's own, which reacts to a `near` begin between two of its actors;
 * the wrapper only writes back with `stage.log`, the first time each
 * actor's draw holds the `pair-react` emitter, `awp-pair react <JSON>`.
 *
 * So the test takes what the pack drew, the stage's `proximity` event
 * having come through pack-host and the sandbox, not the screen (no
 * screenshot, no pixel), and nothing connects anywhere but the app itself.
 */
import {
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { manifestSchema } from '../../src/shared/pack-api';
import {
  contractManifest,
  contractPackFiles,
  itemsOf,
  manifestBytes,
  zipBuffer,
} from '../helpers/awpet';
import {
  closeStage,
  LAUNCH_TIMEOUT_MS,
  launchStage,
  linesSince,
  makeDirs,
  readOverlayData,
  readStageView,
  removeDirs,
  waitForLine,
  WINDOW_TIMEOUT_MS,
  windowAt,
  writeClaudeSession,
  type E2eDirs,
  type RunLogLine,
} from './helpers';

/** The pair probe pack's id: no character or series name. */
const PAIR_PACK_ID = 'pair-probe';

/** What starts each `stage.log` line the probe writes. */
const TELL_PREFIX = 'awp-pair ';

/** The emitter the contract pack's reaction sparkles with. */
const REACT_EMITTER = 'pair-react';

/** How long the probe's sandbox may take to be ready once launched. */
const READY_TIMEOUT_MS = 90_000;

/** How long the first draw may take to show once the sandbox is ready. */
const DRAWN_TIMEOUT_MS = 20_000;

/** How long after the second session is written both may first react. */
const REACT_TIMEOUT_MS = 30_000;

/**
 * The contract pack's manifest under the probe's id, at API 1.1: its
 * characters do not wander and stand in the bottom middle cell (7 of the
 * 3 x 3 grid), each noticing any actor in that cell: one `near` box,
 * symmetric about the origin, so mirroring it when facing right changes
 * nothing.
 */
const MANIFEST = (() => {
  const contract = manifestSchema.parse(contractManifest());
  return manifestSchema.parse({
    ...contract,
    id: PAIR_PACK_ID,
    name: 'Pair probe',
    apiVersion: '1.1',
    characters: contract.characters.map((character) => ({
      ...character,
      near: [{ x: -2000, y: -1000, width: 4000, height: 2000 }],
      defaults: { wander: { enabled: false, areas: [7] } },
    })),
  });
})();

/**
 * The probe's entry: the contract pack's factory, called with `stage`,
 * inside a factory whose `frame` hands the message on and, the first time
 * an actor's draw holds a particles command of REACT_EMITTER, writes
 * `awp-pair react {"actorId":...}`. What it draws is the contract pack's.
 * ASCII only (actor ids are).
 */
function pairProbeEntry(): string {
  const contract = String(contractPackFiles().get('entry.js'))
    .trimEnd()
    .replace(/;$/, '');
  return `(function (stage) {
  'use strict';
  var inner = (
${contract}
  )(stage);
  var reacted = {};
  return Object.assign({}, inner, {
    frame: function (message) {
      var draw = inner.frame(message);
      Object.keys(draw).forEach(function (actorId) {
        if (reacted[actorId]) { return; }
        var reacts = draw[actorId].some(function (command) {
          return command.type === 'particles' &&
            command.emitterId === ${JSON.stringify(REACT_EMITTER)};
        });
        if (reacts) {
          reacted[actorId] = true;
          stage.log(${JSON.stringify(TELL_PREFIX)} + 'react ' + JSON.stringify({ actorId: actorId }));
        }
      });
      return draw;
    }
  });
})
`;
}

/** Writes the probe pack to `<dir>/pair-probe.awpet`. */
async function writePairProbe(dir: string): Promise<string> {
  const files: Map<string, Buffer | string> = contractPackFiles();
  files.set('manifest.json', manifestBytes(MANIFEST));
  files.set(MANIFEST.entry, pairProbeEntry());
  const file = path.join(dir, `${PAIR_PACK_ID}.awpet`);
  fs.writeFileSync(file, await zipBuffer(itemsOf(files, PAIR_PACK_ID)));
  return file;
}

/** A run log line of the probe starting with `text` (after `pack <id>: `). */
function pairLine(text: string): (line: RunLogLine) => boolean {
  const prefix = `pack ${PAIR_PACK_ID}: ${text}`;
  return (line) => line.category === 'packs' && line.message.startsWith(prefix);
}

/** Whether `line` says the probe's sandbox failed or was never made. */
function pairTrouble(line: RunLogLine): boolean {
  return (
    pairLine('sandbox failed')(line) ||
    pairLine('has an actor but gets no sandbox')(line)
  );
}

test.describe.configure({ mode: 'serial' });

let dirs: E2eDirs;
let app: ElectronApplication;
let overlay: Page;
let panels: Page;

test.beforeAll(async () => {
  test.setTimeout(
    LAUNCH_TIMEOUT_MS + READY_TIMEOUT_MS + 2 * WINDOW_TIMEOUT_MS + 30_000,
  );
  dirs = makeDirs();
  writeClaudeSession(dirs.home);
  app = await launchStage(dirs, await writePairProbe(dirs.root));
  await waitForLine(
    dirs.logs,
    pairLine('sandbox ready'),
    READY_TIMEOUT_MS,
    pairTrouble,
  );
  overlay = await windowAt(app, 'app://overlay/');
  panels = await windowAt(app, 'app://panels/');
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
        path.join(test.info().project.outputDir, 'pair-run-log'),
        { recursive: true },
      );
    }
    removeDirs(dirs);
  }
});

/** The actor ids the probe said reacted, since the run began, in order. */
function reacted(): string[] {
  const match = pairLine(`stage.log: ${TELL_PREFIX}react `);
  return linesSince(dirs.logs, Number.NEGATIVE_INFINITY)
    .filter(match)
    .map(
      (line) =>
        (
          JSON.parse(line.message.slice(line.message.indexOf('{'))) as {
            actorId: string;
          }
        ).actorId,
    );
}

test.describe('I/O matrix', () => {
  test("同包靠近: alone, the pack's actor does not react; once a second actor of the pack is there, each near the other, both react (the contract pack draws pair-react for each), and they are the two actors in StageView; the probe's run log has nothing dropped and no failed sandbox", async () => {
    // One actor, drawn, with no other to be near.
    await expect
      .poll(async () => Number((await readOverlayData(overlay)).drawnSprites), {
        timeout: DRAWN_TIMEOUT_MS,
      })
      .toBeGreaterThanOrEqual(1);
    expect(reacted()).toStrictEqual([]);

    writeClaudeSession(dirs.home);

    await expect
      .poll(() => reacted(), { timeout: REACT_TIMEOUT_MS })
      .toHaveLength(2);
    const { view } = await readStageView(panels);
    expect(view.actors.map((actor) => actor.actorId).sort()).toStrictEqual(
      reacted().sort(),
    );
    expect(
      linesSince(dirs.logs, Number.NEGATIVE_INFINITY).filter(
        (line) =>
          pairLine('dropped')(line) ||
          pairLine('not drawn')(line) ||
          pairTrouble(line),
      ),
    ).toStrictEqual([]);
  });
});
