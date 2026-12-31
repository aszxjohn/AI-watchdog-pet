/**
 * overlay/world (Stories 4.1, 4.9 and 4.12): a leg (legs.ts): where a stop,
 * a walk, a walk back and a move's segment have their actor at a moment,
 * where each ends, and what a move's segment is made of. Which leg follows
 * which is wander.test.ts's.
 */
import { describe, expect, it } from 'vitest';
import {
  destinationOf,
  type Leg,
  positionAt,
  segmentLeg,
} from '../../src/overlay/world/legs';
import type { MoveRequest, Range } from '../../src/overlay/world/moves';
import type { Facing } from '../../src/shared/pack-api';

/** Origins may be 100 to 900 across and 200 to 600 down. */
const RANGE: Range = { minX: 100, maxX: 900, minY: 200, maxY: 600 };

const DASH: MoveRequest = {
  key: 'dash',
  segments: [
    { type: 'line', dx: 150, dy: 150, duration: 2 },
    { type: 'hold', duration: 0.5 },
  ],
};

describe('legs', () => {
  it('停: a stop has its actor at the same point whatever the time, and ends there', () => {
    const leg: Leg = { kind: 'stop', at: { x: 300, y: 400 }, untilT: 5000 };

    expect(positionAt(leg, 0)).toStrictEqual({ x: 300, y: 400 });
    expect(positionAt(leg, 9000)).toStrictEqual({ x: 300, y: 400 });
    expect(destinationOf(leg)).toStrictEqual({ x: 300, y: 400 });
  });

  it.each(['walk', 'return'] as const)(
    '走: a %s is at its start until it begins, half way at half its time, and at its end from then on',
    (kind) => {
      const leg: Leg = {
        kind,
        from: { x: 100, y: 200 },
        to: { x: 300, y: 400 },
        startT: 1000,
        endT: 3000,
      };

      expect(positionAt(leg, 500)).toStrictEqual({ x: 100, y: 200 });
      expect(positionAt(leg, 2000)).toStrictEqual({ x: 200, y: 300 });
      expect(positionAt(leg, 3000)).toStrictEqual({ x: 300, y: 400 });
      expect(positionAt(leg, 4000)).toStrictEqual({ x: 300, y: 400 });
      expect(destinationOf(leg)).toStrictEqual({ x: 300, y: 400 });
    },
  );

  it('招式的 line 段落: it turns the walker the way it goes, its offset × 大小, its point clamped into the range', () => {
    const walker: { facing: Facing } = { facing: 'left' };

    const leg = segmentLeg(
      walker,
      DASH,
      'pack',
      0,
      1,
      { x: 500, y: 400 },
      1000,
      2,
      RANGE,
    );

    expect(walker.facing).toBe('right');
    expect(leg).toMatchObject({
      kind: 'move',
      source: 'pack',
      key: 'dash',
      index: 0,
      direction: 1,
      offset: { x: 300, y: 300 },
      easing: 'linear',
      moving: true,
      startT: 1000,
      endT: 3000,
    });
    expect(positionAt(leg, 2000)).toStrictEqual({ x: 650, y: 550 });
    // 700 down is past the range's bottom edge.
    expect(positionAt(leg, 3000)).toStrictEqual({ x: 800, y: 600 });
    expect(destinationOf(leg)).toStrictEqual({ x: 800, y: 600 });
  });

  it('招式的 hold 段落: no offset and not moving, the facing and the way forward kept', () => {
    const walker: { facing: Facing } = { facing: 'right' };

    const leg = segmentLeg(
      walker,
      DASH,
      'state',
      1,
      -1,
      { x: 500, y: 400 },
      1000,
      2,
      RANGE,
    );

    expect(walker.facing).toBe('right');
    expect(leg).toMatchObject({
      source: 'state',
      index: 1,
      direction: -1,
      offset: { x: 0, y: 0 },
      moving: false,
      startT: 1000,
      endT: 1500,
    });
    expect(positionAt(leg, 1250)).toStrictEqual({ x: 500, y: 400 });
    expect(destinationOf(leg)).toStrictEqual({ x: 500, y: 400 });
  });
});
