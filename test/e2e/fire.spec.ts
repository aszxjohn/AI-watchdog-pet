/**
 * `stage.fire` and `hit` (Story 4.6) in real Electron: the production build
 * (`.vite/`, from scripts/e2e-build.mjs) launched by Playwright's
 * `_electron` with a temporary HOME and userData. Two synthetic Claude Code
 * sessions in that HOME, the second one written while the app runs, get the
 * two characters of the fire probe pack: the contract test pack under
 * another id, declaring API 1.1, its characters standing still at opposite
 * sides of the canvas, its entry wrapped so that once two of its actors are
 * there the first fires at the second every SHOT_EVERY_MS, and each `hit`
 * event it gets is written back with `stage.log`.
 *
 * What overlay/main.ts wires for it is tested nowhere else, so the test
 * takes each wire's own result:
 * - pack-host's `onCall`: without it nothing is fired, so nothing flies;
 * - `imageReady`: the hit says `custom` only when it finds the texture;
 * - the projectile layer: `drawnProjectiles` counts what it drew, and the
 *   projectile's image, which nothing else draws, is handed to WebGL only
 *   when PixiJS renders it, so only with the layer on the stage.
 * Nothing is read from the screen (no screenshot, no pixel), and nothing
 * connects anywhere but the app itself.
 */
import {
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {
  manifestSchema,
  PROJECTILE_RANGE_MAX,
} from '../../src/shared/pack-api';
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

/** The fire probe pack's id: no character or series name. */
const FIRE_PACK_ID = 'fire-probe';

/** What starts each `stage.log` line the probe writes. */
const TELL_PREFIX = 'awp-fire ';

/** The key in the pack's `assets` its projectile is drawn with. */
const SHOT_ASSET = 'spark';

/** The key in the pack's `projectiles`: not the asset's. */
const SHOT_OBJECT = 'zap';

/**
 * How fast it flies, in base pixels a second: slow, so that the time from
 * one character to the other (a third of the canvas apart at least) is far
 * longer than OVERLAY_POLL_MS on any display, and shorter than
 * HIT_TIMEOUT_MS on a wide one.
 */
const SHOT_SPEED = 200;

/**
 * How often the probe fires, in stage time: at most one `hit` line a
 * second, within what `stage.log` may write (STAGE_LOG_RATE_LIMIT).
 */
const SHOT_EVERY_MS = 1_000;

/** How long the probe's sandbox may take to be ready once launched. */
const READY_TIMEOUT_MS = 90_000;

/** How long the first draw may take to show once the sandbox is ready. */
const DRAWN_TIMEOUT_MS = 20_000;

/** How long after the second session is written a shot may first show. */
const FLYING_TIMEOUT_MS = 30_000;

/** How long a shot may take to hit once one was seen. */
const HIT_TIMEOUT_MS = 40_000;

/** How often the overlay's data attributes are read for a shot. */
const OVERLAY_POLL_MS = 100;

/**
 * The contract pack's manifest under the probe's id, at API 1.1: its
 * characters do not wander, and stand in the bottom corners' cells (6 and
 * 8 of the 3 x 3 grid) whichever session gets which.
 */
const MANIFEST = (() => {
  const contract = manifestSchema.parse(contractManifest());
  return manifestSchema.parse({
    ...contract,
    id: FIRE_PACK_ID,
    name: 'Fire probe',
    apiVersion: '1.1',
    characters: contract.characters.map((character, index) => ({
      ...character,
      defaults: { wander: { enabled: false, areas: [index === 0 ? 6 : 8] } },
    })),
    projectiles: {
      [SHOT_OBJECT]: {
        asset: SHOT_ASSET,
        speed: SHOT_SPEED,
        range: PROJECTILE_RANGE_MAX,
      },
    },
  });
})();

/**
 * The probe's entry: the contract pack's factory, called with `stage`,
 * inside a factory whose `frame` writes each `hit` event back as `awp-fire
 * hit <JSON>`, fires (see the file comment), saying once who at whom as
 * `awp-fire fires <JSON>`, and hands the message on: what it draws is the
 * contract pack's. ASCII only (actor ids are).
 */
function fireProbeEntry(): string {
  const contract = String(contractPackFiles().get('entry.js'))
    .trimEnd()
    .replace(/;$/, '');
  return `(function (stage) {
  'use strict';
  var inner = (
${contract}
  )(stage);
  var pair;
  var nextAt = 0;
  function tell(kind, value) {
    stage.log(${JSON.stringify(TELL_PREFIX)} + kind + ' ' + JSON.stringify(value));
  }
  return Object.assign({}, inner, {
    frame: function (message) {
      message.events.forEach(function (event) {
        if (event.type === 'hit') { tell('hit', event); }
      });
      if (pair === undefined && message.actors.length === 2) {
        pair = { by: message.actors[0].actorId, at: message.actors[1].actorId };
        tell('fires', pair);
      }
      if (pair !== undefined && message.t >= nextAt) {
        nextAt = message.t + ${SHOT_EVERY_MS};
        stage.fire(pair.by, {
          from: { x: 0, y: -50 },
          object: ${JSON.stringify(SHOT_OBJECT)},
          target: pair.at
        });
      }
      return inner.frame(message);
    }
  });
})
`;
}

/** Writes the probe pack to `<dir>/fire-probe.awpet`. */
async function writeFireProbe(dir: string): Promise<string> {
  const files: Map<string, Buffer | string> = contractPackFiles();
  files.set('manifest.json', manifestBytes(MANIFEST));
  files.set(MANIFEST.entry, fireProbeEntry());
  const file = path.join(dir, `${FIRE_PACK_ID}.awpet`);
  fs.writeFileSync(file, await zipBuffer(itemsOf(files, FIRE_PACK_ID)));
  return file;
}

/** A run log line of the probe starting with `text` (after `pack <id>: `). */
function fireLine(text: string): (line: RunLogLine) => boolean {
  const prefix = `pack ${FIRE_PACK_ID}: ${text}`;
  return (line) => line.category === 'packs' && line.message.startsWith(prefix);
}

/** Whether `line` says the probe's sandbox failed or was never made. */
function fireTrouble(line: RunLogLine): boolean {
  return (
    fireLine('sandbox failed')(line) ||
    fireLine('has an actor but gets no sandbox')(line)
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
  app = await launchStage(dirs, await writeFireProbe(dirs.root));
  await waitForLine(
    dirs.logs,
    fireLine('sandbox ready'),
    READY_TIMEOUT_MS,
    fireTrouble,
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
        path.join(test.info().project.outputDir, 'fire-run-log'),
        { recursive: true },
      );
    }
    removeDirs(dirs);
  }
});

/** What the probe wrote back as `kind` since `since`, parsed, in order. */
function told(kind: string, since: number): unknown[] {
  const match = fireLine(`stage.log: ${TELL_PREFIX}${kind} `);
  return linesSince(dirs.logs, since)
    .filter(match)
    .map((line) => JSON.parse(line.message.slice(line.message.indexOf('{'))));
}

/** The overlay body's data attributes. */
function overlayData(): Promise<Record<string, string | undefined>> {
  return readOverlayData(overlay);
}

/**
 * From now on, keeps the URL of each image handed to the overlay canvas's
 * WebGL context, on the page's `window` (a test value, not the app's).
 * PixiJS hands a texture's image over when it first renders something with
 * it, not when it is loaded or its sprite made.
 */
async function watchUploads(): Promise<void> {
  await overlay.evaluate(() => {
    type Upload = (...args: unknown[]) => void;
    interface GlContext {
      texImage2D: Upload;
      texSubImage2D: Upload;
    }
    const page = globalThis as unknown as {
      document: {
        querySelector(selector: string): {
          getContext(kind: string): GlContext | null;
        } | null;
      };
      awpE2eUploads?: string[];
    };
    const canvas = page.document.querySelector('body > canvas');
    const gl = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl');
    if (gl === null || gl === undefined) {
      throw new Error('no WebGL context');
    }
    const uploads: string[] = [];
    page.awpE2eUploads = uploads;
    for (const name of ['texImage2D', 'texSubImage2D'] as const) {
      const upload = gl[name].bind(gl);
      gl[name] = (...args) => {
        const image = args.at(-1) as { src?: unknown } | null | undefined;
        if (typeof image?.src === 'string') {
          uploads.push(image.src);
        }
        upload(...args);
      };
    }
  });
}

/** The images handed over since watchUploads(). */
function uploads(): Promise<string[]> {
  return overlay.evaluate(
    () =>
      (globalThis as unknown as { awpE2eUploads?: string[] }).awpE2eUploads ??
      [],
  );
}

test.describe('I/O matrix', () => {
  test("朝目標、打中: alone, the pack's first actor has nothing in flight; once the second is there it fires at it: something in flight is drawn (drawnProjectiles above 0) with the pack's image, and the pack (API 1.1) gets hit with exactly type, actorId, byActorId and projectile (custom), each time the second hit by the first", async () => {
    // One actor, drawn, with nothing to fire at.
    await expect
      .poll(async () => Number((await overlayData()).drawnSprites), {
        timeout: DRAWN_TIMEOUT_MS,
      })
      .toBeGreaterThanOrEqual(1);
    expect((await overlayData()).drawnProjectiles).toBe('0');
    await watchUploads();

    const since = Date.now();
    writeClaudeSession(dirs.home);

    await expect
      .poll(async () => Number((await overlayData()).drawnProjectiles), {
        intervals: [OVERLAY_POLL_MS],
        timeout: FLYING_TIMEOUT_MS,
      })
      .toBeGreaterThan(0);

    // The two actors on stage are the two the probe said: one at the other.
    await expect.poll(() => told('fires', since)).toHaveLength(1);
    const [pair] = told('fires', since) as { by: string; at: string }[];
    const { view } = await readStageView(panels);
    expect(view.actors.map((actor) => actor.actorId).sort()).toStrictEqual(
      [pair?.by, pair?.at].sort(),
    );

    // The image may not have been there for the first shots (generic).
    const hit = { type: 'hit', actorId: pair?.at, byActorId: pair?.by };
    await expect
      .poll(() => told('hit', since), { timeout: HIT_TIMEOUT_MS })
      .toContainEqual({ ...hit, projectile: 'custom' });
    for (const event of told('hit', since)) {
      expect(event).toStrictEqual({
        ...hit,
        projectile: expect.stringMatching(/^(?:generic|custom)$/),
      });
    }

    // And it was on screen: rendered, with the pack's own image.
    const image = MANIFEST.assets[SHOT_ASSET]?.path;
    expect(await uploads()).toContain(
      `pack://${FIRE_PACK_ID}/${MANIFEST.version}/${image}`,
    );
    expect(
      linesSince(dirs.logs, Number.NEGATIVE_INFINITY).filter(
        (line) =>
          fireLine('dropped')(line) ||
          fireLine('not drawn')(line) ||
          fireTrouble(line),
      ),
    ).toStrictEqual([]);
  });
});
