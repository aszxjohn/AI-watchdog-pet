import { describe, expect, it } from 'vitest';
import {
  clampInto,
  ease,
  facingOf,
  forwardOf,
  linePoint,
  planLine,
  progressAt,
  type Range,
  segmentMs,
} from '../../src/overlay/world/moves';
import { MOVE_EASINGS } from '../../src/shared/pack-api';

/** Origins may be 100 to 900 across and 200 to 600 down. */
const RANGE: Range = { minX: 100, maxX: 900, minY: 200, maxY: 600 };

describe('I/O matrix', () => {
  it.each(MOVE_EASINGS.map((easing) => [easing]))(
    '加減速: %s starts at 0 and ends at 1, held to that past either end',
    (easing) => {
      expect(ease(easing, 0)).toBe(0);
      expect(ease(easing, 1)).toBe(1);
      expect(ease(easing, -0.5)).toBe(0);
      expect(ease(easing, 1.5)).toBe(1);
    },
  );

  it('加減速: each curve at a quarter, half and three quarters through', () => {
    const at = (easing: (typeof MOVE_EASINGS)[number]) =>
      [0.25, 0.5, 0.75].map((p) => ease(easing, p));

    expect(at('linear')).toStrictEqual([0.25, 0.5, 0.75]);
    expect(at('in')).toStrictEqual([0.0625, 0.25, 0.5625]);
    expect(at('out')).toStrictEqual([0.4375, 0.75, 0.9375]);
    expect(at('in-out')).toStrictEqual([0.125, 0.5, 0.875]);
  });

  it('加減速: a line is at its start plus its offset × the curve, the same end whatever the easing', () => {
    const from = { x: 500, y: 400 };
    const offset = { x: -200, y: 40 };

    expect(linePoint(from, offset, 'in', 0.5, RANGE)).toStrictEqual({
      x: 450,
      y: 410,
    });
    expect(linePoint(from, offset, 'out', 0.5, RANGE)).toStrictEqual({
      x: 350,
      y: 430,
    });
    for (const easing of MOVE_EASINGS) {
      expect(linePoint(from, offset, easing, 0, RANGE)).toStrictEqual(from);
      expect(linePoint(from, offset, easing, 1, RANGE)).toStrictEqual({
        x: 300,
        y: 440,
      });
    }
  });

  it('包觸發: forward is the way the actor faces; dx and dy are × its 大小', () => {
    expect(forwardOf('left')).toBe(-1);
    expect(forwardOf('right')).toBe(1);
    expect(
      planLine({ dx: 100, dy: -20 }, { x: 500, y: 400 }, -1, 1.5, RANGE),
    ).toStrictEqual({
      direction: -1,
      facing: 'left',
      offset: { x: -150, y: -30 },
    });
    expect(
      planLine({ dx: -100 }, { x: 500, y: 400 }, 1, 1, RANGE),
    ).toStrictEqual({
      direction: 1,
      facing: 'right',
      offset: { x: -100, y: 0 },
    });
  });

  it('水平出界: a line that would end past the edge turns the other way, the facing with it', () => {
    // Facing right at 800, 200 forward would end at 1000.
    expect(
      planLine({ dx: 200 }, { x: 800, y: 400 }, 1, 1, RANGE),
    ).toStrictEqual({
      direction: -1,
      facing: 'left',
      offset: { x: -200, y: 0 },
    });
    // Backwards past the left edge: forward turns, so it faces left and
    // backs away to the right.
    expect(
      planLine({ dx: -200 }, { x: 150, y: 400 }, 1, 1, RANGE),
    ).toStrictEqual({
      direction: -1,
      facing: 'left',
      offset: { x: 200, y: 0 },
    });
    // Ending right on the edge fits.
    expect(
      planLine({ dx: 100 }, { x: 800, y: 400 }, 1, 1, RANGE).direction,
    ).toBe(1);
  });

  it('兩邊都放不下: it goes towards the side with more room and stops at the edge until its time is up', () => {
    // At 300, 700 fits neither way: 600 to the right, 200 to the left.
    const plan = planLine({ dx: 700 }, { x: 300, y: 400 }, -1, 1, RANGE);
    expect(plan).toStrictEqual({
      direction: 1,
      facing: 'right',
      offset: { x: 700, y: 0 },
    });
    const at = (progress: number) =>
      linePoint({ x: 300, y: 400 }, plan.offset, 'linear', progress, RANGE).x;
    // At the same speed (700 a whole segment) up to the edge, then still.
    expect(at(0.5)).toBe(650);
    expect(at(0.75)).toBe(825);
    expect(at(0.9)).toBe(900);
    expect(at(1)).toBe(900);

    // Facing that way already with more room ahead: as written.
    expect(
      planLine({ dx: 700 }, { x: 300, y: 400 }, 1, 1, RANGE).direction,
    ).toBe(1);
    // A tie keeps the way it was going.
    expect(
      planLine({ dx: 900 }, { x: 500, y: 400 }, -1, 1, RANGE).direction,
    ).toBe(-1);
  });

  it('垂直出界: dy never turns; the line stops at the top or bottom edge while going on sideways', () => {
    const plan = planLine(
      { dx: 200, dy: -400 },
      { x: 300, y: 400 },
      1,
      1,
      RANGE,
    );
    expect(plan.offset).toStrictEqual({ x: 200, y: -400 });
    expect(
      linePoint({ x: 300, y: 400 }, plan.offset, 'linear', 0.75, RANGE),
    ).toStrictEqual({ x: 450, y: 200 });
    expect(
      linePoint({ x: 300, y: 400 }, plan.offset, 'linear', 1, RANGE),
    ).toStrictEqual({ x: 500, y: 200 });
  });

  it('停頓段 and 暫停: progress comes from stage time alone, 0 to 1, the same moment the same answer', () => {
    expect(progressAt(1000, 1500, 1000)).toBe(0);
    expect(progressAt(1000, 1500, 1250)).toBe(0.5);
    expect(progressAt(1000, 1500, 1500)).toBe(1);
    expect(progressAt(1000, 1500, 1600)).toBe(1);
    expect(progressAt(1000, 1500, 900)).toBe(0);
    expect(progressAt(1000, 1000, 1000)).toBe(1);
    expect(segmentMs({ type: 'hold', duration: 0.1 })).toBe(100);
    expect(segmentMs({ type: 'line', dx: 1, duration: 30 })).toBe(30_000);
  });
});

describe('moves helpers', () => {
  it('facingOf is the facing for each way forward', () => {
    expect(facingOf(1)).toBe('right');
    expect(facingOf(-1)).toBe('left');
  });

  it('clampInto moves a point to the nearest one in the range', () => {
    expect(clampInto(RANGE, { x: 50, y: 700 })).toStrictEqual({
      x: 100,
      y: 600,
    });
    expect(clampInto(RANGE, { x: 950, y: 100 })).toStrictEqual({
      x: 900,
      y: 200,
    });
    expect(clampInto(RANGE, { x: 500, y: 400 })).toStrictEqual({
      x: 500,
      y: 400,
    });
  });
});
