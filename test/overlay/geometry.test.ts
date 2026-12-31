/**
 * overlay/world: an actor's boxes and points in world coordinates
 * (geometry.ts): a local box × 大小 at the actor's place, and mirroring
 * about the local origin.
 */
import { describe, expect, it } from 'vitest';
import {
  mirrorBox,
  mirrorPoint,
  worldBoxOf,
} from '../../src/overlay/world/geometry';

describe('geometry', () => {
  it('世界座標的框: a local box × 大小, its local origin at the actor’s place', () => {
    expect(
      worldBoxOf(
        { x: 100, y: 200 },
        { x: -30, y: -110, width: 60, height: 110 },
        1.5,
      ),
    ).toStrictEqual({ x: 55, y: 35, width: 90, height: 165 });
  });

  it('鏡像: a box and a point flip left to right about the local origin, y and size kept; never −0', () => {
    expect(
      mirrorBox({ x: -20, y: -110, width: 50, height: 110 }),
    ).toStrictEqual({ x: -30, y: -110, width: 50, height: 110 });
    expect(mirrorPoint({ x: 12, y: -120 })).toStrictEqual({ x: -12, y: -120 });
    expect(Object.is(mirrorPoint({ x: 0, y: -120 }).x, 0)).toBe(true);
  });
});
