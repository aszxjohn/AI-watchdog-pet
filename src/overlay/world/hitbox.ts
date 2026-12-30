/**
 * overlay/world (Stories 4.1 and 4.5, AD-17): an actor's hitbox where it
 * stands: what it takes the mouse with, and what it touches other actors
 * and what is in flight with. Pure. The world owns these (AD-3, AD-10);
 * renderer/scene.ts takes its areas from here.
 *
 * - A pack declaring an API older than 1.1 (MOTION_API_VERSION) gets no
 *   `motion`, so it is taken to draw facing left: facing right, the stage
 *   draws it mirrored left to right about its local origin (stageMirrors),
 *   its hitbox with it (placedHitbox). A 1.1 pack's actor is never
 *   mirrored: the pack draws the facing itself.
 * - What takes the mouse for an actor (hitAreaOf) is that hitbox × 大小
 *   (the `scale` fixed parameter) at its place, named by its session key.
 *   Which actors take the mouse at all is renderer/scene.ts's to say: only
 *   those with something on screen.
 * - An actor's body (bodiesOf) is that hitbox and its character's `near`
 *   boxes (mirrored while it faces right, whatever its pack's API), both ×
 *   大小 at its place: what proximity.ts, targets.ts and projectiles.ts go
 *   by. One the wanderer has not placed has none.
 */
import type { SessionKey } from '../../shared/detection-events';
import {
  declaresAtLeast,
  type Facing,
  type LocalBox,
  MOTION_API_VERSION,
} from '../../shared/pack-api';
import type { PackLook } from '../looks';
import type { HitArea } from '../pointer';
import { mirrorBox, type WorldPoint, worldBoxOf } from './geometry';
import type { StageMember } from './members';
import type { PlacedBody } from './projectiles';
import type { ProximityBody } from './proximity';

/**
 * Whether the stage mirrors an actor of `look`'s pack facing `facing`: a
 * pack before 1.1 cannot know the facing (see the module comment).
 */
export function stageMirrors(
  look: Pick<PackLook, 'manifest'>,
  facing: Facing,
): boolean {
  return (
    facing === 'right' &&
    !declaresAtLeast(look.manifest.apiVersion, MOTION_API_VERSION)
  );
}

/**
 * The hitbox `member` takes the mouse with, and touches other actors with
 * (Story 4.5, world/proximity.ts), facing `facing`: its character's,
 * mirrored while the stage mirrors it (a 1.0 pack's actor facing right).
 */
export function placedHitbox(
  member: Pick<StageMember, 'look' | 'character'>,
  facing: Facing,
): LocalBox {
  return stageMirrors(member.look, facing)
    ? mirrorBox(member.character.hitbox)
    : member.character.hitbox;
}

/**
 * What takes the mouse for an actor: its `hitbox` × `scale` at its place
 * (renderer/scene.ts's buildScene passes placedHitbox()).
 */
export function hitAreaOf(
  actor: {
    readonly sessionKey: SessionKey;
    readonly x: number;
    readonly y: number;
    readonly scale: number;
  },
  hitbox: LocalBox,
): HitArea<SessionKey> {
  return { key: actor.sessionKey, ...worldBoxOf(actor, hitbox, actor.scale) };
}

/**
 * The bodies of `members` (proximity.ts) where `placed` has them (the
 * wanderer's `positions`), each facing as `facingOf` says; none for a
 * member with no place, which `facingOf` is not asked about.
 */
export function bodiesOf(
  members: readonly StageMember[],
  placed: ReadonlyMap<string, WorldPoint>,
  facingOf: (actorId: string) => Facing,
): (ProximityBody & PlacedBody)[] {
  const bodies: (ProximityBody & PlacedBody)[] = [];
  for (const member of members) {
    const at = placed.get(member.key);
    if (at === undefined) {
      continue;
    }
    const facing = facingOf(member.key);
    bodies.push({
      actorId: member.key,
      at,
      hitbox: worldBoxOf(at, placedHitbox(member, facing), member.scale),
      near: (member.character.near ?? []).map((box) =>
        worldBoxOf(at, facing === 'right' ? mirrorBox(box) : box, member.scale),
      ),
    });
  }
  return bodies;
}
