/**
 * overlay/world (Story 4.6): what `stage.fire` fires, in flight
 * (projectiles.ts): its direction, speed and range, what it hits tick by
 * tick from hitboxes already in world coordinates (and how far those moved
 * since the last tick: the Epic 4 closeout's S2), when it is gone, and
 * whether it is the pack's image or a generic object. Where it starts and
 * what it is aimed at (大小, facing) is wander-stage.test.ts's.
 */
import { describe, expect, it } from 'vitest';
import {
  createProjectiles,
  directionOf,
  GENERIC_OBJECTS,
  type PlacedBody,
  type ProjectileImage,
  type Projectiles,
  type Shot,
} from '../../src/overlay/world/projectiles';
import {
  PROJECTILE_EXIT_MARGIN,
  PROJECTILE_RANGE_DEFAULT,
  PROJECTILE_SPEED_DEFAULT,
  PROJECTILES_IN_FLIGHT_MAX,
} from '../../src/shared/constants';
import {
  type FrameEvent,
  PROJECTILE_RANGE_MAX,
  PROJECTILE_RANGE_MIN,
  PROJECTILE_SPEED_MAX,
  PROJECTILE_SPEED_MIN,
} from '../../src/shared/pack-api';

const CANVAS = { width: 1512, height: 982 };

/** Wide enough for the longest range. */
const WIDE = { width: 20_000, height: 982 };

const IMAGE: ProjectileImage = {
  packId: 'alpha-pack',
  version: '1.0.0',
  asset: 'spark',
  frame: undefined,
};

/** Fired by `a` from (100, 500) to the right, a generic object. */
function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    actorId: 'a',
    from: { x: 100, y: 500 },
    direction: 0,
    scale: 1,
    speed: undefined,
    range: undefined,
    image: null,
    ...overrides,
  };
}

/** An actor whose hitbox, 20 wide and 100 high, is from its place (`x`, `y`). */
function body(actorId: string, x: number, y = 450): PlacedBody {
  return { actorId, at: { x, y }, hitbox: { x, y, width: 20, height: 100 } };
}

function hit(
  actorId: string,
  byActorId = 'a',
  projectile: 'generic' | 'custom' = 'generic',
): FrameEvent {
  return { type: 'hit', actorId, byActorId, projectile };
}

/** A step at `t` with every image there. */
function step(
  projectiles: Projectiles,
  t: number,
  bodies: readonly PlacedBody[] = [],
  canvas = CANVAS,
): FrameEvent[] {
  return projectiles.step(t, canvas, bodies, () => true);
}

/** Where what is in flight is at `t`, each coordinate to a hundredth. */
function placesAt(projectiles: Projectiles, t: number): number[][] {
  return projectiles
    .flying(t)
    .map(({ x, y }) => [x, y].map((each) => Math.round(each * 100) / 100));
}

describe('I/O matrix', () => {
  it('朝目標、照角度、照面向: to the target first, whatever the angle; else by the angle, 0 to the right and 90 down; else level, the way it faces', () => {
    const from = { x: 100, y: 500 };
    const target = { x: 100, y: 200 };

    expect(
      directionOf({ from, target, angle: 90, facing: 'left' }),
    ).toBeCloseTo(-Math.PI / 2);
    const byAngle = (angle: number): number =>
      directionOf({ from, target: undefined, angle, facing: 'left' });
    expect(byAngle(0)).toBe(0);
    expect(byAngle(90)).toBeCloseTo(Math.PI / 2);
    expect(Math.sin(byAngle(-90))).toBeCloseTo(-1);
    // Any finite number is an angle.
    expect(byAngle(Number.MAX_VALUE)).not.toBeNaN();
    const level = { from, target: undefined, angle: undefined };
    expect(directionOf({ ...level, facing: 'right' })).toBe(0);
    expect(directionOf({ ...level, facing: 'left' })).toBe(Math.PI);
  });

  it('照角度: flies straight on from where it was fired, in stage time, between two ticks too; stage time standing still, so does it', () => {
    const projectiles = createProjectiles();
    projectiles.launch(shot({ direction: Math.PI / 2, speed: 200 }), 1_000);

    expect(placesAt(projectiles, 1_000)).toStrictEqual([[100, 500]]);
    step(projectiles, 1_050);
    expect(placesAt(projectiles, 1_050)).toStrictEqual([[100, 510]]);
    expect(placesAt(projectiles, 1_075)).toStrictEqual([[100, 515]]);
    step(projectiles, 1_050);
    expect(placesAt(projectiles, 1_050)).toStrictEqual([[100, 510]]);
  });

  it('速度與射程: the stage’s defaults when not given, × 大小, then held to the range a manifest may name', () => {
    /** How far `fired` is after 100 ms, and where it ends. */
    const flown = (fired: Partial<Shot>): number[] => {
      const projectiles = createProjectiles();
      projectiles.launch(shot(fired), 0);
      const at = (t: number): number =>
        (placesAt(projectiles, t)[0]?.[0] ?? NaN) - 100;
      return [at(100), at(1_000_000)];
    };

    expect(flown({})).toStrictEqual([
      PROJECTILE_SPEED_DEFAULT / 10,
      PROJECTILE_RANGE_DEFAULT,
    ]);
    expect(flown({ scale: 1.5 })).toStrictEqual([
      PROJECTILE_SPEED_DEFAULT * 0.15,
      PROJECTILE_RANGE_DEFAULT * 1.5,
    ]);
    expect(flown({ scale: 0.5, speed: 900, range: 1500 })).toStrictEqual([
      45, 750,
    ]);
    expect(
      flown({
        scale: 2,
        speed: PROJECTILE_SPEED_MAX,
        range: PROJECTILE_RANGE_MAX,
      }),
    ).toStrictEqual([PROJECTILE_SPEED_MAX / 10, PROJECTILE_RANGE_MAX]);
    expect(
      flown({
        scale: 0.5,
        speed: PROJECTILE_SPEED_MIN,
        range: PROJECTILE_RANGE_MIN,
      }),
    ).toStrictEqual([PROJECTILE_SPEED_MIN / 10, PROJECTILE_RANGE_MIN]);
  });

  it('打中: its centre reaching another actor’s hitbox is one hit, and it is gone; over or under the hitbox it is not', () => {
    const projectiles = createProjectiles();
    // 30 DIP a tick: at 130, then 160.
    projectiles.launch(shot(), 0);
    const bodies = [body('over', 110, 380), body('b', 150)];

    expect(step(projectiles, 50, bodies)).toStrictEqual([]);
    expect(step(projectiles, 100, bodies)).toStrictEqual([hit('b')]);
    expect(projectiles.flying(100)).toStrictEqual([]);
    expect(step(projectiles, 150, bodies)).toStrictEqual([]);
  });

  it('打中: never the actor that fired it, standing on its way; another’s way is its own', () => {
    const projectiles = createProjectiles();
    projectiles.launch(shot(), 0);
    projectiles.launch(shot({ actorId: 'b', direction: Math.PI }), 0);

    // `a` stands where both start: only b's hits it.
    expect(step(projectiles, 50, [body('a', 90)])).toStrictEqual([
      hit('a', 'b'),
    ]);
    expect(placesAt(projectiles, 50)).toStrictEqual([[130, 500]]);
  });

  it('打中: several in one tick, in the order fired', () => {
    const projectiles = createProjectiles();
    projectiles.launch(shot({ from: { x: 600, y: 500 } }), 0);
    projectiles.launch(shot({ actorId: 'c', image: IMAGE }), 0);

    expect(
      step(projectiles, 50, [body('b', 120), body('d', 610)]),
    ).toStrictEqual([hit('d'), hit('b', 'c', 'custom')]);
  });

  it('高速: going right over a hitbox within one tick hits it, whichever way it flies; a slanting way past its corner does not', () => {
    const fast = { speed: PROJECTILE_SPEED_MAX };
    /** What one tick (150 DIP of flight) from `from` hits. */
    const oneTick = (from: Shot['from'], direction: number): FrameEvent[] => {
      const projectiles = createProjectiles();
      projectiles.launch(shot({ ...fast, from, direction }), 0);
      return step(projectiles, 50, [body('b', 600)]);
    };

    expect(oneTick({ x: 550, y: 500 }, 0)).toStrictEqual([hit('b')]);
    expect(oneTick({ x: 670, y: 500 }, Math.PI)).toStrictEqual([hit('b')]);
    expect(oneTick({ x: 610, y: 430 }, Math.PI / 2)).toStrictEqual([hit('b')]);
    expect(oneTick({ x: 610, y: 570 }, -Math.PI / 2)).toStrictEqual([hit('b')]);
    // Slanting, b at 600 to 620 across and 450 to 550 down: in by its left
    // edge (600, 470), in by its top (610, 450); past its top-left corner
    // (600, 440), past its top-right one (620, 440).
    expect(oneTick({ x: 570, y: 440 }, Math.PI / 4)).toStrictEqual([hit('b')]);
    expect(oneTick({ x: 580, y: 420 }, Math.PI / 4)).toStrictEqual([hit('b')]);
    expect(oneTick({ x: 620, y: 420 }, (3 * Math.PI) / 4)).toStrictEqual([]);
    expect(oneTick({ x: 560, y: 380 }, Math.PI / 4)).toStrictEqual([]);
  });

  it('擋在中間: of several on its way within one tick, only the one it meets first is hit, whatever their order', () => {
    for (const order of [
      ['b', 'c'],
      ['c', 'b'],
    ]) {
      const projectiles = createProjectiles();
      projectiles.launch(shot({ speed: PROJECTILE_SPEED_MAX }), 0);
      const places: Record<string, number> = { b: 140, c: 190 };

      expect(
        step(
          projectiles,
          50,
          order.map((id) => body(id, places[id] ?? 0)),
        ),
      ).toStrictEqual([hit('b')]);
      expect(projectiles.flying(50)).toStrictEqual([]);
    }
  });

  it('沒打中: one walking over the way it has flown already is not hit', () => {
    const projectiles = createProjectiles();
    projectiles.launch(shot(), 0);
    step(projectiles, 50, [body('b', 120, 340)]);
    step(projectiles, 100, [body('b', 120, 380)]);

    // At 160, then 190; b, at 120 to 140, comes down onto 500 meanwhile.
    expect(step(projectiles, 150, [body('b', 120, 420)])).toStrictEqual([]);
    expect(projectiles.flying(150)).toHaveLength(1);
  });

  it('S2 衝刺中被打: an actor going right over it within one tick is hit once, whichever way it dashes; one dashing by just over it is not', () => {
    /** b from `from` to `to` in the tick in which it flies 130 to 160. */
    const dash = (
      from: readonly [number, number],
      to: readonly [number, number],
    ): FrameEvent[] => {
      const projectiles = createProjectiles();
      projectiles.launch(shot(), 0);
      expect(step(projectiles, 50, [body('b', ...from)])).toStrictEqual([]);
      const hits = step(projectiles, 100, [body('b', ...to)]);
      expect(projectiles.flying(100)).toHaveLength(1 - hits.length);
      return hits;
    };

    // Clear of its way so far (100 to 160 across, 500 down) before and after.
    expect(dash([200, 450], [70, 450])).toStrictEqual([hit('b')]);
    expect(dash([70, 450], [200, 450])).toStrictEqual([hit('b')]);
    expect(dash([135, 390], [135, 510])).toStrictEqual([hit('b')]);
    expect(dash([200, 390], [70, 390])).toStrictEqual([]);
  });

  it('S2 衝刺中被打: of two dashing at it within one tick, only the one it meets first is hit, whatever their order', () => {
    for (const order of [
      ['b', 'c'],
      ['c', 'b'],
    ]) {
      const projectiles = createProjectiles();
      projectiles.launch(shot(), 0);
      const at = (places: Record<string, number>): PlacedBody[] =>
        order.map((id) => body(id, places[id] ?? 0));

      // c ends nearer to where it was, but b was the first to get there.
      expect(step(projectiles, 50, at({ b: 170, c: 260 }))).toStrictEqual([]);
      expect(step(projectiles, 100, at({ b: 40, c: 100 }))).toStrictEqual([
        hit('b'),
      ]);
    }
  });

  it('S2 站著不動: an actor not moving is hit at the tick its hitbox is reached, not before; one just come on, or back on stage, counts as not moving', () => {
    const projectiles = createProjectiles();
    projectiles.launch(shot(), 0);
    const standing = [body('b', 175)];
    expect(step(projectiles, 50, standing)).toStrictEqual([]);
    expect(step(projectiles, 100, standing)).toStrictEqual([]);
    expect(step(projectiles, 150, standing)).toStrictEqual([hit('b')]);

    // Past it at 250, gone, then on again at 60: it did not go over it.
    projectiles.launch(shot(), 150);
    expect(step(projectiles, 200, [body('b', 250)])).toStrictEqual([]);
    expect(step(projectiles, 250, [])).toStrictEqual([]);
    expect(step(projectiles, 300, [body('b', 60)])).toStrictEqual([]);
    expect(projectiles.flying(300)).toHaveLength(1);
  });

  it('S2 站著不動: an actor turning round on the spot, its hitbox now on its other side, is not hit by what is in between', () => {
    const projectiles = createProjectiles();
    projectiles.launch(shot(), 0);
    const turning = (x: number): PlacedBody => ({
      ...body('b', x),
      at: { x: 150, y: 450 },
    });

    // From 130 to 160 meanwhile: clear of 60 to 80 before, 220 to 240 after.
    expect(step(projectiles, 50, [turning(60)])).toStrictEqual([]);
    expect(step(projectiles, 100, [turning(220)])).toStrictEqual([]);
    expect(projectiles.flying(100)).toHaveLength(1);
  });

  it('沒打中: gone with no event once it has flown its range, not before; one at the end of its range is still hit, one just past it not', () => {
    const fired = { speed: 1000, range: 100 };
    const projectiles = createProjectiles();
    projectiles.launch(shot(fired), 0);

    expect(step(projectiles, 99)).toStrictEqual([]);
    expect(projectiles.flying(99)).toHaveLength(1);
    expect(step(projectiles, 100)).toStrictEqual([]);
    expect(projectiles.flying(100)).toStrictEqual([]);

    projectiles.launch(shot(fired), 200);
    expect(step(projectiles, 400, [body('b', 200)])).toStrictEqual([hit('b')]);
    projectiles.launch(shot(fired), 400);
    expect(step(projectiles, 600, [body('b', 201)])).toStrictEqual([]);
  });

  it.each([
    ['right', 0, { x: CANVAS.width - 10, y: 500 }],
    ['left', Math.PI, { x: 10, y: 500 }],
    ['bottom', Math.PI / 2, { x: 700, y: CANVAS.height - 10 }],
    ['top', -Math.PI / 2, { x: 700, y: 10 }],
  ])(
    `沒打中: past the canvas’s %s edge it flies on for ${PROJECTILE_EXIT_MARGIN} DIP, then is gone with no event`,
    (_edge, direction, from) => {
      const projectiles = createProjectiles();
      // 1 DIP a ms.
      projectiles.launch(shot({ from, direction, speed: 1000 }), 0);

      expect(step(projectiles, 10 + PROJECTILE_EXIT_MARGIN - 1)).toStrictEqual(
        [],
      );
      expect(projectiles.flying(0)).toHaveLength(1);
      expect(step(projectiles, 10 + PROJECTILE_EXIT_MARGIN + 1)).toStrictEqual(
        [],
      );
      expect(projectiles.flying(0)).toStrictEqual([]);
    },
  );

  it('沒打中: one fired from no real place (its numbers overflowed) is gone at the next tick and hits nobody', () => {
    for (const from of [
      { x: Infinity, y: 500 },
      { x: 100, y: -Infinity },
      { x: NaN, y: 500 },
    ]) {
      const projectiles = createProjectiles();
      projectiles.launch(shot({ from }), 0);

      expect(step(projectiles, 50, [body('b', 90)])).toStrictEqual([]);
      expect(projectiles.flying(50)).toStrictEqual([]);
    }
  });

  it(`在飛太多: with ${PROJECTILES_IN_FLIGHT_MAX} of an actor in flight one more is not fired; another actor’s is, and so is its own once one is gone`, () => {
    const projectiles = createProjectiles();
    const slow = { speed: PROJECTILE_SPEED_MIN, range: PROJECTILE_RANGE_MAX };
    expect(projectiles.launch(shot({ speed: 1000, range: 50 }), 0)).toBe(true);
    for (let i = 1; i < PROJECTILES_IN_FLIGHT_MAX; i += 1) {
      expect(projectiles.launch(shot(slow), 0)).toBe(true);
    }

    expect(projectiles.launch(shot(slow), 0)).toBe(false);
    expect(projectiles.flying(0)).toHaveLength(PROJECTILES_IN_FLIGHT_MAX);
    expect(projectiles.launch(shot({ ...slow, actorId: 'b' }), 0)).toBe(true);

    // The first has flown its range.
    step(projectiles, 50, [], WIDE);
    expect(projectiles.launch(shot(slow), 50)).toBe(true);
    expect(projectiles.launch(shot(slow), 50)).toBe(false);
  });

  it('通用物件: each is picked by the random number when fired, and keeps its look', () => {
    let next = 0;
    const projectiles = createProjectiles({ random: () => next });
    GENERIC_OBJECTS.forEach((_object, index) => {
      next = (index + 0.5) / GENERIC_OBJECTS.length;
      projectiles.launch(shot(), 0);
    });
    const looks = (): string[] =>
      projectiles.flying(0).map((each) => each.generic);

    expect(looks()).toStrictEqual([...GENERIC_OBJECTS]);
    step(projectiles, 50);
    expect(looks()).toStrictEqual([...GENERIC_OBJECTS]);
  });

  it('射方包卸除: with its image gone it is the same one, generic for good, flying on the same way; its hit says generic, one whose image stays custom', () => {
    const projectiles = createProjectiles();
    const gone: ProjectileImage = { ...IMAGE, packId: 'bravo-pack' };
    projectiles.launch(shot({ image: gone }), 0);
    projectiles.launch(shot({ actorId: 'c', image: IMAGE }), 0);
    const [before] = projectiles.flying(50);
    expect(before?.image).toBe(gone);

    const ready = ({ packId }: ProjectileImage): boolean =>
      packId !== 'bravo-pack';
    projectiles.step(50, CANVAS, [], ready);

    const [after, other] = projectiles.flying(50);
    expect(after).toStrictEqual({ ...before, image: null });
    expect(other?.image).toBe(IMAGE);
    // There again (the pack installed again): it stays generic.
    expect(step(projectiles, 100, [body('b', 150)])).toStrictEqual([
      hit('b'),
      hit('b', 'c', 'custom'),
    ]);
  });

  it('射方包卸除: its image gone in the very tick it hits: generic', () => {
    const projectiles = createProjectiles();
    projectiles.launch(shot({ image: IMAGE }), 0);

    expect(
      projectiles.step(50, CANVAS, [body('b', 110)], () => false),
    ).toStrictEqual([hit('b')]);
  });

  it('clear: everything is gone, with no event', () => {
    const projectiles = createProjectiles();
    projectiles.launch(shot(), 0);
    projectiles.clear();

    expect(projectiles.flying(0)).toStrictEqual([]);
    expect(step(projectiles, 50, [body('b', 110)])).toStrictEqual([]);
  });
});
