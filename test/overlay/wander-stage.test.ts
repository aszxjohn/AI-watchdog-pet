/**
 * overlay/world (Story 4.1): the overlay's wiring of wandering
 * (createWanderStage), with a recording wanderer and pack host: what each
 * tick steps and in which order, and where a display frame places and
 * faces the actors, and which one it says is held (Story 4.4); the
 * `proximity` events (Story 4.5) each tick adds after its own, from the
 * actors' hitboxes and `near` boxes × 大小, mirrored as they face; the
 * packs' `hold` and `face` calls, and a pack's sandbox gone (Story 4.8).
 */
import { describe, expect, it } from 'vitest';
import { packLook, type PackLook } from '../../src/overlay/looks';
import {
  createWanderer,
  type Wanderer,
  type WanderMember,
  type WorldRect,
} from '../../src/overlay/world/wander';
import { createWanderStage } from '../../src/overlay/world/wander-stage';
import type { WorldPoint } from '../../src/overlay/world/layout';
import type { WorldTick } from '../../src/overlay/world/world';
import {
  FIXED_PARAM_DEFAULTS,
  type FrameActorMotion,
  type FrameEvent,
  type LocalBox,
  manifestSchema,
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
  options: { view?: View | undefined; throws?: boolean; look?: PackLook } = {},
) {
  const calls: string[] = [];
  const steps: Step[] = [];
  const ticks: WorldTick[] = [];
  const positionsAt: number[] = [];
  /** What the wanderer's `hold` and `face` got, in order. */
  const told: unknown[][] = [];
  const placed = new Map<string, WorldPoint>([['a1', { x: 300, y: 700 }]]);
  const motions = new Map<string, FrameActorMotion>([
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
  };
  let view = 'view' in options ? options.view : viewOf();
  let holding: string | undefined;
  const stage = createWanderStage({
    wanderer,
    packHost: {
      tick: (tick) => {
        calls.push('tick');
        ticks.push(tick);
      },
    },
    view: () => view,
    look: (packId) => (packId === ALPHA ? (options.look ?? LOOK) : undefined),
    time: () => 1234,
    held: () => holding,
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
      packHost: { tick: (tick) => ticks.push(tick) },
      view: () => viewOf(),
      look: (packId) => (packId === ALPHA ? lookWith('1.0', NEAR) : undefined),
      time: () => 0,
      held: () => undefined,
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
      target: 'a2',
      object: 'spark',
    });

    expect(t.told).toStrictEqual([
      ['hold', 'a1', true],
      ['face', 'a2', 'right', 1234],
    ]);
  });

  it('沙盒沒了: every actor of that pack on stage is on hold no longer, and no other pack’s; nothing with no StageView yet', () => {
    const t = setup();
    t.stage.onSandboxGone(ALPHA);
    expect(t.told).toStrictEqual([
      ['hold', 'a1', false],
      ['hold', 'a2', false],
    ]);

    const early = setup({ view: undefined });
    early.stage.onSandboxGone(ALPHA);
    expect(early.told).toStrictEqual([]);
  });
});
