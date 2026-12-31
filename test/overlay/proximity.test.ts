/**
 * overlay/world (Story 4.5): the `proximity` events (proximity.ts), from
 * actors' boxes already in world coordinates, tick by tick: near one way
 * (several boxes as one area), touch both ways, edge-triggered, the ends
 * when one leaves, nothing for one not placed this tick, and their order.
 * How the boxes are worked out (大小, facing) is wander-stage.test.ts's.
 */
import { describe, expect, it } from 'vitest';
import {
  createProximity,
  type ProximityBody,
} from '../../src/overlay/world/proximity';
import type { WorldRect } from '../../src/overlay/world/geometry';
import type { FrameEvent } from '../../src/shared/pack-api';

/** A's hitbox, 100 to 120 across. */
const A_HITBOX: WorldRect = { x: 100, y: 0, width: 20, height: 20 };

/** A's `near`: two boxes side by side, 40 to 80 and 80 to 100 across. */
const A_NEAR: readonly WorldRect[] = [
  { x: 40, y: 0, width: 40, height: 20 },
  { x: 80, y: 0, width: 20, height: 20 },
];

const A: ProximityBody = { actorId: 'a', hitbox: A_HITBOX, near: A_NEAR };

/** B, with no `near`, its hitbox 10 wide from `x`, 20 high from `y`. */
function b(x: number, y = 0): ProximityBody {
  return { actorId: 'b', hitbox: { x, y, width: 10, height: 20 }, near: [] };
}

function proximity(
  actorId: string,
  otherActorId: string,
  phase: 'begin' | 'end',
  kind: 'near' | 'touch',
): FrameEvent {
  return { type: 'proximity', actorId, otherActorId, phase, kind };
}

/** The events of each update, A and B on stage, B's hitbox at each `x`. */
function walkB(xs: readonly number[]): FrameEvent[][] {
  const tracker = createProximity();
  return xs.map((x) => tracker.update(['a', 'b'], [A, b(x)]));
}

describe('I/O matrix', () => {
  it('走進範圍: B’s hitbox coming into one of A’s near boxes is near begin, A → B only (B has no near); nothing while it stays', () => {
    expect(walkB([0, 50, 55])).toStrictEqual([
      [],
      [proximity('a', 'b', 'begin', 'near')],
      [],
    ]);
  });

  it('換到另一個框: B going from one of A’s near boxes over to the next, never out of them both, sends nothing', () => {
    expect(walkB([50, 75, 85])).toStrictEqual([
      [proximity('a', 'b', 'begin', 'near')],
      [],
      [],
    ]);
  });

  it('碰到: the hitboxes overlapping is touch begin, A → B then B → A; edges only meeting is no touch', () => {
    expect(walkB([85, 90, 95])).toStrictEqual([
      [proximity('a', 'b', 'begin', 'near')],
      [],
      [
        proximity('a', 'b', 'begin', 'touch'),
        proximity('b', 'a', 'begin', 'touch'),
      ],
    ]);
  });

  it('分開: the hitboxes no longer overlapping is touch end, both ways; out of the near boxes then, near end', () => {
    expect(walkB([95, 85, 0])).toStrictEqual([
      [
        proximity('a', 'b', 'begin', 'near'),
        proximity('a', 'b', 'begin', 'touch'),
        proximity('b', 'a', 'begin', 'touch'),
      ],
      [
        proximity('a', 'b', 'end', 'touch'),
        proximity('b', 'a', 'end', 'touch'),
      ],
      [proximity('a', 'b', 'end', 'near')],
    ]);
  });

  it('一出現就在範圍裡: an actor in another’s near area at the first update it is in is begun at once', () => {
    const tracker = createProximity();

    expect(tracker.update(['a'], [A])).toStrictEqual([]);
    expect(tracker.update(['a', 'b'], [A, b(50)])).toStrictEqual([
      proximity('a', 'b', 'begin', 'near'),
    ]);
  });

  it('範圍中離場: an actor gone from the stage ends each of its begun pairings, in the order they began, before any other change of the tick', () => {
    const tracker = createProximity();
    const c: ProximityBody = {
      actorId: 'c',
      hitbox: { x: 300, y: 0, width: 10, height: 20 },
      near: [{ x: 95, y: 0, width: 205, height: 20 }],
    };
    tracker.update(['a', 'b', 'c'], [A, b(95), c]);

    expect(
      tracker.update(['a', 'c'], [A, { ...c, hitbox: A_HITBOX }]),
    ).toStrictEqual([
      proximity('a', 'b', 'end', 'near'),
      proximity('a', 'b', 'end', 'touch'),
      proximity('b', 'a', 'end', 'touch'),
      proximity('c', 'b', 'end', 'near'),
      proximity('a', 'c', 'begin', 'touch'),
      proximity('c', 'a', 'begin', 'touch'),
    ]);
    expect(tracker.update([], [])).toStrictEqual([
      proximity('c', 'a', 'end', 'near'),
      proximity('a', 'c', 'end', 'touch'),
      proximity('c', 'a', 'end', 'touch'),
    ]);
  });

  it('暫時放不上: an actor on stage with no body this tick keeps its pairings as they are, begun or not, until it has one again', () => {
    const tracker = createProximity();
    tracker.update(['a', 'b'], [A, b(50)]);

    expect(tracker.update(['a', 'b'], [b(0)])).toStrictEqual([]);
    expect(tracker.update(['a', 'b'], [A])).toStrictEqual([]);
    expect(tracker.update(['a', 'b'], [A, b(55)])).toStrictEqual([]);
    expect(tracker.update(['a', 'b'], [A, b(0)])).toStrictEqual([
      proximity('a', 'b', 'end', 'near'),
    ]);
  });

  it('沒寫 near: with no near box, no one is ever near it; touch all the same', () => {
    const tracker = createProximity();
    const bare: ProximityBody = { ...A, near: [] };

    expect(tracker.update(['a', 'b'], [bare, b(50)])).toStrictEqual([]);
    expect(tracker.update(['a', 'b'], [bare, b(95)])).toStrictEqual([
      proximity('a', 'b', 'begin', 'touch'),
      proximity('b', 'a', 'begin', 'touch'),
    ]);
  });
});

describe('createProximity', () => {
  it('orders a tick’s changes by pair in onStage order (not the bodies’), each pair’s ends before its begins', () => {
    const tracker = createProximity();
    const c = (x: number, y: number): ProximityBody => ({
      actorId: 'c',
      hitbox: { x, y, width: 10, height: 20 },
      near: [],
    });
    // b touches a; c is far off.
    tracker.update(['a', 'b', 'c'], [c(500, 0), b(95), { ...A, near: [] }]);

    // a moves off b, b now in its near box (c is not); c comes onto b.
    const moved: ProximityBody = {
      actorId: 'a',
      hitbox: { ...A_HITBOX, x: 200 },
      near: [{ x: 80, y: 0, width: 20, height: 5 }],
    };
    expect(
      tracker.update(['a', 'b', 'c'], [c(90, 10), b(85), moved]),
    ).toStrictEqual([
      proximity('a', 'b', 'end', 'touch'),
      proximity('b', 'a', 'end', 'touch'),
      proximity('a', 'b', 'begin', 'near'),
      proximity('b', 'c', 'begin', 'touch'),
      proximity('c', 'b', 'begin', 'touch'),
    ]);
  });

  it('goes by y as by x: B, across from both A’s hitbox and its near box, coming down past A begins and ends both only while they share some height, whichever of the two is first in onStage (so the first one lower, and higher)', () => {
    for (const [first, second] of [
      ['a', 'b'],
      ['b', 'a'],
    ] as const) {
      const tracker = createProximity();
      // A is 0 to 20 down. B: above it, its bottom edge on A's top, over
      // it, its top edge on A's bottom, below it.
      const events = [-50, -20, -10, 20, 50].map((y) =>
        tracker.update([first, second], [A, b(95, y)]),
      );

      expect(events).toStrictEqual([
        [],
        [],
        [
          proximity('a', 'b', 'begin', 'near'),
          proximity(first, second, 'begin', 'touch'),
          proximity(second, first, 'begin', 'touch'),
        ],
        [
          proximity(first, second, 'end', 'touch'),
          proximity(second, first, 'end', 'touch'),
          proximity('a', 'b', 'end', 'near'),
        ],
        [],
      ]);
    }
  });

  it('never pairs an actor with itself, even listed twice', () => {
    const tracker = createProximity();

    expect(tracker.update(['a', 'a'], [A, A])).toStrictEqual([]);
  });
});
