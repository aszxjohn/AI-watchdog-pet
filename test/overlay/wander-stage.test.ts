/**
 * overlay/world (Story 4.1): the overlay's wiring of wandering
 * (createWanderStage), with a recording wanderer and pack host: what each
 * tick steps and in which order, and where a display frame places and
 * faces the actors, and which one it says is held (Story 4.4).
 */
import { describe, expect, it } from 'vitest';
import { packLook, type PackLook } from '../../src/overlay/looks';
import type {
  Wanderer,
  WanderMember,
  WorldRect,
} from '../../src/overlay/world/wander';
import { createWanderStage } from '../../src/overlay/world/wander-stage';
import type { WorldPoint } from '../../src/overlay/world/layout';
import {
  FIXED_PARAM_DEFAULTS,
  type FrameActorMotion,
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

function setup(options: { view?: View | undefined; throws?: boolean } = {}) {
  const calls: string[] = [];
  const steps: Step[] = [];
  const positionsAt: number[] = [];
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
  };
  const view = 'view' in options ? options.view : viewOf();
  let holding: string | undefined;
  const stage = createWanderStage({
    wanderer,
    packHost: {
      tick: () => {
        calls.push('tick');
      },
    },
    view: () => view,
    look: (packId) => (packId === ALPHA ? LOOK : undefined),
    time: () => 1234,
    held: () => holding,
  });
  return {
    stage,
    calls,
    steps,
    positionsAt,
    placed,
    hold: (actorId: string | undefined) => {
      holding = actorId;
    },
  };
}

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

  it('the packs hear the tick even if wandering throws; the throw goes on (the world logs it)', () => {
    const t = setup({ throws: true });

    expect(() => t.stage.onTick({ t: 0, events: [] })).toThrow(
      'wandering failed',
    );
    expect(t.calls).toStrictEqual(['step', 'tick']);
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
