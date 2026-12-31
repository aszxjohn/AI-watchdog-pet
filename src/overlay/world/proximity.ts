/**
 * overlay/world (Story 4.5): which actors came close or touched, and which
 * stopped, tick by tick: the `proximity` events. Pure logic, with each
 * actor's boxes handed in already in world coordinates, so it is
 * unit-tested under Node; wander-stage.ts works them out each tick and
 * sends these events after the tick's own (`enter`, `leave`, `grab`).
 *
 * - Two boxes overlap when they share some area (touching edges do not).
 * - `near`, one way: B is near A while B's hitbox overlaps any of A's
 *   `near` boxes, taken together as one area (B going from one of them to
 *   the next sends nothing). Only A's boxes count; whether A is near B is
 *   its own event, by B's. One with no `near` box has no one near it.
 * - `touch`, both ways: while their hitboxes overlap. Each change is two
 *   events next to each other, A→B then B→A.
 * - Edge-triggered: `begin` when it starts, `end` when it stops, nothing
 *   while it stays.
 * - An actor gone from `onStage`: an `end` for each of its begun ones, in
 *   the order they began. One still on stage with no body this tick (the
 *   stage cannot place it now, as while its pack's look loads): its pairs
 *   stay as they are, neither begun nor ended.
 * - Order: the ends of those gone first, then each pair of actors on stage
 *   in `onStage` order (the first with each after it, then the second
 *   ...); within a pair its ends, touch before near, then its begins, near
 *   before touch, the earlier actor's `near` before the later one's.
 * - Never an actor with itself.
 *
 * overlaps and isNear are shared with targets.ts (Story 4.11: whether a
 * `stage.interact` target is close to the actor), so both go by the same
 * rule.
 */
import type { FrameEvent } from '../../shared/pack-api';
import type { WorldRect } from './geometry';

type ProximityEvent = Extract<FrameEvent, { type: 'proximity' }>;

/**
 * One actor on stage the stage can place this tick: its hitbox and its
 * `near` boxes in world coordinates (× 大小, mirrored as it faces, at its
 * place).
 */
export interface ProximityBody {
  readonly actorId: string;
  readonly hitbox: WorldRect;
  readonly near: readonly WorldRect[];
}

export interface Proximity {
  /**
   * Once a tick: `onStage` (StageView's actor ids, in order) and the
   * `bodies` of those that can be placed now, to this tick's `proximity`
   * events (see the module comment).
   */
  update(
    onStage: readonly string[],
    bodies: readonly ProximityBody[],
  ): FrameEvent[];
}

/** One pairing, one way: `otherActorId` near or touching `actorId`. */
type Pairing = Pick<ProximityEvent, 'actorId' | 'otherActorId' | 'kind'>;

/** Whether `a` and `b` share some area (touching edges do not). */
export function overlaps(a: WorldRect, b: WorldRect): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

/** Whether `other`'s hitbox is in `body`'s `near` area. */
export function isNear(body: ProximityBody, other: ProximityBody): boolean {
  return body.near.some((box) => overlaps(box, other.hitbox));
}

function keyOf({ actorId, otherActorId, kind }: Pairing): string {
  return JSON.stringify([kind, actorId, otherActorId]);
}

function eventOf(
  phase: ProximityEvent['phase'],
  { actorId, otherActorId, kind }: Pairing,
): ProximityEvent {
  return { type: 'proximity', actorId, otherActorId, phase, kind };
}

export function createProximity(): Proximity {
  /** Each pairing begun and not ended yet, by keyOf, in the order begun. */
  const begun = new Map<string, Pairing>();

  /** This tick's changes between `a` and `b` (`a` first in `onStage`). */
  function changesOf(a: ProximityBody, b: ProximityBody): ProximityEvent[] {
    const ab = { actorId: a.actorId, otherActorId: b.actorId };
    const ba = { actorId: b.actorId, otherActorId: a.actorId };
    const touching = overlaps(a.hitbox, b.hitbox);
    const nearAb = { ...ab, kind: 'near' as const, now: isNear(a, b) };
    const nearBa = { ...ba, kind: 'near' as const, now: isNear(b, a) };
    const touchAb = { ...ab, kind: 'touch' as const, now: touching };
    const touchBa = { ...ba, kind: 'touch' as const, now: touching };
    const ends = [touchAb, touchBa, nearAb, nearBa].filter(
      (pairing) => !pairing.now && begun.has(keyOf(pairing)),
    );
    const begins = [nearAb, nearBa, touchAb, touchBa].filter(
      (pairing) => pairing.now && !begun.has(keyOf(pairing)),
    );
    for (const pairing of ends) {
      begun.delete(keyOf(pairing));
    }
    for (const { actorId, otherActorId, kind } of begins) {
      const pairing: Pairing = { actorId, otherActorId, kind };
      begun.set(keyOf(pairing), pairing);
    }
    return [
      ...ends.map((pairing) => eventOf('end', pairing)),
      ...begins.map((pairing) => eventOf('begin', pairing)),
    ];
  }

  return {
    update(onStage, bodies) {
      const events: ProximityEvent[] = [];
      // Each once: never an actor with itself.
      const ids = [...new Set(onStage)];
      const present = new Set(ids);
      for (const [key, pairing] of begun) {
        const { actorId, otherActorId } = pairing;
        if (!present.has(actorId) || !present.has(otherActorId)) {
          begun.delete(key);
          events.push(eventOf('end', pairing));
        }
      }
      const bodyOf = new Map(bodies.map((body) => [body.actorId, body]));
      for (const [index, actorId] of ids.entries()) {
        const body = bodyOf.get(actorId);
        if (body === undefined) {
          continue;
        }
        for (const otherId of ids.slice(index + 1)) {
          const other = bodyOf.get(otherId);
          if (other !== undefined) {
            events.push(...changesOf(body, other));
          }
        }
      }
      return events;
    },
  };
}
