/**
 * overlay/world (Story 4.1): where each actor wanders. Pure logic, with the
 * stage time and the random numbers passed in, so it is unit-tested under
 * Node.
 *
 * This file keeps the actors (one walker each) and, once a tick, says what
 * each does next (`update`: the one place that says in which order). The
 * rest is in area.ts (the wander area, and where in it an actor may be),
 * wander-points.ts (the point it comes on at, and the next one it walks
 * to), legs.ts (a stop, a walk or a move's segment, and where that has the
 * actor at a moment), walker.ts (the move it runs, its state's move, its
 * place to stay and going back there) and moves.ts (a move's arithmetic).
 *
 * - Each actor stands, walks to a new point, stands again, within the wander
 *   area (wanderAreaOf: the canvas display's work area in world coordinates,
 *   or the whole canvas). Its hitbox × 大小 (the `scale` fixed parameter),
 *   and that hitbox mirrored about the local origin (a 1.0 pack's actor
 *   facing right is drawn mirrored), stay wholly inside it.
 * - How, by its `wander` fixed parameter: it stands WANDER_PAUSE_MS[activity]
 *   and walks at WANDER_SPEED_DIP_PER_SECOND[speed] × 大小, to the next point
 *   wander-points.ts picks (the old "direction wheel").
 * - A new actor comes on in one of its `areas`, as far from the others as
 *   it can of a few tries, and stands first. With `enabled` false it stands
 *   there; turned off mid-walk, it stands where it is. One still on stage
 *   that cannot be placed for a while (its pack's look not come yet) keeps
 *   its place and leg; only one gone from the stage is dropped.
 * - The area or an actor's size changing (another display, the Dock moved,
 *   another 大小 or character): an actor out of it, or walking to a point out
 *   of it, is put back in at the nearest point and, walking, picks a new
 *   point. One whose hitbox does not fit the area stands at its centre.
 * - Facing: `right` for a walk to the right, `left` to the left; a walk
 *   about straight up or down, and a stop, keep it; every actor starts
 *   facing `left`. Its pack may turn it too (`face`, below).
 * - Legs (legs.ts): a stop, a walk or a move's segment, in stage time
 *   (world.ts's `t`, ms). `step` alone picks the next leg, once a tick;
 *   `positions` only reads, so a frame drawn between two ticks gets the
 *   point the walk has reached by then, and stage time standing still
 *   (paused) holds everyone where they are. A leg ends at the first tick at
 *   or after its end, and the next starts at that tick.
 * - Picked up (Story 4.4, grab.ts): `grab` stops the actor where it is at
 *   that moment and it stops wandering; `dragTo` moves it at once (not
 *   waiting for a tick), clamped into the range of the area as of the last
 *   `step` (its hitbox, mirrored too, wholly inside), and not at all while
 *   its hitbox does not fit. Meanwhile a `step` only puts it back in when
 *   the area shrinks (or at the centre when it no longer fits). `drop`
 *   leaves it where it is, standing as one that starts wandering again
 *   does: a stop first, then on from there (with `enabled` false, or on
 *   hold (below), it just stands there). Held, its motion is `held`, not
 *   `moving`, the facing kept.
 * - Told by its pack (Story 4.8, the `stage.hold` and `stage.face` calls
 *   that wander-stage.ts hands on): `hold(true)` keeps the actor standing
 *   where it is from the next `step`, `hold(false)` lets it wander on from
 *   there, a stop first. It only notes what the pack last asked of the
 *   actor (gone with it), so it counts while the user holds the actor or
 *   has its wandering off too, but shows only once neither is so: held by
 *   the user comes first, then `enabled` false, then the pack's hold. An
 *   actor `enabled` false or on hold stays put (`staysPut`, the one place
 *   that says so). `face` turns it at once, to the side it does not face;
 *   walking, about straight up or down too, it stops where it is then (no
 *   walking backwards), as one that starts wandering again does. `face`
 *   does nothing to one held by the user, with `enabled` false or not
 *   placed yet, and is not made up for later.
 * - Moves (Story 4.9, `move`), a state's move and going back to its place
 *   to stay (Story 4.12): walker.ts says how each goes. `move` and `stop`
 *   here only note what was asked, for the next `step`.
 * - Order: held by the user, the pack's move, the state's move, going back,
 *   staying put, wandering; `update` has every step of a tick, in order.
 */
import {
  WANDER_PAUSE_MS,
  WANDER_SPEED_DIP_PER_SECOND,
} from '../../shared/constants';
import type { ActorMotion, Facing } from '../../shared/pack-api';
import { centredIn, inside, rangeOf, type Reach, reachOf } from './area';
import type { WorldPoint, WorldRect } from './geometry';
import { destinationOf, type Leg, positionAt } from './legs';
import { clampInto, type MoveRequest, progressAt, type Range } from './moves';
import {
  goBack,
  keepPlace,
  newWalker,
  noteState,
  runMove,
  startMove,
  VERTICAL_WALK_SHARE,
  type Walker,
  type WanderMember,
} from './walker';
import { arrivalPoint, nextPoint } from './wander-points';

export interface WanderOptions {
  /** A random number in [0, 1); Math.random by default. */
  readonly random?: () => number;
}

export interface Wanderer {
  /**
   * Once a tick, with its stage time `t` (ms, never going back): brings the
   * actors in line with `onStage` (StageView's actor ids: one gone from it
   * is dropped, and comes on anew if it comes back), `members` (those of
   * them that can be placed now, in StageView's order: a new one comes on)
   * and `area` (wanderAreaOf), then moves each member on to its leg at `t`.
   * One on stage but not among `members` this tick (its pack's look not
   * come yet, as while a new version loads) is kept as it is: neither moved
   * on nor dropped, nor brought on again once it is back among them. A
   * member's `state` and `stateMove` (Story 4.12) are compared with the
   * last `step`'s.
   */
  step(
    t: number,
    area: WorldRect,
    members: readonly WanderMember[],
    onStage: ReadonlySet<string>,
  ): void;
  /** Each actor's local origin at stage time `t`, in world coordinates. */
  positions(t: number): ReadonlyMap<string, WorldPoint>;
  /**
   * How an actor moves as of the last `step`, or since then picked up, put
   * down or turned (for its `frame`, and its facing for drawing); undefined
   * for one not on stage. Running a move (Story 4.9): its key (`move`), the
   * segment it is in (`step`) and how far through it the last `step` was
   * (`progress`, 0 to 1), `moving` in a `line` segment only; with no move
   * these three are left out (none: null, 0 and 0). Walking back to its
   * place to stay (Story 4.12): `returning` true and `moving`, in no move;
   * else `returning` is left out (false).
   */
  motion(actorId: string): ActorMotion | undefined;
  /**
   * The user picks an actor up at stage time `t` (Story 4.4): it stops
   * where it is then and stops wandering until `drop`. False, and nothing
   * done, for one not on stage or already held.
   */
  grab(actorId: string, t: number): boolean;
  /**
   * Moves a held actor's local origin to `origin`, clamped into its range
   * as of the last `step`; nothing for one not held, or whose hitbox does
   * not fit the area.
   */
  dragTo(actorId: string, origin: WorldPoint): void;
  /**
   * Puts a held actor down where it is: from the next `step` it stands a
   * while, then wanders on from there (or, not wandering or on hold,
   * stands there, its new place to stay; with a state's move, Story 4.12,
   * it starts that over after the while). Nothing for one not held.
   */
  drop(actorId: string): void;
  /**
   * Its pack asks an actor to stay put, or no longer to (Story 4.8): from
   * the next `step` it stands where it is, or stands a while and wanders on
   * from there. The last one asked counts; the same again changes nothing.
   * It may come before the first `step` with the actor; one gone from the
   * stage loses it.
   */
  hold(actorId: string, on: boolean): void;
  /**
   * Its pack turns an actor to face `facing` at stage time `t` (Story 4.8):
   * at once, stopping where it is then if it was walking, whichever way
   * (from the next `step` it stands a while, then wanders on). Nothing for
   * one facing that way already, held by the user, not wandering (its
   * `wander.enabled` as of the last `step`), running a move (its move turns
   * it), walking back to its place to stay (Story 4.12), not placed yet or
   * not on stage.
   */
  face(actorId: string, facing: Facing, t: number): void;
  /**
   * Its pack asks an actor to run a move once, or to stop the one it runs
   * (null) (Story 4.9, `stage.move`): from the next `step`, where it is
   * then, whether wandering, standing, on hold, not wandering or walking
   * back. A new move starts over from there, its state's included (Story
   * 4.12: that starts over once the pack's is over or stopped); the last
   * one asked before a `step` counts; null stops the state's move for as
   * long as that state lasts, and with no move changes nothing. Nothing for
   * one held by the user (nor once put down), not placed yet or not on
   * stage. The caller checks the key is one of the character's `moves`.
   */
  move(actorId: string, request: MoveRequest | null): void;
  /**
   * The stage stops the move an actor runs (Story 4.12: its pack's sandbox
   * gone): from the next `step`, as `move` null, and in place of a move
   * asked for, except that a state's move stopped so starts over (from its
   * place, staying put) rather than staying stopped for that state; so does
   * one its pack had stopped (`move` null) before. For one held by the user
   * only that last, once put down; nothing for one not placed yet or not on
   * stage.
   */
  stop(actorId: string): void;
}

export function createWanderer({
  random = Math.random,
}: WanderOptions = {}): Wanderer {
  const walkers = new Map<string, Walker>();
  /**
   * The actors their pack asked to stay put (`hold`, Story 4.8; not `held`,
   * the user's). Not on the walker: a pack may ask before there is one.
   */
  const onHold = new Set<string>();

  /** Whether an actor not held by the user stays put: no wandering. */
  function staysPut(member: WanderMember): boolean {
    return !member.wander.enabled || onHold.has(member.key);
  }

  function between(min: number, max: number): number {
    return min + random() * (max - min);
  }

  function pauseOf(member: WanderMember): number {
    const { min, max } = WANDER_PAUSE_MS[member.wander.activity];
    return between(min, max);
  }

  /** Where every other actor stands at `t`, and where each is heading. */
  function othersOf(key: string, t: number): WorldPoint[] {
    const points: WorldPoint[] = [];
    for (const [other, walker] of walkers) {
      if (other !== key) {
        points.push(positionAt(walker.leg, t), destinationOf(walker.leg));
      }
    }
    return points;
  }

  /** A walk from `from` starting at `t`, or a new stop there: none fits. */
  function walkFrom(
    walker: Walker,
    from: WorldPoint,
    t: number,
    member: WanderMember,
    area: WorldRect,
    reach: Reach,
    range: Range,
  ): Leg {
    const to = nextPoint(
      from,
      member,
      area,
      reach,
      range,
      othersOf(member.key, t),
      random,
    );
    const distance = to === null ? 0 : Math.hypot(to.x - from.x, to.y - from.y);
    if (to === null || !(distance > 0)) {
      return { kind: 'stop', at: from, untilT: t + pauseOf(member) };
    }
    const dx = to.x - from.x;
    if (Math.abs(dx) >= VERTICAL_WALK_SHARE * distance) {
      walker.facing = dx > 0 ? 'right' : 'left';
    }
    const speed =
      WANDER_SPEED_DIP_PER_SECOND[member.wander.speed] * member.scale;
    return {
      kind: 'walk',
      from,
      to,
      startT: t,
      endT: t + (distance / speed) * 1000,
    };
  }

  function arrive(
    member: WanderMember,
    area: WorldRect,
    reach: Reach,
    range: Range | null,
    t: number,
  ): Walker {
    if (range === null) {
      return newWalker(member, range, t, {
        kind: 'stop',
        at: centredIn(area, reach),
        untilT: Infinity,
      });
    }
    const at = arrivalPoint(
      member,
      area,
      reach,
      range,
      othersOf(member.key, t),
      random,
    );
    return newWalker(member, range, t, {
      kind: 'stop',
      at,
      untilT: staysPut(member) ? Infinity : t + pauseOf(member),
    });
  }

  /** Held by the user: where it is dragged; back in if the area shrank. */
  function keepHeld(
    walker: Walker,
    area: WorldRect,
    reach: Reach,
    range: Range | null,
    t: number,
  ): void {
    const at = positionAt(walker.leg, t);
    if (range === null) {
      walker.leg = {
        kind: 'stop',
        at: centredIn(area, reach),
        untilT: Infinity,
      };
    } else if (!inside(range, at)) {
      walker.leg = {
        kind: 'stop',
        at: clampInto(range, at),
        untilT: Infinity,
      };
    }
  }

  /**
   * Its hitbox does not fit the area: it stands at the centre. Not fitting
   * ends a move too, and one asked for is not run; it stays put afresh
   * wherever it fits again.
   */
  function standUnfit(walker: Walker, area: WorldRect, reach: Reach): void {
    walker.request = undefined;
    walker.place = null;
    walker.leg = {
      kind: 'stop',
      at: centredIn(area, reach),
      untilT: Infinity,
    };
  }

  /**
   * Put down since the last tick (Story 4.12): with a state's move to run,
   * it stands a while before starting it over.
   */
  function notePutDown(
    walker: Walker,
    member: WanderMember,
    stateMove: MoveRequest | null,
    t: number,
  ): void {
    if (walker.dropped) {
      walker.dropped = false;
      if (stateMove !== null && !walker.stateMoveStopped) {
        walker.stateMoveAfter = t + pauseOf(member);
      }
    }
  }

  /**
   * Its state's move, over and over (put down: a pause first). Whether it
   * has one to run: it then neither stays put nor wanders this tick.
   */
  function runStateMove(
    walker: Walker,
    member: WanderMember,
    stateMove: MoveRequest | null,
    range: Range,
    t: number,
  ): boolean {
    if (stateMove !== null && !walker.stateMoveStopped) {
      const from = clampInto(range, positionAt(walker.leg, t));
      if (walker.stateMoveAfter !== null && t < walker.stateMoveAfter) {
        walker.leg = { kind: 'stop', at: from, untilT: Infinity };
        return true;
      }
      walker.stateMoveAfter = null;
      startMove(walker, stateMove, 'state', from, t, member, range);
      return true;
    }
    walker.stateMoveAfter = null;
    return false;
  }

  /** The area or the actor's size changed: back in, and a new point. */
  function backInside(
    walker: Walker,
    member: WanderMember,
    area: WorldRect,
    reach: Reach,
    range: Range,
    staying: boolean,
    t: number,
  ): void {
    const here = positionAt(walker.leg, t);
    if (!inside(range, here) || !inside(range, destinationOf(walker.leg))) {
      const back = clampInto(range, here);
      walker.leg =
        walker.leg.kind === 'walk' && !staying
          ? walkFrom(walker, back, t, member, area, reach, range)
          : {
              kind: 'stop',
              at: back,
              untilT: walker.leg.kind === 'stop' ? walker.leg.untilT : Infinity,
            };
    }
  }

  /** Staying put: it stands where it is, with no end. */
  function stayPut(walker: Walker, t: number): void {
    const { leg } = walker;
    if (leg.kind !== 'stop' || leg.untilT !== Infinity) {
      walker.leg = { kind: 'stop', at: positionAt(leg, t), untilT: Infinity };
    }
  }

  /** Wandering: a stop, then a walk to the next point, then a stop. */
  function wanderOn(
    walker: Walker,
    member: WanderMember,
    area: WorldRect,
    reach: Reach,
    range: Range,
    t: number,
  ): void {
    const { leg } = walker;
    if (leg.kind === 'stop' && leg.untilT === Infinity) {
      // Wandering again (on hold no longer, put down, turned mid-walk: the
      // same), or fitting again: a stop first.
      walker.leg = { ...leg, untilT: t + pauseOf(member) };
    } else if (leg.kind === 'walk' && t >= leg.endT) {
      walker.leg = { kind: 'stop', at: leg.to, untilT: t + pauseOf(member) };
    } else if (leg.kind === 'stop' && t >= leg.untilT) {
      walker.leg = walkFrom(walker, leg.at, t, member, area, reach, range);
    }
  }

  /**
   * One tick of an actor already on stage, at `t`: every step, in the order
   * they come. This list is the one place that says the order; each step is
   * the function of that name, above or in walker.ts. A step that says the
   * tick is over for this actor (it returns true, or `return` follows it)
   * keeps the later ones from running.
   */
  function update(
    walker: Walker,
    member: WanderMember,
    area: WorldRect,
    reach: Reach,
    range: Range | null,
    t: number,
  ): void {
    walker.range = range;
    walker.wanders = member.wander.enabled;
    walker.t = t;
    // 1. Its state, or its state's move, changed. Held or not fitting too:
    //    a state changed meanwhile, even if back to what it was, lets its
    //    move run again once put down or fitting.
    noteState(walker, member, t);
    // 2. Held by the user.
    if (walker.held) {
      keepHeld(walker, area, reach, range, t);
      return;
    }
    // 3. Not fitting the area.
    if (range === null) {
      standUnfit(walker, area, reach);
      return;
    }
    const staying = staysPut(member);
    const stateMove = member.stateMove ?? null;
    // 4. Its place to stay; just put down, the pause before its state's move.
    keepPlace(walker, staying, range, t);
    notePutDown(walker, member, stateMove, t);
    // 5. A move comes before going back, staying put and wandering; one just
    //    over goes on below as a stop with no end.
    if (runMove(walker, member, range, t)) {
      return;
    }
    // 6. Going back to its place to stay.
    if (goBack(walker, member, staying, range, t)) {
      return;
    }
    // 7. Its state's move.
    if (runStateMove(walker, member, stateMove, range, t)) {
      return;
    }
    // 8. Back inside an area that changed.
    backInside(walker, member, area, reach, range, staying, t);
    // 9. Staying put.
    if (staying) {
      stayPut(walker, t);
      return;
    }
    // 10. Wandering.
    wanderOn(walker, member, area, reach, range, t);
  }

  return {
    step(t, area, members, onStage) {
      const placed = new Set(members.map((member) => member.key));
      for (const key of walkers.keys()) {
        if (!onStage.has(key) && !placed.has(key)) {
          walkers.delete(key);
        }
      }
      for (const key of onHold) {
        if (!onStage.has(key) && !placed.has(key)) {
          onHold.delete(key);
        }
      }
      for (const member of members) {
        const reach = reachOf(member);
        const range = rangeOf(area, reach);
        const walker = walkers.get(member.key);
        if (walker === undefined) {
          walkers.set(member.key, arrive(member, area, reach, range, t));
        } else {
          update(walker, member, area, reach, range, t);
        }
      }
    },

    positions(t) {
      const placed = new Map<string, WorldPoint>();
      for (const [key, walker] of walkers) {
        placed.set(key, positionAt(walker.leg, t));
      }
      return placed;
    },

    motion(actorId) {
      const walker = walkers.get(actorId);
      if (walker === undefined) {
        return undefined;
      }
      const { leg } = walker;
      if (leg.kind === 'move') {
        return {
          moving: leg.moving,
          facing: walker.facing,
          held: false,
          move: leg.key,
          step: leg.index,
          progress: progressAt(leg.startT, leg.endT, walker.t),
        };
      }
      if (leg.kind === 'return') {
        // Walking back (Story 4.12): moving, in no move.
        return {
          moving: true,
          facing: walker.facing,
          held: false,
          returning: true,
        };
      }
      // Held, its leg is a stop: not moving. No move: its fields left out.
      return {
        moving: leg.kind === 'walk',
        facing: walker.facing,
        held: walker.held,
      };
    },

    grab(actorId, t) {
      const walker = walkers.get(actorId);
      if (walker === undefined || walker.held) {
        return false;
      }
      walker.held = true;
      // A move it runs ends here; one asked for is not run, then or later.
      walker.request = undefined;
      walker.leg = {
        kind: 'stop',
        at: positionAt(walker.leg, t),
        untilT: Infinity,
      };
      return true;
    },

    dragTo(actorId, origin) {
      const walker = walkers.get(actorId);
      if (walker === undefined || !walker.held || walker.range === null) {
        return;
      }
      walker.leg = {
        kind: 'stop',
        at: clampInto(walker.range, origin),
        untilT: Infinity,
      };
    },

    drop(actorId) {
      const walker = walkers.get(actorId);
      if (walker === undefined || !walker.held) {
        return;
      }
      walker.held = false;
      // The next update's "wandering again" turns it into a pause first,
      // and makes where it is its place to stay (Story 4.12).
      walker.dropped = true;
      walker.leg = {
        kind: 'stop',
        at: destinationOf(walker.leg),
        untilT: Infinity,
      };
    },

    hold(actorId, on) {
      if (on) {
        onHold.add(actorId);
      } else {
        onHold.delete(actorId);
      }
    },

    face(actorId, facing, t) {
      const walker = walkers.get(actorId);
      if (
        walker === undefined ||
        walker.held ||
        !walker.wanders ||
        walker.facing === facing ||
        walker.leg.kind === 'move' ||
        walker.leg.kind === 'return'
      ) {
        return;
      }
      walker.facing = facing;
      if (walker.leg.kind === 'walk') {
        // As `drop`: the next update turns it into a pause first.
        walker.leg = {
          kind: 'stop',
          at: positionAt(walker.leg, t),
          untilT: Infinity,
        };
      }
    },

    move(actorId, request) {
      const walker = walkers.get(actorId);
      if (walker === undefined || walker.held) {
        return;
      }
      walker.request = request;
    },

    stop(actorId) {
      const walker = walkers.get(actorId);
      if (walker === undefined) {
        return;
      }
      // What its pack stopped (`move` null) is that pack's no longer, held
      // by the user too: the state's move may run again.
      walker.stateMoveStopped = false;
      if (!walker.held) {
        walker.request = 'stop';
      }
    },
  };
}
