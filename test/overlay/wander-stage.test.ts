/**
 * overlay/world (Story 4.1): the overlay's wiring of wandering
 * (createWanderStage), with a recording wanderer and pack host: what each
 * tick steps and in which order, and where a display frame places and
 * faces the actors, and which one it says is held (Story 4.4); the
 * `proximity` events (Story 4.5) each tick adds after its own, from the
 * actors' hitboxes and `near` boxes × 大小, mirrored as they face;
 * `stage.fire` (Story 4.6): where it is fired from and at, with what, and
 * the `hit` events each tick adds after those; the packs' `hold` and
 * `face` calls, and a pack's sandbox gone (Story 4.8); the state and the
 * state's move each member is stepped with (Story 4.12); `stage.interact`
 * (Story 4.11): which targets it reaches, on which side, and the next tick
 * adding its `interact` events after the `hit` ones.
 */
import { describe, expect, it } from 'vitest';
import { packLook, type PackLook } from '../../src/overlay/looks';
import type { SceneInput } from '../../src/overlay/renderer/scene';
import type { FlyingProjectile } from '../../src/overlay/world/projectiles';
import type { WanderMember } from '../../src/overlay/world/walker';
import { createWanderer, type Wanderer } from '../../src/overlay/world/wander';
import {
  createWanderStage,
  type Placing,
} from '../../src/overlay/world/wander-stage';
import { FRAME_EVENTS_MAX } from '../../src/shared/constants';
import type { WorldPoint, WorldRect } from '../../src/overlay/world/geometry';
import type { WorldTick } from '../../src/overlay/world/world';
import {
  type ActorMotion,
  FIXED_PARAM_DEFAULTS,
  type FrameEvent,
  type LocalBox,
  manifestSchema,
  moveOf,
  type StageCall,
} from '../../src/shared/pack-api';
import type { StagePack } from '../../src/shared/packs';
import type { StageActor } from '../../src/shared/pool';
import type { StageView } from '../../src/shared/stage-view';
import { contractManifest } from '../helpers/awpet';

const ALPHA = 'alpha-pack';

function stagePack(id: string): StagePack {
  return {
    id,
    name: id,
    version: '1.0.0',
    apiVersion: '1.0',
    characters: [{ id: 'probe-one', name: '甲', height: 110 }],
    compatibility: { compatible: true },
  };
}

function actor(
  actorId: string,
  characterKey: `${string}/${string}`,
  state: StageActor['state'] = 'working',
): StageActor {
  return {
    actorId,
    sessionKey: `claude-code:${actorId}`,
    characterKey,
    state,
    confidence: 'exact',
    displayName: null,
  };
}

const LOOK: PackLook = packLook(
  ALPHA,
  '1.0.0',
  manifestSchema.parse({ ...contractManifest(), id: ALPHA }),
  {},
);

/**
 * The contract pack's manifest declaring `apiVersion`, its `probe-one` with
 * a hitbox off centre (−30 to 10 across, so mirroring moves it) and the
 * `near` boxes given, if any.
 */
function lookWith(
  apiVersion: '1.0' | '1.1',
  near?: readonly LocalBox[],
): PackLook {
  const manifest = contractManifest();
  const [probeOne, ...others] = manifest['characters'] as Record<
    string,
    unknown
  >[];
  return packLook(
    ALPHA,
    '1.0.0',
    manifestSchema.parse({
      ...manifest,
      id: ALPHA,
      apiVersion,
      characters: [
        {
          ...probeOne,
          hitbox: { x: -30, y: -110, width: 40, height: 110 },
          ...(near === undefined ? {} : { near }),
        },
        ...others,
      ],
    }),
    {},
  );
}

/** Reaching forward (facing left): docs/pack-api-v1.md's example. */
const NEAR: readonly LocalBox[] = [
  { x: -140, y: -100, width: 100, height: 100 },
  { x: -40, y: -130, width: 80, height: 30 },
];

/** A display right of the primary, its Dock on the left. */
const CANVAS: NonNullable<StageView['canvas']> = {
  displayId: 2,
  bounds: { x: 1512, y: -200, width: 1920, height: 1080 },
  workArea: { x: 1592, y: -175, width: 1840, height: 1055 },
  scaleFactor: 1,
  fallback: false,
};

/** That work area in world coordinates. */
const AREA: WorldRect = { x: 80, y: 25, width: 1840, height: 1055 };

type View = Pick<StageView, 'actors' | 'characters' | 'packs' | 'canvas'>;

function viewOf(canvas: View['canvas'] = CANVAS): View {
  return {
    actors: [
      actor('a1', `${ALPHA}/probe-one`),
      // Its state maps to nothing: the placeholder, still placed.
      actor('a2', `${ALPHA}/probe-one`, 'error'),
      // Its pack is not installed: on stage, not placed.
      actor('x1', 'missing-pack/probe-one'),
    ],
    characters: {
      [`${ALPHA}/probe-one`]: {
        params: {},
        fixed: {
          scale: 1.5,
          inPool: true,
          badges: true,
          wander: FIXED_PARAM_DEFAULTS.wander,
        },
      },
    },
    packs: { installed: [stagePack(ALPHA)] },
    canvas,
  };
}

interface Step {
  readonly t: number;
  readonly area: WorldRect;
  readonly members: readonly WanderMember[];
  readonly onStage: ReadonlySet<string>;
}

function setup(
  options: {
    view?: View | undefined;
    throws?: boolean;
    look?: PackLook;
    random?: () => number;
    /** The packs in trouble (pack-host's troubled()); none by default. */
    troubled?: ReadonlySet<string>;
  } = {},
) {
  const calls: string[] = [];
  const steps: Step[] = [];
  const ticks: WorldTick[] = [];
  const positionsAt: number[] = [];
  /** What the wanderer's `hold`, `face` and `move` got, in order. */
  const told: unknown[][] = [];
  const placed = new Map<string, WorldPoint>([['a1', { x: 300, y: 700 }]]);
  const motions = new Map<string, ActorMotion>([
    ['a1', { moving: true, facing: 'right', held: false }],
  ]);
  const wanderer: Wanderer = {
    step(t, area, members, onStage) {
      calls.push('step');
      steps.push({ t, area, members, onStage });
      if (options.throws === true) {
        throw new Error('wandering failed');
      }
    },
    positions(t) {
      positionsAt.push(t);
      return placed;
    },
    motion: (actorId) => motions.get(actorId),
    grab: () => false,
    dragTo: () => {},
    drop: () => {},
    hold: (...args) => {
      told.push(['hold', ...args]);
    },
    face: (...args) => {
      told.push(['face', ...args]);
    },
    move: (...args) => {
      told.push(['move', ...args]);
    },
    stop: (...args) => {
      told.push(['stop', ...args]);
    },
  };
  let view = 'view' in options ? options.view : viewOf();
  let holding: string | undefined;
  let now = 1234;
  /** The textures there (Story 4.6), as `asset` or `asset#frame`. */
  const images = new Set<string>();
  const stage = createWanderStage({
    wanderer,
    packHost: {
      tick: (tick) => {
        calls.push('tick');
        ticks.push(tick);
      },
      troubled: (packId) => options.troubled?.has(packId) === true,
    },
    view: () => view,
    look: (packId) => (packId === ALPHA ? (options.look ?? LOOK) : undefined),
    time: () => now,
    held: () => holding,
    imageReady: (packId, version, asset, frame) =>
      packId === ALPHA &&
      version === '1.0.0' &&
      images.has(frame === undefined ? asset : `${asset}#${frame}`),
    ...(options.random === undefined ? {} : { random: options.random }),
  });
  return {
    stage,
    calls,
    steps,
    ticks,
    positionsAt,
    told,
    placed,
    motions,
    images,
    setTime: (t: number) => {
      now = t;
    },
    setView: (next: View) => {
      view = next;
    },
    hold: (actorId: string | undefined) => {
      holding = actorId;
    },
  };
}

function proximity(
  actorId: string,
  otherActorId: string,
  phase: 'begin' | 'end',
  kind: 'near' | 'touch',
): FrameEvent {
  return { type: 'proximity', actorId, otherActorId, phase, kind };
}

const ENTERS: readonly FrameEvent[] = [
  { type: 'enter', actorId: 'a1' },
  { type: 'enter', actorId: 'a2' },
];

describe('I/O matrix', () => {
  it('一般遊走: each tick moves the actors on to its time, within the work area in world coordinates, those scene.ts can place (the placeholder too) wandering and every actor on stage kept; before the packs hear it', () => {
    const t = setup();

    t.stage.onTick({ t: 500, events: [] });

    expect(t.calls).toStrictEqual(['step', 'tick']);
    const [step] = t.steps;
    expect(step?.t).toBe(500);
    expect(step?.area).toStrictEqual(AREA);
    expect(
      step?.members.map(({ key, hitbox, scale, wander }) => ({
        key,
        hitbox,
        scale,
        wander,
      })),
    ).toStrictEqual(
      ['a1', 'a2'].map((key) => ({
        key,
        hitbox: { x: -30, y: -110, width: 60, height: 110 },
        scale: 1.5,
        wander: FIXED_PARAM_DEFAULTS.wander,
      })),
    );
    expect(step?.onStage).toStrictEqual(new Set(['a1', 'a2', 'x1']));
  });

  it('換螢幕或工作區變小: the area follows the canvas: the whole canvas without a work area', () => {
    const t = setup({
      view: viewOf({
        displayId: 2,
        bounds: CANVAS.bounds,
        scaleFactor: 1,
        fallback: false,
      }),
    });

    t.stage.onTick({ t: 0, events: [] });

    expect(t.steps[0]?.area).toStrictEqual({
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
    });
  });

  it('nobody moves with no StageView yet or the canvas not placed; the packs still hear the tick', () => {
    for (const view of [undefined, viewOf(null)]) {
      const t = setup({ view });

      t.stage.onTick({ t: 0, events: [] });

      expect(t.calls).toStrictEqual(['tick']);
    }
  });

  it('the packs hear the tick even if wandering throws, with its own events only; the throw goes on (the world logs it)', () => {
    const t = setup({ throws: true, look: lookWith('1.0', NEAR) });
    t.placed.set('a2', { x: 100, y: 700 });

    expect(() => t.stage.onTick({ t: 0, events: ENTERS })).toThrow(
      'wandering failed',
    );
    expect(t.calls).toStrictEqual(['step', 'tick']);
    expect(t.ticks).toStrictEqual([{ t: 0, events: ENTERS }]);
  });

  it('暫停: a display frame places the actors where the wanderer has them at the world’s stage time then, and faces them as it last said, left for one it has not placed', () => {
    const t = setup();
    const { place, facing } = t.stage.placing();

    expect(place({ width: 1920, height: 1080 }, [])).toBe(t.placed);
    expect(t.positionsAt).toStrictEqual([1234]);
    expect(facing('a1')).toBe('right');
    expect(facing('x1')).toBe('left');
  });

  it('捏起來: each display frame says which actor the user holds now (grab.ts’s held), for scene.ts to draw it on top; none once put down', () => {
    const t = setup();

    expect(t.stage.placing().held).toBeUndefined();
    t.hold('a2');
    expect(t.stage.placing().held).toBe('a2');
    t.hold(undefined);
    expect(t.stage.placing().held).toBeUndefined();
  });

  it('顯示幀交給畫面: what placing() gives goes into buildScene as it is, each under a name of SceneInput’s and of a type it takes', () => {
    const t = setup();

    // overlay/main.ts spreads it into buildScene's input, where a name
    // SceneInput does not have would be dropped without an error (all but
    // `place` are optional there): such a name, or a type SceneInput does
    // not take, fails the type check on this line instead.
    const placing: Pick<SceneInput, keyof Placing> = t.stage.placing();

    expect(Object.keys(placing).sort()).toStrictEqual([
      'facing',
      'held',
      'place',
      'projectiles',
    ]);
  });
});

// Story 4.5: coming close and touching (proximity.ts).
describe('I/O matrix', () => {
  it('走進範圍: an actor’s hitbox coming into another’s near box, both × 大小 at their places, is near begin, after the tick’s own events, before the packs hear it', () => {
    const t = setup({ look: lookWith('1.0', NEAR) });
    // The first near box of a1 (at 300, facing left) is 90 to 240 across
    // at 大小 1.5 (160 to 260 at 1); a2's hitbox is 55 to 115 (70 to 110
    // at 1).
    t.motions.set('a1', { moving: false, facing: 'left', held: false });
    t.placed.set('a2', { x: 100, y: 700 });

    t.stage.onTick({ t: 500, events: ENTERS });

    expect(t.calls).toStrictEqual(['step', 'tick']);
    expect(t.positionsAt).toStrictEqual([500]);
    expect(t.ticks).toStrictEqual([
      {
        t: 500,
        events: [...ENTERS, proximity('a1', 'a2', 'begin', 'near')],
      },
    ]);
  });

  it('轉身: an actor turning right mirrors its near boxes about its origin, whatever its pack’s API: one left behind is near end', () => {
    for (const apiVersion of ['1.0', '1.1'] as const) {
      const t = setup({ look: lookWith(apiVersion, NEAR) });
      t.motions.set('a1', { moving: false, facing: 'left', held: false });
      t.placed.set('a2', { x: 100, y: 700 });
      t.stage.onTick({ t: 0, events: [] });

      // Facing right, a1 reaches 240 to 510 across: a2 is behind it.
      t.motions.set('a1', { moving: true, facing: 'right', held: false });
      t.stage.onTick({ t: 50, events: [] });

      expect(t.ticks.map((tick) => tick.events)).toStrictEqual([
        [proximity('a1', 'a2', 'begin', 'near')],
        [proximity('a1', 'a2', 'end', 'near')],
      ]);
    }
  });

  it('碰到: touching goes by the hitbox that takes the mouse: a 1.0 pack’s actor facing right has it mirrored, a 1.1 pack’s does not', () => {
    const touchesAt = (apiVersion: '1.0' | '1.1'): FrameEvent[] => {
      const t = setup({ look: lookWith(apiVersion) });
      // a1's hitbox: 285 to 345 across mirrored, 255 to 315 not;
      // a2's (facing left): 325 to 385.
      t.motions.set('a1', { moving: true, facing: 'right', held: false });
      t.placed.set('a2', { x: 370, y: 700 });
      t.stage.onTick({ t: 0, events: [] });
      return [...(t.ticks[0]?.events ?? [])];
    };

    expect(touchesAt('1.0')).toStrictEqual([
      proximity('a1', 'a2', 'begin', 'touch'),
      proximity('a2', 'a1', 'begin', 'touch'),
    ]);
    expect(touchesAt('1.1')).toStrictEqual([]);
  });

  it('範圍中離場: an actor leaving the stage while near another: its end follows the tick’s leave', () => {
    const t = setup({ look: lookWith('1.0', NEAR) });
    t.motions.set('a1', { moving: false, facing: 'left', held: false });
    t.placed.set('a2', { x: 100, y: 700 });
    t.stage.onTick({ t: 0, events: [] });
    const view = viewOf();
    t.setView({
      ...view,
      actors: view.actors.filter((each) => each.actorId !== 'a2'),
    });

    t.stage.onTick({ t: 50, events: [{ type: 'leave', actorId: 'a2' }] });

    expect(t.ticks[1]?.events).toStrictEqual([
      { type: 'leave', actorId: 'a2' },
      proximity('a1', 'a2', 'end', 'near'),
    ]);
  });

  it('暫時放不上: with the canvas not placed, nobody moves and the pairings on stage stay as they are; one gone from the stage meanwhile still gets its end', () => {
    const t = setup({ look: lookWith('1.0', NEAR) });
    t.motions.set('a1', { moving: false, facing: 'left', held: false });
    t.placed.set('a2', { x: 100, y: 700 });
    t.stage.onTick({ t: 0, events: [] });
    const unplaced = viewOf(null);
    t.setView(unplaced);
    t.placed.set('a2', { x: 1000, y: 700 });

    t.stage.onTick({ t: 50, events: [] });
    t.setView({
      ...unplaced,
      actors: unplaced.actors.filter((each) => each.actorId !== 'a2'),
    });
    t.stage.onTick({ t: 100, events: [] });

    expect(t.calls).toStrictEqual(['step', 'tick', 'tick', 'tick']);
    expect(t.ticks.map((tick) => tick.events)).toStrictEqual([
      [proximity('a1', 'a2', 'begin', 'near')],
      [],
      [proximity('a1', 'a2', 'end', 'near')],
    ]);
  });

  it('拖著碰: an actor the user drags (the real wanderer: grab, dragTo) counts where it is dragged: away from another is its ends, into another’s near box its begin', () => {
    const wanderer = createWanderer({ random: () => 0.5 });
    const ticks: WorldTick[] = [];
    const stage = createWanderStage({
      wanderer,
      packHost: { tick: (tick) => ticks.push(tick), troubled: () => false },
      view: () => viewOf(),
      look: (packId) => (packId === ALPHA ? lookWith('1.0', NEAR) : undefined),
      time: () => 0,
      held: () => undefined,
      imageReady: () => true,
    });
    stage.onTick({ t: 0, events: [] });
    const a1 = wanderer.positions(0).get('a1');
    expect(a1).toBeDefined();
    const from = a1 ?? { x: 0, y: 0 };

    expect(wanderer.grab('a2', 0)).toBe(true);
    wanderer.dragTo('a2', { x: from.x + 600, y: from.y });
    stage.onTick({ t: 50, events: [] });
    // Facing left, a1 reaches 210 to 60 left of its origin at 大小 1.5; a2's
    // hitbox 120 left of it is 165 to 105 left: in it, not touching.
    wanderer.dragTo('a2', { x: from.x - 120, y: from.y });
    stage.onTick({ t: 100, events: [] });

    expect(wanderer.positions(100).get('a2')).toStrictEqual({
      x: from.x - 120,
      y: from.y,
    });
    // With random() always 0.5 both come on at the same point: all begun.
    expect(ticks.map((tick) => tick.events)).toStrictEqual([
      [
        proximity('a1', 'a2', 'begin', 'near'),
        proximity('a2', 'a1', 'begin', 'near'),
        proximity('a1', 'a2', 'begin', 'touch'),
        proximity('a2', 'a1', 'begin', 'touch'),
      ],
      [
        proximity('a1', 'a2', 'end', 'touch'),
        proximity('a2', 'a1', 'end', 'touch'),
        proximity('a1', 'a2', 'end', 'near'),
        proximity('a2', 'a1', 'end', 'near'),
      ],
      [proximity('a1', 'a2', 'begin', 'near')],
    ]);
  });
});

// Story 4.6: firing, and what it hits (projectiles.ts, targets.ts).

const SHEET = {
  image: 'img/probe-two-sheet.png',
  data: {
    frames: {
      first: { frame: { x: 0, y: 0, w: 2, h: 2 } },
      second: { frame: { x: 2, y: 0, w: 2, h: 2 } },
    },
    meta: {
      image: 'probe-two-sheet.png',
      size: { w: 4, h: 2 },
      scale: 1 as const,
    },
  },
};

/** lookWith()'s, with projectiles of both forms and a spritesheet one. */
function lookFiring(apiVersion: '1.0' | '1.1' = '1.1'): PackLook {
  const { manifest } = lookWith(apiVersion);
  return packLook(
    ALPHA,
    '1.0.0',
    manifestSchema.parse({
      ...manifest,
      projectiles: {
        spark: 'spark',
        zap: { asset: 'spark', speed: 1000, range: 1500 },
        short: { asset: 'spark', range: 100 },
        sheet: 'probe-two-sheet',
      },
    }),
    { 'probe-two-sheet': SHEET },
  );
}

type FireCall = Extract<StageCall, { type: 'stage.fire' }>;

/** a1's `stage.fire` from 20 left of its feet and 60 up, as it draws. */
function fire(shot: Partial<FireCall> = {}): FireCall {
  return {
    type: 'stage.fire',
    actorId: 'a1',
    from: { x: -20, y: -60 },
    ...shot,
  };
}

/**
 * a1 at (300, 700) facing `facing`, a2 at (1000, 400) facing left: at 大小
 * 1.5, a2's hitbox is 955 to 1015 across and 235 to 400 down.
 */
function firing(options: {
  facing?: 'left' | 'right';
  apiVersion?: '1.0' | '1.1';
  random?: () => number;
}) {
  const { facing = 'left', apiVersion, random } = options;
  const t = setup({
    look: lookFiring(apiVersion),
    ...(random === undefined ? {} : { random }),
  });
  t.motions.set('a1', { moving: false, facing, held: false });
  t.placed.set('a2', { x: 1000, y: 400 });
  t.images.add('spark').add('probe-two-sheet#first');
  return {
    ...t,
    /** Fires `call` now; what is in flight then. */
    fired(call: FireCall): readonly FlyingProjectile[] {
      t.stage.onCall(ALPHA, call);
      return t.stage.placing().projectiles;
    },
  };
}

function hit(
  actorId: string,
  byActorId: string,
  projectile: 'generic' | 'custom' = 'generic',
): FrameEvent {
  return { type: 'hit', actorId, byActorId, projectile };
}

/** The middle of a2's hitbox (firing()), from where a1 fires. */
const TO_A2 = Math.atan2(317.5 - 610, 985 - 270);

describe('I/O matrix', () => {
  it('朝目標: fired at once from `from` × 大小 at the actor’s place at the world’s stage time, at the middle of the target’s hitbox, whatever the angle; with the 大小 of its actor', () => {
    const t = firing({});

    expect(t.fired(fire({ target: 'a2', angle: 90 }))).toStrictEqual([
      {
        id: 1,
        // 300 − 20 × 1.5, 700 − 60 × 1.5.
        x: 270,
        y: 610,
        rotation: TO_A2,
        scale: 1.5,
        image: null,
        generic: expect.any(String),
      },
    ]);
    expect(new Set(t.positionsAt)).toStrictEqual(new Set([1234]));
    // Straight on, whatever becomes of its target.
    t.placed.set('a2', { x: 1000, y: 900 });
    t.setTime(1334);
    const [flying] = t.stage.placing().projectiles;
    expect(flying?.rotation).toBe(TO_A2);
    expect(flying?.x).toBeCloseTo(270 + 90 * Math.cos(TO_A2));
    expect(flying?.y).toBeCloseTo(610 + 90 * Math.sin(TO_A2));
  });

  it('照角度、照面向: with no target by the angle, 90 straight down; with neither, level the way the actor faces', () => {
    const rotation = (
      facing: 'left' | 'right',
      shot: Partial<FireCall>,
    ): number | undefined => firing({ facing }).fired(fire(shot))[0]?.rotation;

    expect(rotation('left', { angle: 90 })).toBeCloseTo(Math.PI / 2);
    expect(rotation('left', { angle: 0 })).toBe(0);
    expect(rotation('left', {})).toBe(Math.PI);
    expect(rotation('right', {})).toBe(0);
  });

  it('目標無效: a target gone from the stage, not placed now, or the actor itself counts as none: by the angle, then the way it faces', () => {
    for (const target of ['gone', 'x1', 'a1']) {
      const t = firing({ facing: 'right' });

      expect(t.fired(fire({ target, angle: 90 }))[0]?.rotation).toBeCloseTo(
        Math.PI / 2,
      );
      expect(t.fired(fire({ target }))[1]?.rotation).toBe(0);
    }
  });

  it('1.0 包面向右: from and angle are mirrored with the actor, the way it faces and a target are not; a 1.1 pack’s are as given', () => {
    const fired = (apiVersion: '1.0' | '1.1', shot: Partial<FireCall> = {}) => {
      const [each] = firing({ facing: 'right', apiVersion }).fired(fire(shot));
      return [
        each?.x,
        each?.y,
        Math.round(Math.cos(each?.rotation ?? NaN) * 1000),
        Math.round(Math.sin(each?.rotation ?? NaN) * 1000),
      ];
    };

    // 30° down to the left on the pack's drawing, flipped: to the right.
    expect(fired('1.0', { angle: 150 })).toStrictEqual([330, 610, 866, 500]);
    expect(fired('1.1', { angle: 150 })).toStrictEqual([270, 610, -866, 500]);
    expect(fired('1.0')).toStrictEqual([330, 610, 1000, 0]);
    const toA2 = Math.atan2(317.5 - 610, 985 - 330);
    expect(fired('1.0', { target: 'a2' })).toStrictEqual([
      330,
      610,
      Math.round(Math.cos(toA2) * 1000),
      Math.round(Math.sin(toA2) * 1000),
    ]);
  });

  it('打中: the next tick’s events are its own, then proximity, then the hit, before the packs hear it; then it is gone', () => {
    const t = setup({ look: lookWith('1.1', NEAR) });
    t.motions.set('a1', { moving: false, facing: 'left', held: false });
    // As in 走進範圍 above: a2 comes into a1's near box, 55 to 115 across.
    t.placed.set('a2', { x: 100, y: 700 });
    t.setTime(1000);
    t.stage.onCall(ALPHA, fire({ target: 'a2' }));

    // 900 DIP a second (600 × 1.5): 155 left to go from 270 to 115.
    t.stage.onTick({ t: 1100, events: ENTERS });
    t.stage.onTick({ t: 1200, events: [] });
    t.stage.onTick({ t: 1300, events: [] });

    expect(t.ticks.map((tick) => tick.events)).toStrictEqual([
      [...ENTERS, proximity('a1', 'a2', 'begin', 'near')],
      [hit('a2', 'a1')],
      [],
    ]);
    expect(t.stage.placing().projectiles).toStrictEqual([]);
  });

  it('打中: a hit and a proximity event of one tick: the proximity first', () => {
    const t = setup({ look: lookWith('1.1', NEAR) });
    t.motions.set('a1', { moving: false, facing: 'left', held: false });
    t.placed.set('a2', { x: 100, y: 700 });
    t.setTime(1000);
    t.stage.onCall(ALPHA, fire({ target: 'a2' }));

    t.stage.onTick({ t: 1200, events: ENTERS });

    expect(t.ticks[0]?.events).toStrictEqual([
      ...ENTERS,
      proximity('a1', 'a2', 'begin', 'near'),
      hit('a2', 'a1'),
    ]);
  });

  it('打中: a 1.0 pack’s actor facing right is hit where it is drawn: its hitbox mirrored; a 1.1 pack’s is not mirrored', () => {
    const hitAt = (apiVersion: '1.0' | '1.1'): readonly FrameEvent[] => {
      const t = firing({ apiVersion, facing: 'right' });
      t.motions.set('a2', { moving: false, facing: 'right', held: false });
      // a2 is 330 to 390 across mirrored, 300 to 360 not; what a1 fires
      // goes straight down at 375 (its `from` is mirrored for 1.0 too).
      t.placed.set('a2', { x: 345, y: 900 });
      const x = apiVersion === '1.0' ? -50 : 50;
      t.stage.onCall(ALPHA, fire({ from: { x, y: -60 }, angle: 90 }));
      t.stage.onTick({ t: 1234 + 300, events: [] });
      return t.ticks[0]?.events ?? [];
    };

    expect(hitAt('1.0')).toStrictEqual([hit('a2', 'a1')]);
    expect(hitAt('1.1')).toStrictEqual([]);
  });

  it('S2 衝刺中被打: an actor dashing right over it between two ticks is hit, where it was at the last tick counting though nothing hit it then', () => {
    const t = firing({});
    // To the right from 270, 900 DIP a second: at 450, then 540.
    t.stage.onCall(ALPHA, fire({ angle: 0 }));
    // a2's hitbox is 655 to 715 across, then 375 to 435.
    t.placed.set('a2', { x: 700, y: 700 });
    t.stage.onTick({ t: 1234 + 200, events: [] });
    t.placed.set('a2', { x: 420, y: 700 });
    t.stage.onTick({ t: 1234 + 300, events: [] });

    expect(t.ticks.map((tick) => tick.events)).toStrictEqual([
      [],
      [hit('a2', 'a1')],
    ]);
  });

  it('S2 衝刺中被打: an actor the stage puts elsewhere because the canvas changed, or was away meanwhile, did not go over what is in between; the next tick counts how it moves again', () => {
    const smaller = {
      ...CANVAS,
      bounds: { ...CANVAS.bounds, width: CANVAS.bounds.width - 200 },
    };
    for (const between of [[], [null]]) {
      const t = firing({});
      t.stage.onCall(ALPHA, fire({ angle: 0 }));
      t.placed.set('a2', { x: 700, y: 700 });
      t.stage.onTick({ t: 1234 + 200, events: [] });
      for (const canvas of between) {
        t.setView(viewOf(canvas));
        t.stage.onTick({ t: 1234 + 250, events: [] });
      }
      t.setView(viewOf(between.length === 0 ? smaller : CANVAS));
      t.placed.set('a2', { x: 420, y: 700 });
      t.stage.onTick({ t: 1234 + 300, events: [] });
      expect(t.ticks.flatMap((tick) => tick.events)).toStrictEqual([]);

      t.placed.set('a2', { x: 800, y: 700 });
      t.stage.onTick({ t: 1234 + 350, events: [] });
      expect(t.ticks.at(-1)?.events).toStrictEqual([hit('a2', 'a1')]);
    }
  });

  it('沒打中: one that leaves the canvas is gone with no event', () => {
    const t = firing({});
    expect(t.fired(fire())).toHaveLength(1);

    // To the left from 270: past −100 after some 411 ms at 900 DIP a second.
    t.stage.onTick({ t: 1234 + 400, events: [] });
    expect(t.stage.placing().projectiles).toHaveLength(1);
    t.stage.onTick({ t: 1234 + 450, events: [] });

    expect(t.stage.placing().projectiles).toStrictEqual([]);
    expect(t.ticks.map((tick) => tick.events)).toStrictEqual([[], []]);
  });

  it('沒打中: with nothing in its way it flies its manifest projectile’s range × 大小, not the default one, then is gone with no event', () => {
    const t = firing({});
    expect(t.fired(fire({ object: 'short' }))).toHaveLength(1);

    // 100 × 1.5 DIP at 900 a second: some 167 ms.
    t.stage.onTick({ t: 1234 + 160, events: [] });
    expect(t.stage.placing().projectiles).toHaveLength(1);
    t.stage.onTick({ t: 1234 + 175, events: [] });

    expect(t.stage.placing().projectiles).toStrictEqual([]);
    expect(t.ticks.map((tick) => tick.events)).toStrictEqual([[], []]);
  });

  it('沒打中: it is the canvas it may leave, not the work area: past a Dock on the right it still flies, then is gone past the canvas’s own edge, with no event', () => {
    const t = firing({ facing: 'right' });
    // In world coordinates the work area ends at 1600, the canvas at 1920.
    t.setView(
      viewOf({
        ...CANVAS,
        workArea: { x: 1512, y: -175, width: 1600, height: 1055 },
      }),
    );
    expect(t.fired(fire())).toHaveLength(1);

    // From 270 at 900 DIP a second: at 1800, then at 2070.
    t.stage.onTick({ t: 1234 + 1700, events: [] });
    expect(t.stage.placing().projectiles).toHaveLength(1);
    t.stage.onTick({ t: 1234 + 2000, events: [] });

    expect(t.stage.placing().projectiles).toStrictEqual([]);
    expect(t.ticks.map((tick) => tick.events)).toStrictEqual([[], []]);
  });

  it('通用物件: the manifest projectile’s image, its speed × 大小, and a hit that says custom; a spritesheet’s first frame', () => {
    const t = firing({});
    const image = { packId: ALPHA, version: '1.0.0' };

    const fired = t.fired(fire({ object: 'zap', target: 'a2' }));
    expect(fired[0]?.image).toStrictEqual({
      ...image,
      asset: 'spark',
      frame: undefined,
    });
    expect(t.fired(fire({ object: 'sheet' }))[1]?.image).toStrictEqual({
      ...image,
      asset: 'probe-two-sheet',
      frame: 'first',
    });
    t.setTime(1334);
    // 1000 × 1.5 DIP a second.
    expect(t.stage.placing().projectiles[0]?.x).toBeCloseTo(
      270 + 150 * Math.cos(TO_A2),
    );

    t.stage.onTick({ t: 1234 + 600, events: [] });
    expect(t.ticks[0]?.events).toStrictEqual([hit('a2', 'a1', 'custom')]);
  });

  it('通用物件: no object, one that is not a key of the pack’s projectiles, or one whose image is not there (loading or failed) fires a random generic object; its hit says generic', () => {
    for (const object of [undefined, 'nothing', 'constructor', '', 'sheet']) {
      // 0.5 of five: the third.
      const t = firing({ random: () => 0.5 });
      t.images.delete('probe-two-sheet#first');
      const shot = {
        target: 'a2',
        ...(object === undefined ? {} : { object }),
      };

      expect(t.fired(fire(shot))).toMatchObject([
        { image: null, generic: 'stone' },
      ]);
      t.stage.onTick({ t: 1234 + 1000, events: [] });
      expect(t.ticks[0]?.events).toStrictEqual([hit('a2', 'a1')]);
    }
  });

  it('通用物件: a manifest projectile whose image is not there flies as a generic object, at its own speed × 大小 all the same; its hit says generic', () => {
    const t = firing({});
    t.images.delete('spark');
    expect(t.fired(fire({ object: 'zap', target: 'a2' }))[0]?.image).toBeNull();

    t.setTime(1334);
    // 1000 × 1.5 DIP a second, not the default 600 × 1.5.
    expect(t.stage.placing().projectiles[0]?.x).toBeCloseTo(
      270 + 150 * Math.cos(TO_A2),
    );
    t.stage.onTick({ t: 1234 + 600, events: [] });
    expect(t.ticks[0]?.events).toStrictEqual([hit('a2', 'a1')]);
  });

  it('射方離場: it flies on once the actor that fired it has left, and hits all the same, byActorId that actor’s', () => {
    const t = firing({});
    t.fired(fire({ object: 'spark', target: 'a2' }));
    const view = viewOf();
    t.setView({
      ...view,
      actors: view.actors.filter((each) => each.actorId !== 'a1'),
    });
    t.placed.delete('a1');

    t.stage.onTick({ t: 1234 + 1000, events: [] });

    expect(t.ticks[0]?.events).toStrictEqual([hit('a2', 'a1', 'custom')]);
  });

  it('射方包卸除: with its image gone at a tick, the same one flies on as its generic object', () => {
    const t = firing({ random: () => 0 });
    const [before] = t.fired(fire({ object: 'spark', target: 'a2' }));
    t.images.clear();

    t.stage.onTick({ t: 1234, events: [] });

    expect(before?.image).not.toBeNull();
    expect(t.stage.placing().projectiles).toStrictEqual([
      { ...before, image: null, generic: 'ball' },
    ]);
    t.images.add('spark');
    t.stage.onTick({ t: 1234 + 1000, events: [] });
    expect(t.ticks[1]?.events).toStrictEqual([hit('a2', 'a1')]);
  });

  it('最後一隻離場: with no actor on stage everything in flight is gone: at the tick that tells who left, or (paused, with no tick) at the display frame', () => {
    const empty = { ...viewOf(), actors: [] };
    const leave = { type: 'leave', actorId: 'a1' } as const;

    const ticked = firing({});
    expect(ticked.fired(fire())).toHaveLength(1);
    ticked.setView(empty);
    ticked.stage.onTick({ t: 1235, events: [leave] });
    ticked.setView(viewOf());
    expect(ticked.stage.placing().projectiles).toStrictEqual([]);
    expect(ticked.ticks[0]?.events).toStrictEqual([leave]);

    const paused = firing({});
    expect(paused.fired(fire())).toHaveLength(1);
    paused.setView(empty);
    expect(paused.stage.placing().projectiles).toStrictEqual([]);
    paused.setView(viewOf());
    expect(paused.stage.placing().projectiles).toStrictEqual([]);
  });

  it('nothing is fired for an actor not placed now (its pack’s look not come, no position yet) or not of the pack that calls, with no StageView, nor by any other call', () => {
    const t = firing({});
    t.stage.onCall(ALPHA, fire({ actorId: 'x1' }));
    t.stage.onCall('missing-pack', fire());
    t.stage.onCall(ALPHA, { type: 'stage.hold', actorId: 'a1', on: true });
    t.placed.delete('a1');
    t.stage.onCall(ALPHA, fire());
    expect(t.stage.placing().projectiles).toStrictEqual([]);

    const none = setup({ view: undefined });
    none.stage.onCall(ALPHA, fire());
    expect(none.stage.placing().projectiles).toStrictEqual([]);
  });
});

// Story 4.8: the pack host's onCall and onSandboxGone.
describe('I/O matrix', () => {
  it('轉向: a pack’s stage.hold and stage.face go to the wanderer, face with the world’s stage time now; stage.fire does not', () => {
    const t = setup();

    t.stage.onCall(ALPHA, { type: 'stage.hold', actorId: 'a1', on: true });
    t.stage.onCall(ALPHA, {
      type: 'stage.face',
      actorId: 'a2',
      direction: 'right',
    });
    t.stage.onCall(ALPHA, {
      type: 'stage.fire',
      actorId: 'a1',
      from: { x: 0, y: 0 },
      target: 'a2',
      object: 'spark',
    });

    expect(t.told).toStrictEqual([
      ['hold', 'a1', true],
      ['face', 'a2', 'right', 1234],
    ]);
  });

  it('沙盒沒了: every actor of that pack on stage is on hold no longer and has its move stopped by the stage (Stories 4.9, 4.12), and no other pack’s; nothing with no StageView yet', () => {
    const t = setup();
    t.stage.onSandboxGone(ALPHA);
    expect(t.told).toStrictEqual([
      ['hold', 'a1', false],
      ['stop', 'a1'],
      ['hold', 'a2', false],
      ['stop', 'a2'],
    ]);

    const early = setup({ view: undefined });
    early.stage.onSandboxGone(ALPHA);
    expect(early.told).toStrictEqual([]);
  });
});

// Story 4.9: the pack host's stage.move.
describe('I/O matrix', () => {
  /** The contract pack's `probe-one` `dash` (test/packs/contract-pack). */
  const DASH = moveOf(
    LOOK.manifest.characters.find(({ id }) => id === 'probe-one') ?? {},
    'dash',
  );

  function move(actorId: string, key: string | null): StageCall {
    return { type: 'stage.move', actorId, move: key };
  }

  it('包觸發: a key goes to the wanderer with the segments its actor’s character declares for it; null as it is', () => {
    expect(DASH?.length).toBeGreaterThan(1);
    const t = setup();

    t.stage.onCall(ALPHA, move('a1', 'dash'));
    t.stage.onCall(ALPHA, move('a2', null));

    expect(t.told).toStrictEqual([
      ['move', 'a1', { key: 'dash', segments: DASH }],
      ['move', 'a2', null],
    ]);
  });

  it('不認得的招式: nothing for a key its character does not declare (an inherited name too), an actor not placed or not of the pack that calls, or with no StageView', () => {
    const t = setup();
    t.stage.onCall(ALPHA, move('a1', 'spin'));
    t.stage.onCall(ALPHA, move('a1', 'constructor'));
    t.stage.onCall(ALPHA, move('x1', 'dash'));
    t.stage.onCall('missing-pack', move('a1', 'dash'));
    expect(t.told).toStrictEqual([]);

    const none = setup({ view: undefined });
    none.stage.onCall(ALPHA, move('a1', 'dash'));
    expect(none.told).toStrictEqual([]);
  });
});

// Story 4.12: each member's state and its state's move.
describe('I/O matrix', () => {
  /** The contract pack with `probe-one` declaring `stateMoves`. */
  function lookStateMoves(stateMoves: Record<string, string>): PackLook {
    const manifest = contractManifest();
    const [probeOne, ...others] = manifest['characters'] as Record<
      string,
      unknown
    >[];
    return packLook(
      ALPHA,
      '1.0.0',
      manifestSchema.parse({
        ...manifest,
        id: ALPHA,
        characters: [{ ...probeOne, stateMoves }, ...others],
      }),
      {},
    );
  }

  const STATE_LOOK = lookStateMoves({ thinking: 'dash', waiting: 'dash' });
  const DASH = moveOf(
    STATE_LOOK.manifest.characters.find(({ id }) => id === 'probe-one') ?? {},
    'dash',
  );

  /** viewOf() with a1 `done` (sent as `waiting`), a2 `working`. */
  function stateView(): View {
    return {
      ...viewOf(),
      actors: [
        actor('a1', `${ALPHA}/probe-one`, 'done'),
        actor('a2', `${ALPHA}/probe-one`, 'working'),
        actor('x1', 'missing-pack/probe-one'),
      ],
    };
  }

  function stepped(t: ReturnType<typeof setup>) {
    return t.steps[0]?.members.map(({ key, state, stateMove }) => ({
      key,
      state,
      stateMove,
    }));
  }

  it('狀態循環: each member is stepped with the state its pack is sent (after fallback) and the move its stateMoves names for that state, with its segments; null for a state with none', () => {
    expect(DASH?.length).toBeGreaterThan(1);
    const t = setup({ view: stateView(), look: STATE_LOOK });

    t.stage.onTick({ t: 0, events: [] });

    expect(stepped(t)).toStrictEqual([
      {
        key: 'a1',
        state: 'waiting',
        stateMove: { key: 'dash', segments: DASH },
      },
      { key: 'a2', state: 'working', stateMove: null },
    ]);
  });

  it('包出問題: while its pack is in trouble a member has no state’s move, its state all the same', () => {
    const t = setup({
      view: stateView(),
      look: STATE_LOOK,
      troubled: new Set([ALPHA]),
    });

    t.stage.onTick({ t: 0, events: [] });

    expect(stepped(t)).toStrictEqual([
      { key: 'a1', state: 'waiting', stateMove: null },
      { key: 'a2', state: 'working', stateMove: null },
    ]);
  });

  it('狀態循環: with the real wanderer, an actor in a state its stateMoves names runs that move from the next tick with no stage.move', () => {
    const wanderer = createWanderer({ random: () => 0.5 });
    const stage = createWanderStage({
      wanderer,
      packHost: { tick: () => {}, troubled: () => false },
      view: () => stateView(),
      look: (packId) => (packId === ALPHA ? STATE_LOOK : undefined),
      time: () => 0,
      held: () => undefined,
      imageReady: () => true,
    });

    stage.onTick({ t: 0, events: [] });
    stage.onTick({ t: 50, events: [] });

    expect(wanderer.motion('a1')?.move).toBe('dash');
    expect(wanderer.motion('a2')?.move ?? null).toBeNull();
  });

  it('S1 換版本: with the real wanderer, the move its pack stopped (stage.move null) runs again from the next tick once that version’s sandbox is gone', () => {
    const wanderer = createWanderer({ random: () => 0.5 });
    const stage = createWanderStage({
      wanderer,
      packHost: { tick: () => {}, troubled: () => false },
      view: () => stateView(),
      look: (packId) => (packId === ALPHA ? STATE_LOOK : undefined),
      time: () => 0,
      held: () => undefined,
      imageReady: () => true,
    });
    stage.onTick({ t: 0, events: [] });
    stage.onTick({ t: 50, events: [] });
    stage.onCall(ALPHA, { type: 'stage.move', actorId: 'a1', move: null });
    stage.onTick({ t: 100, events: [] });
    stage.onTick({ t: 150, events: [] });
    expect(wanderer.motion('a1')?.move ?? null).toBeNull();

    stage.onSandboxGone(ALPHA);
    stage.onTick({ t: 200, events: [] });

    expect(wanderer.motion('a1')).toMatchObject({ move: 'dash', step: 0 });
  });
});

// Story 4.11: a pack's stage.interact.
type InteractCall = Extract<StageCall, { type: 'stage.interact' }>;

/** a1's `stage.interact` doing `kind` to `targets`. */
function interact(
  targets: string[],
  kind: InteractCall['kind'] = 'greet',
  actorId = 'a1',
): InteractCall {
  return { type: 'stage.interact', actorId, kind, targets };
}

function interacted(
  targetId: string,
  side: 'left' | 'right',
  kind: InteractCall['kind'] = 'greet',
): FrameEvent {
  return { type: 'interact', actorId: 'a1', targetId, kind, side };
}

/**
 * a1 at (300, 700) facing left, its pack's API 1.1 (hitboxes not
 * mirrored): at 大小 1.5 its hitbox is 255 to 315 across (middle 285) and,
 * with NEAR, its first near box 90 to 240.
 */
function interacting(near?: readonly LocalBox[]) {
  const t = setup({ look: lookWith('1.1', near) });
  t.motions.set('a1', { moving: false, facing: 'left', held: false });
  return t;
}

describe('I/O matrix', () => {
  it('正常: the next tick adds each call’s events, in the order called, after its own, proximity and hit, judged at the world’s stage time when called; the tick after has none', () => {
    const t = interacting(NEAR);
    // a2 (55 to 115 across) is in a1's near box, to its left.
    t.placed.set('a2', { x: 100, y: 700 });
    t.setTime(1000);
    t.stage.onCall(ALPHA, fire({ target: 'a2' }));
    t.stage.onCall(ALPHA, interact(['a2']));
    t.stage.onCall(ALPHA, interact(['a1'], 'cheer', 'a2'));
    expect(new Set(t.positionsAt)).toStrictEqual(new Set([1000]));

    t.stage.onTick({ t: 1200, events: ENTERS });
    t.stage.onTick({ t: 1300, events: [] });

    expect(t.ticks.map((tick) => tick.events)).toStrictEqual([
      [
        ...ENTERS,
        proximity('a1', 'a2', 'begin', 'near'),
        hit('a2', 'a1'),
        interacted('a2', 'left'),
        {
          type: 'interact',
          actorId: 'a2',
          targetId: 'a1',
          kind: 'cheer',
          side: 'right',
        },
      ],
      [],
    ]);
  });

  it('正常: side is where the middle of the target’s hitbox was across from the actor’s when called; level with it, the way the actor faces; greet and cheer go however far', () => {
    const t = interacting();
    t.placed.set('a2', { x: 1000, y: 400 });
    t.stage.onCall(ALPHA, interact(['a2'], 'cheer'));
    t.placed.set('a2', { x: 300, y: 100 });
    t.stage.onCall(ALPHA, interact(['a2']));
    t.motions.set('a1', { moving: false, facing: 'right', held: false });
    t.stage.onCall(ALPHA, interact(['a2']));

    t.stage.onTick({ t: 0, events: [] });

    expect(t.ticks[0]?.events).toStrictEqual([
      interacted('a2', 'right', 'cheer'),
      interacted('a2', 'left'),
      interacted('a2', 'right'),
    ]);
  });

  it('對象跳過: one gone from the stage, not placed now, the actor itself, or named twice (sent once) is skipped; the others go', () => {
    const t = interacting();
    t.placed.set('a2', { x: 1000, y: 400 });

    t.stage.onCall(ALPHA, interact(['gone', 'a2', 'x1', 'a1', 'a2']));
    t.stage.onTick({ t: 0, events: [] });

    expect(t.ticks[0]?.events).toStrictEqual([interacted('a2', 'right')]);
  });

  it('太遠: high-five, tease and gift reach only a target in the actor’s near box or touching it; none once it is away', () => {
    for (const kind of ['high-five', 'tease', 'gift'] as const) {
      const t = interacting(NEAR);
      // Neither in a1's near box nor touching it.
      t.placed.set('a2', { x: 1000, y: 700 });
      t.stage.onCall(ALPHA, interact(['a2'], kind));
      t.stage.onTick({ t: 0, events: [] });
      // In its near box.
      t.placed.set('a2', { x: 100, y: 700 });
      t.stage.onCall(ALPHA, interact(['a2'], kind));
      t.stage.onTick({ t: 50, events: [] });

      expect(t.ticks.map((tick) => tick.events)).toStrictEqual([
        [],
        [
          proximity('a1', 'a2', 'begin', 'near'),
          interacted('a2', 'left', kind),
        ],
      ]);
    }
  });

  it('太遠: with no near box, only a target touching the actor is close', () => {
    const t = interacting();
    // Just left of a1's near box were it declared: 55 to 115.
    t.placed.set('a2', { x: 100, y: 700 });
    t.stage.onCall(ALPHA, interact(['a2'], 'high-five'));
    // 285 to 345 across: touching a1's 255 to 315.
    t.placed.set('a2', { x: 330, y: 700 });
    t.stage.onCall(ALPHA, interact(['a2'], 'high-five'));

    t.stage.onTick({ t: 0, events: [] });

    expect(t.ticks[0]?.events).toStrictEqual([
      proximity('a1', 'a2', 'begin', 'touch'),
      proximity('a2', 'a1', 'begin', 'touch'),
      interacted('a2', 'right', 'high-five'),
    ]);
  });

  it('發起者沒位置: nothing for an actor not placed now (no position, its pack’s look not come), not of the pack that calls, or with no StageView', () => {
    const t = interacting();
    t.placed.set('a2', { x: 1000, y: 400 });
    t.stage.onCall('missing-pack', interact(['a2']));
    t.stage.onCall(ALPHA, interact(['a2'], 'greet', 'x1'));
    t.placed.delete('a1');
    t.stage.onCall(ALPHA, interact(['a2']));
    t.stage.onTick({ t: 0, events: [] });
    expect(t.ticks[0]?.events).toStrictEqual([]);

    const none = setup({ view: undefined });
    none.stage.onCall(ALPHA, interact(['a2']));
    none.setView(viewOf());
    none.placed.set('a2', { x: 1000, y: 400 });
    none.stage.onTick({ t: 0, events: [] });
    expect(none.ticks[0]?.events).toStrictEqual([]);
  });

  it('the waiting events go with the tick even if wandering throws, after its own', () => {
    const t = setup({ throws: true, look: lookWith('1.1') });
    t.motions.set('a1', { moving: false, facing: 'left', held: false });
    t.placed.set('a2', { x: 1000, y: 400 });
    t.stage.onCall(ALPHA, interact(['a2']));

    expect(() => t.stage.onTick({ t: 0, events: ENTERS })).toThrow(
      'wandering failed',
    );
    expect(t.ticks).toStrictEqual([
      { t: 0, events: [...ENTERS, interacted('a2', 'right')] },
    ]);
  });

  it('at most FRAME_EVENTS_MAX events wait for the next tick, the oldest going first', () => {
    for (const extra of [0, 1]) {
      const t = interacting();
      t.placed.set('a2', { x: 1000, y: 400 });
      t.stage.onCall(ALPHA, interact(['a2'], 'cheer'));
      for (let i = 1; i < FRAME_EVENTS_MAX + extra; i += 1) {
        t.stage.onCall(ALPHA, interact(['a2']));
      }

      t.stage.onTick({ t: 0, events: [] });

      const events = t.ticks[0]?.events ?? [];
      expect(events).toHaveLength(FRAME_EVENTS_MAX);
      expect(events[0]).toStrictEqual(
        interacted('a2', 'right', extra === 0 ? 'cheer' : 'greet'),
      );
    }
  });
});
