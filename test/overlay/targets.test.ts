/**
 * overlay/world (Story 4.6): finding the actor another one names among
 * those that can be placed now, and the middle of its hitbox
 * (targets.ts); and (Story 4.11) which of a `stage.interact`'s targets it
 * reaches, on which side.
 */
import { describe, expect, it } from 'vitest';
import type { ProximityBody } from '../../src/overlay/world/proximity';
import {
  centreOf,
  findTarget,
  interactTargets,
  type TargetBody,
} from '../../src/overlay/world/targets';

const A: TargetBody = {
  actorId: 'a',
  hitbox: { x: 0, y: 0, width: 10, height: 10 },
};
const B: TargetBody = {
  actorId: 'b',
  hitbox: { x: 100, y: 50, width: 40, height: 110 },
};

describe('I/O matrix', () => {
  it('朝目標: the body named, and the middle of its hitbox', () => {
    expect(findTarget([A, B], 'a', 'b')).toBe(B);
    expect(centreOf(B.hitbox)).toStrictEqual({ x: 120, y: 105 });
  });

  it('目標無效: none for no target, itself, or one not among the bodies (gone, or not placed now)', () => {
    expect(findTarget([A, B], 'a', undefined)).toBeUndefined();
    expect(findTarget([A, B], 'a', 'a')).toBeUndefined();
    expect(findTarget([A], 'a', 'b')).toBeUndefined();
  });
});

/** The actor: hitbox 100 to 140 across, its near box 40 to 100 on its left. */
const FROM: ProximityBody = {
  actorId: 'from',
  hitbox: { x: 100, y: 0, width: 40, height: 100 },
  near: [{ x: 40, y: 0, width: 60, height: 100 }],
};

/** One 20 wide at `x`, level with FROM. */
function body(actorId: string, x: number): ProximityBody {
  return { actorId, hitbox: { x, y: 0, width: 20, height: 100 }, near: [] };
}

describe('I/O matrix', () => {
  it('正常: each target in the order named, the side its hitbox’s middle is on; level, the way the actor faces', () => {
    const bodies = [
      FROM,
      body('left', 0),
      body('right', 500),
      body('level', 110),
    ];

    expect(
      interactTargets(
        bodies,
        FROM,
        'left',
        ['right', 'left', 'level'],
        'greet',
      ),
    ).toStrictEqual([
      { targetId: 'right', side: 'right' },
      { targetId: 'left', side: 'left' },
      { targetId: 'level', side: 'left' },
    ]);
    expect(
      interactTargets(bodies, FROM, 'right', ['level'], 'cheer'),
    ).toStrictEqual([{ targetId: 'level', side: 'right' }]);
  });

  it('對象跳過: the actor itself, one not among the bodies, and a second naming are skipped', () => {
    expect(
      interactTargets(
        [FROM, body('b', 500)],
        FROM,
        'left',
        ['from', 'gone', 'b', 'b'],
        'greet',
      ),
    ).toStrictEqual([{ targetId: 'b', side: 'right' }]);
  });

  it('太遠: a close kind reaches one in the near area or touching, not one beyond or only touching an edge; with no near box only touching', () => {
    const bodies = [
      FROM,
      body('near', 70),
      body('touch', 130),
      body('edge', 140),
      body('far', 0),
    ];
    const ids = ['near', 'touch', 'edge', 'far'];
    const reached = (from: ProximityBody) =>
      interactTargets(bodies, from, 'left', ids, 'gift').map(
        ({ targetId }) => targetId,
      );

    expect(reached(FROM)).toStrictEqual(['near', 'touch']);
    expect(reached({ ...FROM, near: [] })).toStrictEqual(['touch']);
  });
});
