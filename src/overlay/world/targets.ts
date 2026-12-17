/**
 * overlay/world (Story 4.6): finding the actor another one names, and the
 * middle of its hitbox. Pure functions over the actors' hitboxes already in
 * world coordinates, so they are unit-tested under Node; wander-stage.ts
 * works those out each time.
 */
import type { WorldPoint } from './layout';
import type { WorldRect } from './wander';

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
