/**
 * overlay/world (Story 4.6): finding the actor another one names, and the
 * middle of its hitbox; and (Story 4.11) which of a `stage.interact`'s
 * targets it reaches, on which side. Pure functions over the actors'
 * hitboxes (and `near` boxes) already in world coordinates, so they are
 * unit-tested under Node; wander-stage.ts works those out each time.
 *
 * - `interactTargets`: each target once, in the order named, but the actor
 *   itself and one not among the bodies (gone from the stage, or not placed
 *   now). An INTERACT_CLOSE_KINDS one reaches only a target close to the
 *   actor: its hitbox overlapping the actor's, or in the actor's `near`
 *   area (proximity.ts's rule); with no `near` box, only touching counts.
 * - `side`: where the middle of the target's hitbox is across from the
 *   middle of the actor's, `left` or `right`; level with it, the way the
 *   actor faces.
 */
import {
  type Facing,
  type FrameEvent,
  INTERACT_CLOSE_KINDS,
  type InteractKind,
} from '../../shared/pack-api';
import type { WorldPoint } from './layout';
import { isNear, overlaps, type ProximityBody } from './proximity';
import type { WorldRect } from './wander';

/** One target an `interact` event goes to, and where it is (see above). */
export interface InteractTarget {
  readonly targetId: string;
  readonly side: Extract<FrameEvent, { type: 'interact' }>['side'];
}

/**
 * One actor on stage the stage can place now: its hitbox in world
 * coordinates, as it takes the mouse (× 大小, mirrored as it faces, at its
 * place). A ProximityBody (proximity.ts) is one.
 */
export interface TargetBody {
  readonly actorId: string;
  readonly hitbox: WorldRect;
}

/**
 * The body of the actor `target` that `fromActorId` names; undefined when
 * it names none or itself, or one not among `bodies` (gone from the stage,
 * or not placed now).
 */
export function findTarget<B extends TargetBody>(
  bodies: readonly B[],
  fromActorId: string,
  target: string | undefined,
): B | undefined {
  return target === fromActorId
    ? undefined
    : bodies.find((body) => body.actorId === target);
}

/** The middle of `rect`. */
export function centreOf(rect: WorldRect): WorldPoint {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/**
 * Which of `targets` the actor of `from` reaches with `kind`, facing
 * `facing`, among `bodies` (those placed now, `from` among them or not),
 * and on which side of it each is (see the module comment).
 */
export function interactTargets(
  bodies: readonly ProximityBody[],
  from: ProximityBody,
  facing: Facing,
  targets: readonly string[],
  kind: InteractKind,
): InteractTarget[] {
  const close = (INTERACT_CLOSE_KINDS as readonly InteractKind[]).includes(
    kind,
  );
  const fromX = centreOf(from.hitbox).x;
  const reached: InteractTarget[] = [];
  for (const targetId of new Set(targets)) {
    const target = findTarget(bodies, from.actorId, targetId);
    if (
      target === undefined ||
      (close && !overlaps(from.hitbox, target.hitbox) && !isNear(from, target))
    ) {
      continue;
    }
    const x = centreOf(target.hitbox).x;
    reached.push({
      targetId,
      side: x === fromX ? facing : x < fromX ? 'left' : 'right',
    });
  }
  return reached;
}
