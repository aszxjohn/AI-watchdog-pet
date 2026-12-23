/**
 * overlay/world (Story 4.1): where each actor wanders. Pure logic, with the
 * stage time and the random numbers passed in, so it is unit-tested under
 * Node.
 *
 * - Each actor stands, walks to a new point, stands again, within the wander
 *   area (wanderAreaOf: the canvas display's work area in world coordinates,
 *   or the whole canvas). Its hitbox × 大小 (the `scale` fixed parameter),
 *   and that hitbox mirrored about the local origin (a 1.0 pack's actor
 *   facing right is drawn mirrored), stay wholly inside it.
 * - How, by its `wander` fixed parameter: it stands WANDER_PAUSE_MS[activity]
 *   and walks at WANDER_SPEED_DIP_PER_SECOND[speed] × 大小. The next point
 *   is the old "direction wheel": one step (WANDER_STEP_HEIGHTS of its
 *   height, its hitbox height × 大小) in each of WANDER_DIRECTIONS directions,
 *   those that would leave the area dropped; with chance
 *   WANDER_PREFERRED_CHANCE each candidate weighs exp(−4·d/σ), d the
 *   distance from its hitbox's middle to the nearest of its `areas` (cells
 *   of the 3 × 3 grid over the wander area), σ half a cell's height, else
 *   every direction weighs the same. A candidate within about
 *   WANDER_PERSONAL_SPACE_HEIGHTS of its heights of another actor (where it
 *   stands or where it is heading) weighs much less.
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
 * - Legs: a stop (`at` until `untilT`), a walk (`from` to `to`, `startT`
 *   to `endT`) or a move's segment (below), in stage time (world.ts's `t`,
 *   ms). `step` alone picks the next leg, once a tick; `positions` only
 *   reads, so a frame drawn between two ticks gets the point the walk has
 *   reached by then, and stage time standing still (paused) holds everyone
 *   where they are. A leg ends at the first tick at or after its end, and
 *   the next starts at that tick.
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
 *   WANDER_PAUSE_MS first, then starts over. Order: held by the user, the
 *   pack's move, the state's move, going back, staying put, wandering.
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
import {
  MOVE_RETURN_SPEED_DIP_PER_SECOND,
  WANDER_DIRECTIONS,
  WANDER_PAUSE_MS,
  WANDER_PERSONAL_SPACE_HEIGHTS,
  WANDER_PREFERRED_CHANCE,
  WANDER_SPEED_DIP_PER_SECOND,
  WANDER_STEP_HEIGHTS,
} from '../../shared/constants';
import type {
  ActorMotion,
  Facing,
  LocalBox,
  MoveEasing,
  MoveSegment,
} from '../../shared/pack-api';
import type { StageCanvas, StageFixedParams } from '../../shared/stage-view';
import type { WorldPoint, WorldSize } from './layout';
import {
  clampInto,
  forwardOf,
  linePoint,
  type MoveDirection,
  type MoveRequest,
  planLine,
  progressAt,
  type Range,
  segmentMs,
} from './moves';

/**
 * How steeply a preferred walk's candidates weigh less away from the
 * preferred cells: exp(−WEIGHT_FALLOFF · d / σ).
 */
const WEIGHT_FALLOFF = 4;

/** The least a candidate right on another actor weighs (of 1). */
const PERSONAL_SPACE_FLOOR = 0.03;

/** How many times a step is halved when no candidate fits the area. */
const STEP_HALVINGS = 4;

/** How far, in radians, each direction is turned at random either way. */
const DIRECTION_JITTER = 0.1;

/**
 * A walk whose sideways part is below this share of its length is about
 * straight up or down (within some 11.5°): it keeps the facing.
 */
const VERTICAL_WALK_SHARE = 0.2;

/** How many points a new actor's place is picked from. */
const ARRIVAL_TRIES = 16;

/**
 * How near, in DIP, an actor that stays put counts as at its place to stay
 * (Story 4.12): nearer, it does not walk back.
 */
const AT_PLACE_DISTANCE = 0.5;

/** Every cell of the grid: what an actor with no `areas` prefers. */
const ALL_CELLS: readonly number[] = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8]);

/** A rectangle in world coordinates (DIP, origin top left). */
export interface WorldRect extends WorldPoint, WorldSize {}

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

/**
 * The wander area for a placed canvas: its display's work area moved into
 * world coordinates (less the canvas's own `bounds.x` and `bounds.y`) and
 * cut to the canvas; the whole canvas when there is no work area, or none of
 * it is on the canvas.
 */
export function wanderAreaOf(canvas: NonNullable<StageCanvas>): WorldRect {
  const { bounds, workArea } = canvas;
  const whole = { x: 0, y: 0, width: bounds.width, height: bounds.height };
  if (workArea === undefined) {
    return whole;
  }
  const left = Math.max(0, workArea.x - bounds.x);
  const top = Math.max(0, workArea.y - bounds.y);
  const right = Math.min(bounds.width, workArea.x - bounds.x + workArea.width);
  const bottom = Math.min(
    bounds.height,
    workArea.y - bounds.y + workArea.height,
  );
  return right > left && bottom > top
    ? { x: left, y: top, width: right - left, height: bottom - top }
    : whole;
}

type Leg =
  | {
      readonly kind: 'stop';
      readonly at: WorldPoint;
      /**
       * Infinity: it stands until told otherwise (not wandering, on hold,
       * held, or not fitting), or, just put down or turned mid-walk, until
       * the next `step` gives it a stop.
       */
      readonly untilT: number;
    }
  | {
      /**
       * A wandering walk, or (Story 4.12) one that stays put walking
       * straight back to its place to stay: `return`, at
       * MOVE_RETURN_SPEED_DIP_PER_SECOND.
       */
      readonly kind: 'walk' | 'return';
      readonly from: WorldPoint;
      readonly to: WorldPoint;
      readonly startT: number;
      readonly endT: number;
    }
  | MoveLeg;

/**
 * One segment of a move (Story 4.9), from `startT` to `endT`: at `from`
 * plus `offset` × ease(`easing`, how far through), clamped into `range`
 * (a `hold` segment: no offset, not `moving`).
 */
interface MoveLeg {
  readonly kind: 'move';
  /** Asked for by its pack (`move`) or its state's (Story 4.12). */
  readonly source: MoveSource;
  /** The move's key, its segments, and which of them this is. */
  readonly key: string;
  readonly segments: readonly MoveSegment[];
  readonly index: number;
  /** Forward for this segment and the ones after it. */
  readonly direction: MoveDirection;
  readonly from: WorldPoint;
  /** Already × 大小 and turned (planLine); none for a `hold` segment. */
  readonly offset: WorldPoint;
  readonly easing: MoveEasing;
  /** A `line` segment: true; a `hold` one: false. */
  readonly moving: boolean;
  readonly startT: number;
  readonly endT: number;
  /** Where its origin may be: as the segment started, or since changed. */
  readonly range: Range;
}

/** Who started a move: its pack (`stage.move`) or its state (`stateMoves`). */
type MoveSource = 'pack' | 'state';

interface Walker {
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
 * An actor's hitbox with its mirror, from its local origin, × its 大小:
 * the half width either side, the top and bottom edges (y down), its middle
 * and its height.
 */
interface Reach {
  readonly halfWidth: number;
  readonly top: number;
  readonly bottom: number;
  readonly middle: number;
  readonly height: number;
}

function reachOf({ hitbox, scale }: WanderMember): Reach {
  const top = hitbox.y * scale;
  const bottom = (hitbox.y + hitbox.height) * scale;
  return {
    halfWidth: Math.max(hitbox.x + hitbox.width, -hitbox.x) * scale,
    top,
    bottom,
    middle: (top + bottom) / 2,
    height: hitbox.height * scale,
  };
}

/** Null when the hitbox does not fit the area. */
function rangeOf(area: WorldRect, reach: Reach): Range | null {
  const range = {
    minX: area.x + reach.halfWidth,
    maxX: area.x + area.width - reach.halfWidth,
    minY: area.y - reach.top,
    maxY: area.y + area.height - reach.bottom,
  };
  return range.minX <= range.maxX && range.minY <= range.maxY ? range : null;
}

function inside(range: Range, point: WorldPoint): boolean {
  return (
    point.x >= range.minX &&
    point.x <= range.maxX &&
    point.y >= range.minY &&
    point.y <= range.maxY
  );
}

/** Where an actor stands when it does not fit: its hitbox's middle there. */
function centreOf(area: WorldRect, reach: Reach): WorldPoint {
  return {
    x: area.x + area.width / 2,
    y: area.y + area.height / 2 - reach.middle,
  };
}

function cellBox(area: WorldRect, cell: number): WorldRect {
  const width = area.width / 3;
  const height = area.height / 3;
  return {
    x: area.x + (cell % 3) * width,
    y: area.y + Math.floor(cell / 3) * height,
    width,
    height,
  };
}

/** From a point to the nearest point of a cell; 0 inside it. */
function cellDistance(
  area: WorldRect,
  cell: number,
  point: WorldPoint,
): number {
  const box = cellBox(area, cell);
  const dx = Math.max(box.x - point.x, 0, point.x - (box.x + box.width));
  const dy = Math.max(box.y - point.y, 0, point.y - (box.y + box.height));
  return Math.hypot(dx, dy);
}

function preferredCells(member: WanderMember): readonly number[] {
  return member.wander.areas.length === 0 ? ALL_CELLS : member.wander.areas;
}

function positionAt(leg: Leg, t: number): WorldPoint {
  if (leg.kind === 'stop') {
    return leg.at;
  }
  if (leg.kind === 'move') {
    return linePoint(
      leg.from,
      leg.offset,
      leg.easing,
      progressAt(leg.startT, leg.endT, t),
      leg.range,
    );
  }
  if (t >= leg.endT) {
    return leg.to;
  }
  if (t <= leg.startT) {
    return leg.from;
  }
  const share = (t - leg.startT) / (leg.endT - leg.startT);
  return {
    x: leg.from.x + (leg.to.x - leg.from.x) * share,
    y: leg.from.y + (leg.to.y - leg.from.y) * share,
  };
}

function destinationOf(leg: Leg): WorldPoint {
  switch (leg.kind) {
    case 'stop':
      return leg.at;
    case 'walk':
    case 'return':
      return leg.to;
    case 'move':
      return positionAt(leg, leg.endT);
  }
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

function sameRange(a: Range, b: Range): boolean {
  return (
    a.minX === b.minX &&
    a.maxX === b.maxX &&
    a.minY === b.minY &&
    a.maxY === b.maxY
  );
}

/**
 * Segment `index` of a move starting at `from` at `t`, forward being
 * `direction` so far, for an actor of 大小 `scale` in `range`; a `line`
 * turns the walker to face the way it goes (planLine).
 */
function segmentLeg(
  walker: Walker,
  { key, segments }: MoveRequest,
  source: MoveSource,
  index: number,
  direction: MoveDirection,
  from: WorldPoint,
  t: number,
  scale: number,
  range: Range,
): MoveLeg {
  const segment = segments[index] as MoveSegment;
  const base = {
    kind: 'move',
    source,
    key,
    segments,
    index,
    from,
    startT: t,
    endT: t + segmentMs(segment),
    range,
  } as const;
  if (segment.type === 'hold') {
    return {
      ...base,
      direction,
      offset: { x: 0, y: 0 },
      easing: 'linear',
      moving: false,
    };
  }
  const plan = planLine(segment, from, direction, scale, range);
  walker.facing = plan.facing;
  return {
    ...base,
    direction: plan.direction,
    offset: plan.offset,
    easing: segment.easing ?? 'linear',
    moving: true,
  };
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

  /** A new actor's place: in a preferred cell, far from the others. */
  function arrivalPoint(
    member: WanderMember,
    area: WorldRect,
    reach: Reach,
    range: Range,
    others: readonly WorldPoint[],
  ): WorldPoint {
    const cells = preferredCells(member);
    let best: WorldPoint | undefined;
    let bestRoom = -1;
    for (let i = 0; i < ARRIVAL_TRIES; i += 1) {
      const box = cellBox(
        area,
        cells[Math.floor(random() * cells.length)] as number,
      );
      const point = clampInto(range, {
        x: box.x + random() * box.width,
        y: box.y + random() * box.height - reach.middle,
      });
      const room = Math.min(
        ...others.map((other) =>
          Math.hypot(other.x - point.x, other.y - point.y),
        ),
      );
      if (room > bestRoom) {
        best = point;
        bestRoom = room;
      }
      if (others.length === 0) {
        break;
      }
    }
    return best as WorldPoint;
  }

  /** The next point from `from` (the direction wheel), or null: none fits. */
  function nextPoint(
    from: WorldPoint,
    member: WanderMember,
    area: WorldRect,
    reach: Reach,
    range: Range,
    others: readonly WorldPoint[],
  ): WorldPoint | null {
    let length =
      between(WANDER_STEP_HEIGHTS.min, WANDER_STEP_HEIGHTS.max) * reach.height;
    let candidates: WorldPoint[] = [];
    for (let halved = 0; halved <= STEP_HALVINGS; halved += 1) {
      for (let k = 0; k < WANDER_DIRECTIONS; k += 1) {
        const angle =
          (2 * Math.PI * k) / WANDER_DIRECTIONS +
          between(-DIRECTION_JITTER, DIRECTION_JITTER);
        const candidate = {
          x: from.x + length * Math.cos(angle),
          y: from.y + length * Math.sin(angle),
        };
        if (inside(range, candidate)) {
          candidates.push(candidate);
        }
      }
      if (candidates.length > 0) {
        break;
      }
      length /= 2;
    }
    if (candidates.length === 0) {
      return null;
    }
    const preferred = random() < WANDER_PREFERRED_CHANCE;
    const cells = preferredCells(member);
    const sigma = area.height / 6;
    const space = WANDER_PERSONAL_SPACE_HEIGHTS * reach.height;
    const weights = candidates.map((candidate) => {
      let weight = 1;
      if (preferred) {
        const middle = { x: candidate.x, y: candidate.y + reach.middle };
        const distance = Math.min(
          ...cells.map((cell) => cellDistance(area, cell, middle)),
        );
        weight = Math.exp((-WEIGHT_FALLOFF * distance) / sigma);
      }
      for (const other of others) {
        const near =
          Math.hypot(other.x - candidate.x, other.y - candidate.y) / space;
        weight *=
          PERSONAL_SPACE_FLOOR +
          (1 - PERSONAL_SPACE_FLOOR) * (1 - Math.exp(-near * near));
      }
      return weight;
    });
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    if (!(total > 0)) {
      return candidates[Math.floor(random() * candidates.length)] as WorldPoint;
    }
    let pick = random() * total;
    for (const [i, candidate] of candidates.entries()) {
      pick -= weights[i] as number;
      if (pick < 0) {
        return candidate;
      }
    }
    return candidates[candidates.length - 1] as WorldPoint;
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
    const walker = (leg: Leg): Walker => ({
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
    });
    if (range === null) {
      return walker({
        kind: 'stop',
        at: centreOf(area, reach),
        untilT: Infinity,
      });
    }
    const at = arrivalPoint(
      member,
      area,
      reach,
      range,
      othersOf(member.key, t),
    );
    return walker({
      kind: 'stop',
      at,
      untilT: staysPut(member) ? Infinity : t + pauseOf(member),
    });
  }

  /**
   * Starts a move, `source`'s, from `from` at `t` (Story 4.12: at its place
   * to stay, how it faces now is what it turns back to once it walks back;
   * but not when it was only just getting back there, still facing the way
   * it walked).
   */
  function startMove(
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
  function runMove(
    walker: Walker,
    member: WanderMember,
    range: Range,
    t: number,
  ): boolean {
    const { request } = walker;
    walker.request = undefined;
    if (
      (request === null || request === 'stop') &&
      walker.leg.kind === 'move'
    ) {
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
  function keepPlace(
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
  function noteState(walker: Walker, member: WanderMember, t: number): void {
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
  function goBack(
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
        walker.leg = returnLeg(
          walker,
          clampInto(range, here),
          place,
          t,
          member,
        );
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
    // Held or not fitting too: a state changed meanwhile, even if back to
    // what it was, lets its move run again once put down or fitting.
    noteState(walker, member, t);
    if (walker.held) {
      // Held: it stays where it is dragged; only back in if the area shrank.
      const at = positionAt(walker.leg, t);
      if (range === null) {
        walker.leg = {
          kind: 'stop',
          at: centreOf(area, reach),
          untilT: Infinity,
        };
      } else if (!inside(range, at)) {
        walker.leg = {
          kind: 'stop',
          at: clampInto(range, at),
          untilT: Infinity,
        };
      }
      return;
    }
    if (range === null) {
      // Not fitting ends a move too, and one asked for is not run; it
      // stays put afresh wherever it fits again.
      walker.request = undefined;
      walker.place = null;
      walker.leg = {
        kind: 'stop',
        at: centreOf(area, reach),
        untilT: Infinity,
      };
      return;
    }
    const staying = staysPut(member);
    const stateMove = member.stateMove ?? null;
    keepPlace(walker, staying, range, t);
    if (walker.dropped) {
      walker.dropped = false;
      if (stateMove !== null && !walker.stateMoveStopped) {
        walker.stateMoveAfter = t + pauseOf(member);
      }
    }
    // A move comes before going back, staying put and wandering; one just
    // over goes on below as a stop with no end.
    if (runMove(walker, member, range, t)) {
      return;
    }
    if (goBack(walker, member, staying, range, t)) {
      return;
    }
    if (stateMove !== null && !walker.stateMoveStopped) {
      // Its state's move, over and over (put down: a pause first).
      const from = clampInto(range, positionAt(walker.leg, t));
      if (walker.stateMoveAfter !== null && t < walker.stateMoveAfter) {
        walker.leg = { kind: 'stop', at: from, untilT: Infinity };
        return;
      }
      walker.stateMoveAfter = null;
      startMove(walker, stateMove, 'state', from, t, member, range);
      return;
    }
    walker.stateMoveAfter = null;
    const here = positionAt(walker.leg, t);
    if (!inside(range, here) || !inside(range, destinationOf(walker.leg))) {
      // The area or the actor's size changed: back in, and a new point.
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
    const { leg } = walker;
    if (staying) {
      if (leg.kind !== 'stop' || leg.untilT !== Infinity) {
        walker.leg = { kind: 'stop', at: positionAt(leg, t), untilT: Infinity };
      }
      return;
    }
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
