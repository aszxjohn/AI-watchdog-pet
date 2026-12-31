/**
 * overlay/world (Stories 4.1 and 4.5, AD-17): an actor's hitbox where it
 * stands (hitbox.ts): when the stage mirrors it, the area it takes the mouse
 * with, and the body it touches other actors with (its hitbox and `near`
 * boxes × 大小 at its place, mirrored as it faces). Which actors take the
 * mouse is scene.test.ts's; what the bodies are used for is
 * wander-stage.test.ts's.
 */
import { describe, expect, it } from 'vitest';
import { packLook, type PackLook } from '../../src/overlay/looks';
import {
  bodiesOf,
  hitAreaOf,
  placedHitbox,
  stageMirrors,
} from '../../src/overlay/world/hitbox';
import {
  type StageMember,
  stageMembers,
} from '../../src/overlay/world/members';
import {
  type Facing,
  FIXED_PARAM_DEFAULTS,
  type LocalBox,
  manifestSchema,
} from '../../src/shared/pack-api';
import type { StageActor } from '../../src/shared/pool';
import { contractManifest } from '../helpers/awpet';

const ALPHA = 'alpha-pack';

/** Off centre (−30 to 10 across), so mirroring moves it. */
const HITBOX = { x: -30, y: -110, width: 40, height: 110 };

/** Reaching forward (facing left): docs/pack-api-v1.md's example. */
const NEAR: readonly LocalBox[] = [
  { x: -140, y: -100, width: 100, height: 100 },
  { x: -40, y: -130, width: 80, height: 30 },
];

/**
 * The contract pack's manifest declaring `apiVersion`, its `probe-one` with
 * HITBOX and NEAR.
 */
function lookWith(apiVersion: '1.0' | '1.1'): PackLook {
  const manifest = contractManifest();
  const [probeOne, ...others] = manifest['characters'] as Record<
    string,
    unknown
  >[];
  return packLook(
    ALPHA,
    '1.0.0',
    manifestSchema.parse({
      ...manifest,
      id: ALPHA,
      apiVersion,
      characters: [{ ...probeOne, hitbox: HITBOX, near: NEAR }, ...others],
    }),
    {},
  );
}

function actor(actorId: string): StageActor {
  return {
    actorId,
    sessionKey: `claude-code:${actorId}`,
    characterKey: `${ALPHA}/probe-one`,
    state: 'working',
    confidence: 'exact',
    displayName: null,
  };
}

/** Two actors of 大小 1.5, `a1` and `a2`, of a pack declaring `apiVersion`. */
function membersOf(apiVersion: '1.0' | '1.1'): readonly StageMember[] {
  const look = lookWith(apiVersion);
  return stageMembers(
    {
      actors: [actor('a1'), actor('a2')],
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
      packs: {
        installed: [
          {
            id: ALPHA,
            name: ALPHA,
            version: '1.0.0',
            apiVersion,
            characters: [{ id: 'probe-one', name: '甲', height: 110 }],
            compatibility: { compatible: true },
          },
        ],
      },
    },
    () => look,
  ).members;
}

/** Only `a1` has a place. */
const PLACED = new Map([['a1', { x: 400, y: 600 }]]);

/** Every actor facing `facing`, and which ones were asked about. */
function facing(side: Facing) {
  const asked: string[] = [];
  return {
    facingOf: (actorId: string) => {
      asked.push(actorId);
      return side;
    },
    asked,
  };
}

describe('hitbox', () => {
  it('鏡像: the stage mirrors a 1.0 pack’s actor facing right, its hitbox with it; not one facing left, nor a 1.1 pack’s', () => {
    const [old] = membersOf('1.0') as [StageMember, StageMember];
    const [current] = membersOf('1.1') as [StageMember, StageMember];

    expect(stageMirrors(old.look, 'right')).toBe(true);
    expect(stageMirrors(old.look, 'left')).toBe(false);
    expect(stageMirrors(current.look, 'right')).toBe(false);

    expect(placedHitbox(old, 'right')).toStrictEqual({
      x: -10,
      y: -110,
      width: 40,
      height: 110,
    });
    expect(placedHitbox(old, 'left')).toStrictEqual(HITBOX);
    expect(placedHitbox(current, 'right')).toStrictEqual(HITBOX);
  });

  it('滑鼠範圍: the hitbox × 大小 at the actor’s place, named by its session key', () => {
    expect(
      hitAreaOf(
        { sessionKey: 'claude-code:a1', x: 400, y: 600, scale: 1.5 },
        { x: -20, y: -110, width: 50, height: 110 },
      ),
    ).toStrictEqual({
      key: 'claude-code:a1',
      x: 370,
      y: 435,
      width: 75,
      height: 165,
    });
  });

  it('命中框與靠近框: each placed member’s hitbox and near boxes × 大小 at its place; one with no place has no body and is not asked which way it faces', () => {
    const { facingOf, asked } = facing('left');

    expect(bodiesOf(membersOf('1.0'), PLACED, facingOf)).toStrictEqual([
      {
        actorId: 'a1',
        at: { x: 400, y: 600 },
        hitbox: { x: 355, y: 435, width: 60, height: 165 },
        near: [
          { x: 190, y: 450, width: 150, height: 150 },
          { x: 340, y: 405, width: 120, height: 45 },
        ],
      },
    ]);
    expect(asked).toStrictEqual(['a1']);
  });

  it('面向右: the near boxes are mirrored whatever the pack’s API; the hitbox only for a 1.0 pack', () => {
    const near = [
      { x: 460, y: 450, width: 150, height: 150 },
      { x: 340, y: 405, width: 120, height: 45 },
    ];

    expect(
      bodiesOf(membersOf('1.0'), PLACED, facing('right').facingOf),
    ).toStrictEqual([
      {
        actorId: 'a1',
        at: { x: 400, y: 600 },
        hitbox: { x: 385, y: 435, width: 60, height: 165 },
        near,
      },
    ]);
    expect(
      bodiesOf(membersOf('1.1'), PLACED, facing('right').facingOf),
    ).toStrictEqual([
      {
        actorId: 'a1',
        at: { x: 400, y: 600 },
        hitbox: { x: 355, y: 435, width: 60, height: 165 },
        near,
      },
    ]);
  });
});
