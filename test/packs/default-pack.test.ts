/**
 * The character pack the app ships with (Story 3.10):
 * resources/default-pack/, its images (scripts/gen-default-pack.mjs), its
 * `.awpet` and the main build's plugin that makes it
 * (scripts/default-pack-plugin.ts), and what its entry draws and throws.
 *
 * The entry runs in a node:vm realm without Date, console, Intl or
 * Math.random and with frozen built-in prototypes, close to the sandbox's
 * Compartment (contract-pack.test.ts checks that realm in full; the real
 * sandbox is test/e2e/default-pack.spec.ts). Messages go in as JSON,
 * checked against stageMessageSchema, except the events, which go in as they
 * are: the stage sends no `hit` before Story 4.6.
 */
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { inflateSync } from 'node:zlib';
import { loadConfigFromFile, type Plugin } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildDefaultPack,
  defaultPackPlugin,
} from '../../scripts/default-pack-plugin';
import {
  buildPlane,
  buildSheet,
  IMAGE_DIR,
} from '../../scripts/gen-default-pack.mjs';
import {
  inspectPack,
  type PackInstallPlan,
} from '../../src/main/packs/inspect';
import { createStage } from '../../src/sandbox/worker-bootstrap';
import {
  DEFAULT_PACK_FILE,
  DRAW_MAX_BYTES,
  DRAW_MAX_COMMANDS,
  PARTICLE_EMITTERS_MAX,
} from '../../src/shared/constants';
import {
  countDrawCommands,
  countEmitters,
  jsonBytes,
} from '../../src/shared/draw-size';
import {
  ACTOR_ID_MAX_LENGTH,
  drawMessageSchema,
  type DrawCommand,
  type Facing,
  type FrameActorMotion,
  localPointSchema,
  manifestSchema,
  stageFireCallSchema,
  stageMessageSchema,
} from '../../src/shared/pack-api';
import { STATE_CODES, type StateCode } from '../../src/shared/states';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);
const PACK_DIR = path.dirname(IMAGE_DIR);

function readPackJson(name: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(PACK_DIR, name), 'utf8'));
}

const MANIFEST = manifestSchema.parse(readPackJson('manifest.json'));
const SHEET = (
  readPackJson('img/buddies.json') as {
    frames: Record<string, { frame: { w: number; h: number } }>;
  }
).frames;
const SHEET_FRAMES = Object.keys(SHEET);
const ENTRY = new vm.Script(
  `'use strict'; ${fs.readFileSync(path.join(PACK_DIR, MANIFEST.entry), 'utf8')}`,
  { filename: MANIFEST.entry },
);

/** An actor of this pack. */
interface Buddy {
  readonly actorId: string;
  readonly characterId: string;
}

/** One actor of each character. */
const BUDDIES: readonly Buddy[] = MANIFEST.characters.map(({ id }) => ({
  actorId: `actor-${id}`,
  characterId: id,
}));
const [FIRST] = BUDDIES;

/** Another pack's actor. */
const OTHER = 'actor-other';

/** What the entry asked of `stage.fire`. */
interface Shot {
  readonly actorId: string;
  readonly shot: {
    readonly from: { readonly x: number; readonly y: number };
    readonly target: string;
    readonly object: string;
  };
}

interface Frame {
  readonly t: number;
  readonly state: StateCode;
  readonly motion?: Partial<FrameActorMotion>;
  /** Sent as they are: some are not in this stage's schema. */
  readonly events?: readonly object[];
}

interface PlayOptions {
  readonly buddies?: readonly Buddy[];
  /** Whether `init` has the buddies; else the test sends their `spawn`. */
  readonly inInit?: boolean;
  /** Whether another pack's actor is on stage too. */
  readonly other?: boolean;
  /** The parameter that turns the plane off; the manifest's default if not given. */
  readonly paperPlane?: boolean;
  /** The actors' state at `init`. */
  readonly state?: StateCode;
  /** What `stage.random` gives, every time. */
  readonly random?: number;
}

/** The parameters of a character, as the manifest has them. */
function paramsOf(characterId: string, paperPlane?: boolean) {
  const character = MANIFEST.characters.find(({ id }) => id === characterId);
  return {
    ...Object.fromEntries(
      (character?.params ?? []).map((param) => [param.key, param.default]),
    ),
    ...(paperPlane === undefined ? {} : { 'paper-plane': paperPlane }),
  };
}

/** The entry in a fresh realm, its actors on stage (`init`). */
function play({
  buddies = BUDDIES,
  inInit = true,
  other = true,
  paperPlane,
  state = 'waiting',
  random = 0.1,
}: PlayOptions = {}) {
  const shots: Shot[] = [];
  const realm = vm.createContext({});
  const load = vm.runInContext(
    `'use strict';
    for (const name of ['Date', 'console', 'Intl', 'WebAssembly']) {
      delete globalThis[name];
    }
    Math.random = () => { throw new TypeError('no Math.random'); };
    for (const type of [Object, Array, Function, String, Number, Map, Set]) {
      Object.freeze(type.prototype);
    }
    (factory, random, fired) => {
      const handlers = factory(Object.freeze({
        random: () => random,
        fire: (actorId, shot) => { fired(JSON.stringify({ actorId, shot })); },
      }));
      return (json) => {
        const message = JSON.parse(json);
        return handlers[message.type](message);
      };
    }`,
    realm,
  ) as (
    factory: unknown,
    random: number,
    fired: (json: string) => void,
  ) => (json: string) => unknown;
  const deliver = load(ENTRY.runInContext(realm), random, (json) => {
    shots.push(JSON.parse(json) as Shot);
  });
  let seq = 0;

  function send(message: object): unknown {
    return deliver(JSON.stringify(stageMessageSchema.parse(message)));
  }

  /** The draw of one tick where every buddy does the same, checked. */
  function frame({ t, state: now, motion = {}, events = [] }: Frame) {
    const message = stageMessageSchema.parse({
      type: 'frame',
      seq,
      t,
      dt: 0,
      actors: buddies.map(({ actorId }) => ({
        actorId,
        state: now,
        motion: {
          moving: false,
          facing: 'left',
          held: false,
          move: null,
          step: 0,
          progress: 0,
          returning: false,
          ...motion,
        },
      })),
      events: [],
    });
    const returned = deliver(JSON.stringify({ ...message, events }));
    const draw = structuredClone({ type: 'draw', seq, actors: returned });
    seq += 1;
    return drawMessageSchema.parse(draw);
  }

  send({
    type: 'init',
    actors: [
      ...(inInit ? buddies : []).map(({ actorId, characterId }) => ({
        own: true,
        actorId,
        characterId,
        params: paramsOf(characterId, paperPlane),
        state,
        displayName: null,
      })),
      ...(other ? [{ own: false, actorId: OTHER, state: 'idle' }] : []),
    ],
  });
  return { frame, send, shots };
}

/** The names of the sheet's frames `commands` draw. */
function framesOf(commands: readonly DrawCommand[] = []): string[] {
  return commands.flatMap((command) =>
    command.type === 'sprite' ? [String(command.frame)] : [],
  );
}

/** The times of a few seconds' ticks: more than any of its movements. */
const TICKS = Array.from({ length: 20 }, (_, i) => i * 230);

let temp: string;
let plan: PackInstallPlan;

beforeAll(async () => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'awp-default-pack-'));
  const file = path.join(temp, DEFAULT_PACK_FILE);
  fs.writeFileSync(file, (await buildDefaultPack(ROOT)).awpet);
  const inspection = await inspectPack(file, { find: () => undefined });
  if (!inspection.ok) {
    throw new Error(JSON.stringify(inspection.rejection));
  }
  ({ plan } = inspection);
});

afterAll(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

describe('the pack and its .awpet', () => {
  it('passes the import check with every file of its folder in it, for API 1.1, each character with all 8 states and a `near` (without one the stage never says someone came near)', () => {
    expect(plan.packId).toBe(path.basename(PACK_DIR));
    expect([...plan.files.keys()].sort()).toStrictEqual([
      'entry.js',
      'img/buddies.json',
      'img/buddies.png',
      'img/plane.png',
      'manifest.json',
    ]);
    expect(plan.index.apiVersion).toBe('1.1');
    for (const { states, near } of MANIFEST.characters) {
      expect([...states].sort()).toStrictEqual([...STATE_CODES].sort());
      expect(near).toBeDefined();
    }
  });

  it('the main build (npm start and the packaged app alike) runs the plugin, which emits the .awpet next to main.cjs and watches its sources', async () => {
    // Forge's typings add its own fields to ConfigEnv; the file reads none.
    const loaded = await loadConfigFromFile(
      { command: 'build', mode: 'production' } as Parameters<
        typeof loadConfigFromFile
      >[0],
      path.join(ROOT, 'vite.main.config.mts'),
      ROOT,
      'silent',
    );
    const plugin = defaultPackPlugin();
    const plugins = (loaded?.config.plugins ?? []).flat() as Plugin[];
    expect(plugins.map(({ name }) => name)).toContain(plugin.name);

    const emitted: { fileName: string; source: Buffer }[] = [];
    const watched: string[] = [];
    (plugin.configResolved as (config: { root: string }) => void)({
      root: ROOT,
    });
    await (plugin.buildStart as (this: unknown) => Promise<void>).call({
      addWatchFile: (file: string) => watched.push(file),
      emitFile: (file: { fileName: string; source: Buffer }) =>
        emitted.push(file),
    });

    expect(plugin.apply).toBe('build');
    expect(emitted.map(({ fileName }) => fileName)).toStrictEqual([
      DEFAULT_PACK_FILE,
    ]);
    // The same bytes each time: one time and one order for every file.
    expect(
      emitted[0]?.source.equals((await buildDefaultPack(ROOT)).awpet),
    ).toBe(true);
    expect(watched).toContain(path.join(PACK_DIR, 'entry.js'));
    expect(watched).toHaveLength(plan.files.size);
  });

  it('its images are what scripts/gen-default-pack.mjs draws, pixel by pixel', () => {
    const sheet = buildSheet();
    const plane = buildPlane();
    expect(readPackJson('img/buddies.json')).toStrictEqual(sheet.json);
    for (const [name, image] of [
      ['buddies.png', sheet.image],
      ['plane.png', plane],
    ] as const) {
      const pixels = pixelsOf(fs.readFileSync(path.join(IMAGE_DIR, name)));
      expect([pixels.width, pixels.height], name).toStrictEqual([
        image.width,
        image.height,
      ]);
      expect(pixels.data.equals(image.data), name).toBe(true);
    }
  });
});

/** The RGBA pixels of a PNG the script wrote: 8-bit, rows without a filter. */
function pixelsOf(png: Buffer) {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const parts: Buffer[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') {
      parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
    }
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * 4 + 1;
  const rows = Array.from({ length: height }, (_, y) => {
    expect(raw[y * stride]).toBe(0);
    return raw.subarray(y * stride + 1, (y + 1) * stride);
  });
  return { width, height, data: Buffer.concat(rows) };
}

describe('what it draws', () => {
  const cases = (['left', 'right'] as const).flatMap((facing) =>
    [
      ['standing', {}],
      ['walking', { moving: true }],
      ['held', { held: true }],
    ].map(([what, motion]) => ({
      what: String(what),
      facing: facing as Facing,
      motion: { ...(motion as Partial<FrameActorMotion>), facing },
    })),
  );

  it.each(cases)(
    '$what, facing $facing: every character in every state has a valid draw, of pictures in the sheet only',
    ({ motion }) => {
      for (const state of STATE_CODES) {
        const { frame } = play({ state });
        for (const t of TICKS) {
          const { actors } = frame({ t, state, motion });
          for (const { actorId, characterId } of BUDDIES) {
            const commands = actors[actorId] ?? [];
            const names = framesOf(commands);
            expect(names).toContain(`body-${characterId}`);
            expect(
              names.filter((name) => !SHEET_FRAMES.includes(name)),
            ).toEqual([]);
          }
        }
      }
    },
  );

  it('facing right is facing left mirrored: every picture on the other side, all but the signs that would read backwards turned over too', () => {
    const asIs = ['dot', 'question', 'z', 'tap', 'drop'];
    /** Each picture's middle, and which way it is drawn. */
    const parts = (commands: readonly DrawCommand[] = []) =>
      commands.flatMap((command) => {
        if (command.type === 'particles') {
          return [{ name: command.preset, x: command.x ?? 0, way: 1 }];
        }
        if (command.type !== 'sprite') {
          return [];
        }
        const name = String(command.frame);
        const { w, h } = SHEET[name].frame;
        const { x = 0, scaleX = 1, scaleY = 1, rotation = 0 } = command;
        const middle =
          x +
          (Math.cos(rotation) * w * scaleX - Math.sin(rotation) * h * scaleY) /
            2;
        return [{ name, x: middle, way: Math.sign(scaleX) }];
      });
    for (const state of STATE_CODES) {
      for (const moving of [false, true]) {
        const left = play({ state });
        const right = play({ state });
        for (const t of TICKS) {
          const [from, to] = [
            left.frame({ t, state, motion: { moving, facing: 'left' } }),
            right.frame({ t, state, motion: { moving, facing: 'right' } }),
          ].map(({ actors }) => parts(actors[BUDDIES[0].actorId]));
          expect(to.map(({ name }) => name)).toStrictEqual(
            from.map(({ name }) => name),
          );
          for (const [i, { name, x, way }] of from.entries()) {
            const turned = asIs.includes(name) || !SHEET_FRAMES.includes(name);
            expect(to[i].x, `${state} ${name}`).toBeCloseTo(-x, 1);
            expect(to[i].way, `${state} ${name}`).toBe(turned ? way : -way);
          }
        }
      }
    }
  });

  it('walking, the legs swing apart and no one sits; held, it is startled; asleep, it sits, with a z until it is held', () => {
    const ticks = (state: StateCode, motion: Partial<FrameActorMotion>) => {
      const { frame } = play({ state });
      return TICKS.map(
        (t) => frame({ t, state, motion }).actors[BUDDIES[0].actorId] ?? [],
      );
    };
    const turnsOfLegs = (commands: readonly DrawCommand[]) =>
      commands.flatMap((command) =>
        command.type === 'sprite' &&
        String(command.frame) === `leg-${BUDDIES[0].characterId}`
          ? [command.rotation ?? 0]
          : [],
      );
    for (const state of STATE_CODES) {
      const walking = ticks(state, { moving: true }).map(turnsOfLegs);
      for (const [one, two] of walking) {
        expect(two, state).toBeCloseTo(-one, 3);
      }
      expect(Math.max(...walking.map(([one]) => one)), state).toBeGreaterThan(
        0.2,
      );
      const held = ticks(state, { held: true }).map(framesOf);
      expect(held.every((names) => names.includes('face-startled'))).toBe(true);
      expect(held.some((names) => names.includes('z'))).toBe(false);
    }
    const asleep = ticks('idle', {});
    expect(asleep.map(turnsOfLegs)).toStrictEqual(
      TICKS.map(() => [1.5708, 1.5708]),
    );
    expect(asleep.map(framesOf).some((names) => names.includes('z'))).toBe(
      true,
    );
  });

  it('one that comes on stage later (`spawn`) is drawn too, until it leaves', () => {
    const [buddy] = BUDDIES;
    const { frame, send } = play({ buddies: [buddy], inInit: false });
    send({
      type: 'spawn',
      ...buddy,
      params: paramsOf(buddy.characterId),
      state: 'working',
      displayName: null,
    });
    expect(
      framesOf(frame({ t: 0, state: 'working' }).actors[buddy.actorId]),
    ).toContain(`body-${buddy.characterId}`);
    send({ type: 'despawn', actorId: buddy.actorId });
    expect(frame({ t: 100, state: 'working' }).actors).toStrictEqual({});
  });

  it.each(BUDDIES)(
    '$characterId: its 8 states differ in the pictures shown, not only in how it moves',
    (buddy) => {
      const looks = STATE_CODES.map((state) => {
        const { frame } = play({ buddies: [buddy], state });
        const names = new Set(
          TICKS.flatMap((t) =>
            framesOf(frame({ t, state }).actors[buddy.actorId]),
          ),
        );
        // When one blinks says nothing of its state.
        return [...names]
          .filter((name) => !name.endsWith('-shut'))
          .sort()
          .join(' ');
      });
      expect(new Set(looks).size).toBe(STATE_CODES.length);
    },
  );

  it('done and error have particles of their own', () => {
    const { frame } = play();
    const presets = (t: number, state: StateCode) =>
      (frame({ t, state }).actors[BUDDIES[0].actorId] ?? []).flatMap(
        (command) => (command.type === 'particles' ? [command.preset] : []),
      );
    expect(presets(0, 'working')).toStrictEqual([]);
    expect(presets(100, 'done')).toStrictEqual(['confetti']);
    expect(presets(200, 'error')).toStrictEqual(['smoke']);
  });

  it('hit: the one that was hit is red with crosses for eyes for a moment, the others are not', () => {
    const { frame } = play();
    const bodies = (t: number, events?: object[]) => {
      const { actors } = frame({ t, state: 'working', events });
      return BUDDIES.map(({ actorId }) =>
        framesOf(actors[actorId]).filter(
          (name) => name.startsWith('body-') || name === 'face-hit',
        ),
      );
    };
    const usual = BUDDIES.map(({ characterId }) => [`body-${characterId}`]);

    expect(bodies(1000)).toStrictEqual(usual);
    const hit = { type: 'hit', actorId: FIRST?.actorId };
    const red = [['body-hit', 'face-hit'], ...usual.slice(1)];
    expect(bodies(1100, [hit])).toStrictEqual(red);
    expect(bodies(1500)).toStrictEqual(red);
    expect(bodies(2000)).toStrictEqual(usual);
  });

  it('near: it shows a heart when someone comes near, and not again for someone else right after', () => {
    const { frame } = play();
    const near = {
      type: 'proximity',
      actorId: FIRST?.actorId,
      otherActorId: OTHER,
      phase: 'begin',
      kind: 'near',
    };
    const hearts = (t: number, events?: object[]) => {
      const { actors } = frame({ t, state: 'working', events });
      return BUDDIES.map(
        ({ actorId }) =>
          framesOf(actors[actorId]).filter((name) => name === 'heart').length,
      );
    };
    const none = BUDDIES.map(() => 0);

    expect(hearts(1000, [near])).toStrictEqual(none);
    expect(hearts(1500)).toStrictEqual([1, ...none.slice(1)]);
    expect(hearts(3000, [near])).toStrictEqual(none);
    expect(hearts(3500)).toStrictEqual(none);
    expect(hearts(10000, [near])).toStrictEqual(none);
    expect(hearts(10500)).toStrictEqual([1, ...none.slice(1)]);
  });
});

describe('the paper plane', () => {
  const ALONE = BUDDIES.slice(0, 1);

  /** What is thrown when all go from working to done, and stay so for 3 s. */
  function finishWork(
    options: PlayOptions & { facing?: Facing } = {},
  ): readonly Shot[] {
    const { facing = 'left', ...rest } = options;
    const { frame, shots } = play({ state: 'working', ...rest });
    for (let t = 0; t <= 3000; t += 100) {
      frame({ t, state: 'done', motion: { facing } });
    }
    return shots;
  }

  it("one that just finished its work throws one at someone else, from the side it faces, in a call the sandbox's own stage.fire takes and sends on", () => {
    const shots = finishWork({ buddies: ALONE });

    expect(shots).toHaveLength(1);
    const [{ actorId, shot }] = shots as [Shot];
    expect(actorId).toBe(FIRST?.actorId);
    expect(shot.target).toBe(OTHER);
    expect(Object.keys(MANIFEST.projectiles ?? {})).toContain(shot.object);
    expect(localPointSchema.safeParse(shot.from).success).toBe(true);
    expect(shot.from.x).toBeLessThan(0);
    expect(
      finishWork({ buddies: ALONE, facing: 'right' })[0]?.shot.from.x,
    ).toBe(-shot.from.x);

    // Of the shot it sends on what this stage knows (`from` from Story 4.6).
    const calls: unknown[] = [];
    const stage = createStage(Object.freeze, (call) => calls.push(call)) as {
      fire(actorId: string, shot: unknown): void;
    };
    stage.fire(actorId, shot);
    expect(calls).toHaveLength(1);
    expect(stageFireCallSchema.parse(calls[0])).toMatchObject({
      actorId,
      target: OTHER,
      object: shot.object,
    });
  });

  it('of several that finish at once, only one throws', () => {
    expect(finishWork()).toHaveLength(1);
  });

  it.each<[string, PlayOptions]>([
    ['its parameter is off', { paperPlane: false }],
    ['it is alone on stage', { buddies: ALONE, other: false }],
    ['it was done already when it came on stage', { state: 'done' }],
    ['the dice say no', { random: 0.5 }],
  ])('none when %s', (_why, options) => {
    expect(finishWork(options)).toStrictEqual([]);
  });

  it('turned off for one character while on stage, the others still throw; turned off just before it would throw, it does not', () => {
    const [one, two] = BUDDIES;
    const off = (characterId: string) => ({
      type: 'params',
      characterId,
      params: paramsOf(characterId, false),
    });
    for (const at of [0, 500]) {
      const { frame, send, shots } = play({
        buddies: [one, two],
        state: 'working',
      });
      for (let t = 0; t <= 3000; t += 100) {
        if (t === at) {
          send(off(one.characterId));
        }
        frame({ t, state: 'done' });
      }
      // From the start, the turn goes to the next one; later, to no one.
      expect(shots.map(({ actorId }) => actorId)).toStrictEqual(
        at === 0 ? [two.actorId] : [],
      );
    }
  });

  it('back to work before it throws, it keeps the plane and may throw the next time it is done; having thrown, not within a minute', () => {
    const { frame, shots } = play({ buddies: ALONE, state: 'working' });
    const finish = (from: number, forMs: number) => {
      for (let t = from; t <= from + forMs; t += 100) {
        frame({ t, state: 'done' });
      }
      frame({ t: from + forMs + 100, state: 'working' });
      return shots.length;
    };
    expect(finish(0, 500)).toBe(0);
    expect(finish(1000, 1500)).toBe(1);
    expect(finish(50_000, 1500)).toBe(1);
    expect(finish(62_000, 1500)).toBe(2);
  });
});

describe('I/O matrix', () => {
  // 21 and 48 are the most that still show everything, and their arms and
  // legs; from 121 on not even everyone's body fits in one draw.
  it.each([21, 22, 48, 49, 60, 120, 121, 300])(
    '角色很多: with %i actors at once, the draw stays within the limits of commands, emitters and bytes; up to 120, each has its body and face',
    (count) => {
      const buddies = Array.from({ length: count }, (_, i) => ({
        actorId: `actor-${i}-`.padEnd(ACTOR_ID_MAX_LENGTH, 'x'),
        characterId: MANIFEST.characters[i % MANIFEST.characters.length].id,
      }));
      const near = buddies.map(({ actorId }) => ({
        type: 'proximity',
        actorId,
        otherActorId: OTHER,
        phase: 'begin',
        kind: 'near',
      }));
      // error has particles, thinking the most to show; both with a heart.
      for (const state of ['error', 'thinking'] as const) {
        const { frame } = play({ buddies, state });
        frame({ t: 0, state, events: near });
        for (const t of [300, 600, 900]) {
          const draw = frame({ t, state });
          expect(
            countDrawCommands(draw, Number.POSITIVE_INFINITY),
          ).toBeLessThanOrEqual(DRAW_MAX_COMMANDS);
          expect(
            countEmitters(draw, Number.POSITIVE_INFINITY),
          ).toBeLessThanOrEqual(PARTICLE_EMITTERS_MAX);
          expect(jsonBytes(draw, Number.POSITIVE_INFINITY)).toBeLessThanOrEqual(
            DRAW_MAX_BYTES,
          );
          if (count > 120) {
            continue;
          }
          for (const { actorId, characterId } of buddies) {
            const names = framesOf(draw.actors[actorId]);
            expect(names).toContain(`body-${characterId}`);
            expect(names.some((name) => name.startsWith('face-'))).toBe(true);
          }
        }
      }
    },
  );

  it('舞台沒有 hit: without one, or with events it does not know, it goes on as usual', () => {
    const usual = play();
    const puzzled = play();
    for (const t of TICKS) {
      expect(
        puzzled.frame({
          t,
          state: 'working',
          events: [
            { type: 'something-new', actorId: FIRST?.actorId },
            { type: 'something-else' },
          ],
        }),
      ).toStrictEqual(usual.frame({ t, state: 'working' }));
    }
  });
});
