/**
 * overlay/world (Story 4.1): the wander area of a canvas, and where in it
 * an actor's local origin may be (area.ts): its reach (its hitbox with its
 * mirror, × 大小), its range, and where it stands when it does not fit.
 */
import { describe, expect, it } from 'vitest';
import {
  centredIn,
  inside,
  rangeOf,
  reachOf,
  sameRange,
  wanderAreaOf,
} from '../../src/overlay/world/area';

/** Off centre, so its mirror reaches further than it does. */
const HITBOX = { x: -20, y: -110, width: 60, height: 110 };

const AREA = { x: 0, y: 0, width: 1000, height: 800 };

/** Where the origin of HITBOX at 大小 2 may be in AREA. */
const RANGE = { minX: 80, maxX: 920, minY: 220, maxY: 800 };

describe('wanderAreaOf', () => {
  it('moves the work area into world coordinates and cuts it to the canvas', () => {
    // A display to the right of and above the primary, the Dock on its left.
    expect(
      wanderAreaOf({
        displayId: 2,
        bounds: { x: 1512, y: -200, width: 1920, height: 1080 },
        workArea: { x: 1592, y: -175, width: 1840, height: 1100 },
        scaleFactor: 1,
        fallback: false,
      }),
    ).toEqual({ x: 80, y: 25, width: 1840, height: 1055 });
  });

  it('is the whole canvas with no work area, or one off the canvas', () => {
    const bounds = { x: 0, y: 0, width: 800, height: 600 };
    const canvas = { displayId: 1, bounds, scaleFactor: 1, fallback: false };

    expect(wanderAreaOf(canvas)).toEqual({
      x: 0,
      y: 0,
      width: 800,
      height: 600,
    });
    expect(
      wanderAreaOf({
        ...canvas,
        workArea: { x: 900, y: 0, width: 100, height: 600 },
      }),
    ).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });
});

describe('an actor in the wander area', () => {
  it('可站的範圍: the reach is the hitbox with its mirror × 大小, and the range keeps both wholly inside the area', () => {
    const reach = reachOf({ hitbox: HITBOX, scale: 2 });

    expect(reach).toStrictEqual({
      halfWidth: 80,
      top: -220,
      bottom: 0,
      middle: -110,
      height: 220,
    });
    expect(rangeOf(AREA, reach)).toStrictEqual(RANGE);
  });

  it('範圍內外: a point on the range’s edge is inside, one past it is not; two ranges are the same when all four edges are', () => {
    expect(inside(RANGE, { x: 80, y: 800 })).toBe(true);
    expect(inside(RANGE, { x: 79, y: 800 })).toBe(false);
    expect(inside(RANGE, { x: 80, y: 801 })).toBe(false);
    expect(sameRange(RANGE, { ...RANGE })).toBe(true);
    expect(sameRange(RANGE, { ...RANGE, maxY: 799 })).toBe(false);
  });

  it('放不下: no range when the hitbox with its mirror is wider or higher than the area; it stands with its hitbox’s middle at the centre', () => {
    const reach = reachOf({ hitbox: HITBOX, scale: 2 });

    expect(rangeOf({ ...AREA, width: 100 }, reach)).toBeNull();
    expect(rangeOf({ ...AREA, height: 200 }, reach)).toBeNull();
    expect(centredIn(AREA, reach)).toStrictEqual({ x: 500, y: 510 });
  });
});
