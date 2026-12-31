/**
 * overlay/world (Story 4.1): the points a wandering actor picks
 * (wander-points.ts), with the random numbers scripted and counted: where a
 * new actor comes on, alone and with others on stage, and where one walks
 * to next, or nowhere. How these add up over many ticks is wander.test.ts's.
 */
import { describe, expect, it } from 'vitest';
import { inside, rangeOf, reachOf } from '../../src/overlay/world/area';
import type { Range } from '../../src/overlay/world/moves';
import { arrivalPoint, nextPoint } from '../../src/overlay/world/wander-points';
import {
  WANDER_DIRECTIONS,
  WANDER_STEP_HEIGHTS,
} from '../../src/shared/constants';

/** Three cells of 300 DIP each way. */
const AREA = { x: 0, y: 0, width: 900, height: 900 };

/** Its middle is 55 above its local origin. */
const REACH = reachOf({
  hitbox: { x: -20, y: -110, width: 60, height: 110 },
  scale: 1,
});

const RANGE = rangeOf(AREA, REACH) as Range;

/** Prefers the middle cell: 300 to 600 each way. */
const MIDDLE_CELL = { wander: { areas: [4] } };

const ANYWHERE = { wander: { areas: [] } };

/** `values` over and over, and how many were asked for. */
function scripted(values: readonly number[]) {
  let calls = 0;
  return {
    random: () => {
      calls += 1;
      return values[(calls - 1) % values.length] as number;
    },
    calls: () => calls,
  };
}

describe('wander points', () => {
  it('新角色上台、場上沒有別人: one try (a cell, then across and down it), its hitbox’s middle in a preferred cell', () => {
    const { random, calls } = scripted([0, 0.5, 0.5]);

    const at = arrivalPoint(MIDDLE_CELL, AREA, REACH, RANGE, [], random);

    // The middle of the cell, less the hitbox's middle above the origin.
    expect(at).toStrictEqual({ x: 450, y: 505 });
    expect(calls()).toBe(3);
  });

  it('新角色上台、場上有別人: the try furthest from the others, of sixteen', () => {
    // Each try: which cell, how far across it, how far down it.
    const tries = [
      [0, 0.125, 0.125],
      [0, 0.875, 0.875],
      ...Array.from({ length: 14 }, () => [0, 0.5, 0.5]),
    ];
    const { random, calls } = scripted(tries.flat());

    const at = arrivalPoint(
      MIDDLE_CELL,
      AREA,
      REACH,
      RANGE,
      [{ x: 300, y: 355 }],
      random,
    );

    expect(at).toStrictEqual({ x: 562.5, y: 617.5 });
    expect(calls()).toBe(16 * 3);
  });

  it('下一個點: one step from where it is, in the range; every direction weighing the same, the pick half way round the wheel', () => {
    const { random, calls } = scripted([0.5]);
    const from = { x: 450, y: 500 };
    const step =
      ((WANDER_STEP_HEIGHTS.min + WANDER_STEP_HEIGHTS.max) / 2) * REACH.height;

    const to = nextPoint(from, ANYWHERE, AREA, REACH, RANGE, [], random);

    expect(to).not.toBeNull();
    const point = to as NonNullable<typeof to>;
    expect(inside(RANGE, point)).toBe(true);
    expect(Math.hypot(point.x - from.x, point.y - from.y)).toBeCloseTo(step);
    // Straight left: direction 8 of 16, none turned (0.5 is no jitter).
    expect(point.x).toBeCloseTo(from.x - step);
    expect(point.y).toBeCloseTo(from.y);
    // The step, each direction's jitter, preferred or not, the pick.
    expect(calls()).toBe(1 + WANDER_DIRECTIONS + 1 + 1);
  });

  it('旁邊有別人: a point right where another actor stands weighs much less, so the pick half way round the wheel lands on one further from it', () => {
    const { random, calls } = scripted([0.5]);
    const from = { x: 450, y: 500 };
    const step =
      ((WANDER_STEP_HEIGHTS.min + WANDER_STEP_HEIGHTS.max) / 2) * REACH.height;
    // Where 下一個點's pick, straight left, lands with nobody about.
    const other = { x: from.x - step, y: from.y };

    const to = nextPoint(from, ANYWHERE, AREA, REACH, RANGE, [other], random);

    expect(to).not.toBeNull();
    const point = to as NonNullable<typeof to>;
    expect(Math.hypot(point.x - from.x, point.y - from.y)).toBeCloseTo(step);
    // Not onto the other actor: at least its own height from it.
    expect(Math.hypot(point.x - other.x, point.y - other.y)).toBeGreaterThan(
      REACH.height,
    );
    expect(calls()).toBe(1 + WANDER_DIRECTIONS + 1 + 1);
  });

  it('整步放不下: the step is halved until a direction fits, and the pick is one of those', () => {
    const { random, calls } = scripted([0.5]);
    const from = { x: 450, y: 500 };
    const step =
      ((WANDER_STEP_HEIGHTS.min + WANDER_STEP_HEIGHTS.max) / 2) * REACH.height;
    // 0.6 of a step each way: no direction of a full step fits (the best,
    // a diagonal, needs 0.71), every direction of half a step does.
    const room = 0.6 * step;
    const range = {
      minX: from.x - room,
      maxX: from.x + room,
      minY: from.y - room,
      maxY: from.y + room,
    };

    const to = nextPoint(from, ANYWHERE, AREA, REACH, range, [], random);

    expect(to).not.toBeNull();
    const point = to as NonNullable<typeof to>;
    expect(point.x).toBeCloseTo(from.x - step / 2);
    expect(point.y).toBeCloseTo(from.y);
    // The step, both rounds of jitter, preferred or not, the pick.
    expect(calls()).toBe(1 + 2 * WANDER_DIRECTIONS + 1 + 1);
  });

  it('沒有地方可走: none when no direction fits, the full step and four halvings tried', () => {
    const { random, calls } = scripted([0.5]);
    const only = { x: 500, y: 500 };
    const range = { minX: 500, maxX: 500, minY: 500, maxY: 500 };

    expect(
      nextPoint(only, ANYWHERE, AREA, REACH, range, [], random),
    ).toBeNull();
    expect(calls()).toBe(1 + 5 * WANDER_DIRECTIONS);
  });
});
