/**
 * overlay/world (Stories 4.9 and 4.12): one wandering actor as wander.ts
 * keeps it (a walker), and the parts of a tick that take nothing but it:
 * the move it runs, its state changing, its place to stay and walking back
 * there. Each changes the walker handed in; wander.ts's `update` calls them
 * in order, and says what that order is.
 *
 * - Moves (Story 4.9, the `stage.move` call, its segments from the
 *   character's `moves`; the arithmetic is moves.ts's): `move` starts one
 *   from the next `step`, where the actor is then, forward the way it
 *   faces; a new one starts over, null stops it. It comes after held by
 *   the user and before everything else: it runs whether the actor wanders
 *   or stays put, and `face` does nothing meanwhile. Each segment ends at
 *   the first tick at or after its end and the next starts at that tick; a
 *   `line` turns the actor the way it goes. Its point is always in the
 *   range: the area changing, it goes on clamped into the new one; not
 *   fitting, it ends at the centre. Over or stopped, wandering, it stays
 *   where it got to: a stop first, then on from there. Picked up, it ends
 *   at once; a move asked for while held is not run, then or after.
 * - A state's move (Story 4.12, the character's `stateMoves`, handed in on
 *   the member by the state its pack is sent): run over and over from the
 *   tick after the actor comes into that state, each lap from where the
 *   last one ended, never wandering meanwhile. The state (or its move)
 *   changing stops either kind of move, and a new state's move starts
 *   then; `move` (the pack's) comes first, and after it the state's move
 *   starts over; `move` null stops the state's move for as long as that
 *   state lasts (the stage's own `stop` does not, and ends such a stop: it
 *   starts over). Only the state's move changing, the state the same,
 *   leaves the pack's move running. A state changing while the user holds
 *   the actor counts too, changed back again or not. Put down, it stands
 *   WANDER_PAUSE_MS first, then starts over.
 * - Going back (Story 4.12): an actor that stays put has a place to stay,
 *   where it was at the first tick it stayed put (put down meanwhile: where
 *   it was put down; the area changing: clamped into it; no longer staying
 *   put: none). A move over or stopped away from there, it walks straight
 *   back at MOVE_RETURN_SPEED_DIP_PER_SECOND × 大小, facing that way, and
 *   there faces as it did when the move started from there; each lap of a
 *   state's move too. Meanwhile `face` does nothing and a state changing
 *   waits for it; `move` starts from where it is (going back again after,
 *   to face as before the first move, even if asked for just as it gets
 *   there); no longer staying put, it stops where it is.
 */
import { MOVE_RETURN_SPEED_DIP_PER_SECOND } from '../../shared/constants';
import type { Facing, LocalBox } from '../../shared/pack-api';
import type { StageFixedParams } from '../../shared/stage-view';
import { inside, sameRange } from './area';
import type { WorldPoint } from './geometry';
import { type Leg, type MoveSource, positionAt, segmentLeg } from './legs';
import { clampInto, forwardOf, type MoveRequest, type Range } from './moves';

/**
 * A walk whose sideways part is below this share of its length is about
 * straight up or down (within some 11.5°): it keeps the facing.
 */
export const VERTICAL_WALK_SHARE = 0.2;

/**
 * How near, in DIP, an actor that stays put counts as at its place to stay
 * (Story 4.12): nearer, it does not walk back.
 */
const AT_PLACE_DISTANCE = 0.5;

/**
 * One actor to wander: its key (StageView's `actorId`), its character's
 * `hitbox`, its 大小 and its `wander` fixed parameter.
 */
export interface WanderMember {
  readonly key: string;
  readonly hitbox: LocalBox;
  readonly scale: number;
  readonly wander: StageFixedParams['wander'];
  /**
   * The state its pack is sent (after `fallback`, Story 4.12); left out, no
   * state (as one that never changes).
   */
  readonly state?: string;
  /**
   * The move its character's `stateMoves` names for that state, to run over
   * and over (Story 4.12); null or left out: none (none declared, or its
   * pack in trouble). Only its key tells one tick's from the last.
   */
  readonly stateMove?: MoveRequest | null;
}

/** One actor as the wanderer keeps it from tick to tick. */
export interface Walker {
  leg: Leg;
  facing: Facing;
  /**
   * A move its pack asked for (`move`, Story 4.9), for the next `step`: a
   * move to start, null to stop the one it runs, `stop` the stage stopping
   * it (`stop`, Story 4.12), undefined none asked.
   */
  request: MoveRequest | null | 'stop' | undefined;
  /** The stage time of the last `step` (a move's `progress` in `motion`). */
  t: number;
  /** Held by the user (Story 4.4): its leg is a stop until `drop`. */
  held: boolean;
  /** Its `wander.enabled` as of the last `step`: off, `face` does nothing. */
  wanders: boolean;
  /** Where its origin may be as of the last `step`; null: it does not fit. */
  range: Range | null;
  /** Its place to stay while it stays put (Story 4.12); null otherwise. */
  place: WorldPoint | null;
  /**
   * How it faced before the move that took it from `place` (or that it ran
   * when it began to stay put), to face again once back there.
   */
  placeFacing: Facing | null;
  /** How it faced when its last move started. */
  moveFacing: Facing;
  /** Its member's `state` and state's move key as of the last `step`. */
  state: string | undefined;
  stateMoveKey: string | null;
  /**
   * Its state's move stopped (`move` null) for as long as that state lasts,
   * or until the stage's `stop`.
   */
  stateMoveStopped: boolean;
  /** Put down since the last `step` (`drop`). */
  dropped: boolean;
  /** Put down with a state's move: the time it starts it over; else null. */
  stateMoveAfter: number | null;
}

/**
 * The walker of `member` come on at `t`, on `leg`: facing left, running no
 * move, with no place to stay yet.
 */
export function newWalker(
  member: WanderMember,
  range: Range | null,
  t: number,
  leg: Leg,
): Walker {
  return {
    leg,
    facing: 'left',
    held: false,
    wanders: member.wander.enabled,
    range,
    request: undefined,
    t,
    place: null,
    placeFacing: null,
    moveFacing: 'left',
    state: member.state,
    stateMoveKey: stateMoveKeyOf(member),
    stateMoveStopped: false,
    dropped: false,
    stateMoveAfter: null,
  };
}

/** The key of the member's state's move (Story 4.12); null: none. */
function stateMoveKeyOf(member: WanderMember): string | null {
  return member.stateMove?.key ?? null;
}

/** Whether `point` counts as at the place to stay `place` (Story 4.12). */
function atPlace(place: WorldPoint, point: WorldPoint): boolean {
  return Math.hypot(point.x - place.x, point.y - place.y) < AT_PLACE_DISTANCE;
}

function samePoint(a: WorldPoint, b: WorldPoint): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * Starts a move, `source`'s, from `from` at `t` (Story 4.12: at its place
 * to stay, how it faces now is what it turns back to once it walks back;
 * but not when it was only just getting back there, still facing the way
 * it walked).
 */
export function startMove(
  walker: Walker,
  request: MoveRequest,
  source: MoveSource,
  from: WorldPoint,
  t: number,
  member: WanderMember,
  range: Range,
): void {
  walker.moveFacing = walker.facing;
  if (
    walker.place !== null &&
    walker.leg.kind !== 'return' &&
    atPlace(walker.place, from)
  ) {
    walker.placeFacing = walker.facing;
  }
  walker.leg = segmentLeg(
    walker,
    request,
    source,
    0,
    forwardOf(walker.facing),
    from,
    t,
    member.scale,
    range,
  );
}

/**
 * A walk straight back to `place` from `from` at `t` (Story 4.12),
 * facing the way it goes as a walk does.
 */
function returnLeg(
  walker: Walker,
  from: WorldPoint,
  place: WorldPoint,
  t: number,
  member: WanderMember,
): Leg {
  const distance = Math.hypot(place.x - from.x, place.y - from.y);
  const dx = place.x - from.x;
  if (Math.abs(dx) >= VERTICAL_WALK_SHARE * distance) {
    walker.facing = dx > 0 ? 'right' : 'left';
  }
  const speed = MOVE_RETURN_SPEED_DIP_PER_SECOND * member.scale;
  return {
    kind: 'return',
    from,
    to: place,
    startT: t,
    endT: t + (distance / speed) * 1000,
  };
}

/**
 * A move from `step` (Story 4.9): starts or stops the one its pack asked
 * for, then moves the one it runs on: into a changed `range`, to its
 * next segment at the first tick at or after a segment's end. Whether it
 * still runs one; one just over is left a stop with no end, for the rest
 * of `update` to treat as one that goes back (Story 4.12), runs its
 * state's move, starts wandering again or stays put.
 */
export function runMove(
  walker: Walker,
  member: WanderMember,
  range: Range,
  t: number,
): boolean {
  const { request } = walker;
  walker.request = undefined;
  if ((request === null || request === 'stop') && walker.leg.kind === 'move') {
    // Its state's move stays stopped while the state lasts (the pack's
    // `move` null, not the stage's `stop`); after the pack's own, the
    // state's starts over (Story 4.12).
    if (request === null && walker.leg.source === 'state') {
      walker.stateMoveStopped = true;
    }
    walker.leg = {
      kind: 'stop',
      at: positionAt(walker.leg, t),
      untilT: Infinity,
    };
  } else if (typeof request === 'object' && request !== null) {
    // From where it is now (back in, should the range have changed),
    // walking back to its place to stay included.
    const from = clampInto(range, positionAt(walker.leg, t));
    startMove(walker, request, 'pack', from, t, member, range);
  }
  let { leg } = walker;
  if (leg.kind !== 'move') {
    return false;
  }
  if (!sameRange(leg.range, range)) {
    // The area or its size changed: it goes on, clamped into the new one.
    leg = { ...leg, range };
    walker.leg = leg;
  }
  if (t < leg.endT) {
    return true;
  }
  const end = positionAt(leg, leg.endT);
  if (leg.index + 1 < leg.segments.length) {
    walker.leg = segmentLeg(
      walker,
      leg,
      leg.source,
      leg.index + 1,
      leg.direction,
      end,
      t,
      member.scale,
      range,
    );
    return true;
  }
  walker.leg = { kind: 'stop', at: end, untilT: Infinity };
  return false;
}

/**
 * Its place to stay (Story 4.12): where it is at the first tick it stays
 * put, or at the first after it was put down; clamped into a changed
 * range; none once it no longer stays put.
 */
export function keepPlace(
  walker: Walker,
  staying: boolean,
  range: Range,
  t: number,
): void {
  if (!staying) {
    walker.place = null;
    walker.placeFacing = null;
  } else if (walker.place === null || walker.dropped) {
    walker.place = clampInto(range, positionAt(walker.leg, t));
    walker.placeFacing =
      walker.leg.kind === 'move' ? walker.moveFacing : walker.facing;
  } else if (!inside(range, walker.place)) {
    walker.place = clampInto(range, walker.place);
  }
}

/**
 * The state its pack is sent, or that state's move, changing (Story
 * 4.12): stops the state's move it runs, and the pack's only when the
 * state changed (not its walk back), and lets the new state's move run.
 * Held by the user it runs none, so only that last matters then.
 */
export function noteState(
  walker: Walker,
  member: WanderMember,
  t: number,
): void {
  const key = stateMoveKeyOf(member);
  if (member.state === walker.state && key === walker.stateMoveKey) {
    return;
  }
  const stateChanged = member.state !== walker.state;
  walker.state = member.state;
  walker.stateMoveKey = key;
  walker.stateMoveStopped = false;
  // Only its state's move changing (its pack in trouble no longer, say)
  // leaves a move the pack asked for running.
  if (
    walker.leg.kind === 'move' &&
    (stateChanged || walker.leg.source === 'state')
  ) {
    walker.leg = {
      kind: 'stop',
      at: positionAt(walker.leg, t),
      untilT: Infinity,
    };
  }
}

/**
 * Walking back to its place to stay (Story 4.12): on, towards the place
 * as it now is, or there at the first tick at or after the walk's end,
 * facing as before; stopped where it is once it no longer stays put; or
 * started, staying put away from its place. Whether it walks back still.
 */
export function goBack(
  walker: Walker,
  member: WanderMember,
  staying: boolean,
  range: Range,
  t: number,
): boolean {
  const { leg, place } = walker;
  const here = positionAt(leg, t);
  if (leg.kind === 'return') {
    if (place === null) {
      // No longer staying put: it stops where it is.
      walker.leg = { kind: 'stop', at: here, untilT: Infinity };
      return false;
    }
    if (!samePoint(leg.to, place) || !inside(range, here)) {
      // The area changed: back in, towards its place as it now is.
      walker.leg = returnLeg(walker, clampInto(range, here), place, t, member);
      return true;
    }
    if (t < leg.endT) {
      return true;
    }
    walker.leg = { kind: 'stop', at: place, untilT: Infinity };
    if (walker.placeFacing !== null) {
      walker.facing = walker.placeFacing;
    }
    return false;
  }
  if (!staying || place === null || leg.kind !== 'stop') {
    return false;
  }
  // Back in first, should the area have shrunk: put back is not away.
  const from = clampInto(range, here);
  if (atPlace(place, from)) {
    return false;
  }
  walker.leg = returnLeg(walker, from, place, t, member);
  return true;
}
