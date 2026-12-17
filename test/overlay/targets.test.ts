/**
 * overlay/world (Story 4.6): finding the actor another one names among
 * those that can be placed now, and the middle of its hitbox
 * (targets.ts).
 */
import { describe, expect, it } from 'vitest';
import {
  centreOf,
  findTarget,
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
