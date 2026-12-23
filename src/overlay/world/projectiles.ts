/**
 * overlay/world (Story 4.6): what `stage.fire` fires, in flight, and what
 * it hits: the `hit` events. Pure logic, with the stage time, the actors'
 * hitboxes in world coordinates, whether an image is there and the random
 * numbers passed in, so it is unit-tested under Node; wander-stage.ts
 * works them out, and renderer/projectile-layer.ts draws what is in flight.
 *
 * - Straight on from where it was fired, in the direction worked out then
 *   (directionOf: at its target, else by its angle, else the way its actor
 *   faces), at its speed, in stage time: while that stands still (paused)
 *   so does it. Nothing it was fired by or at changes it later: it flies on
 *   when they leave.
 * - Its speed and range are its manifest projectile's, else the stage's
 *   defaults, × 大小, then held to the range a manifest may name.
 * - `step`, once a tick: its centre's way since the last one (the first
 *   time, since it was fired), as one line, against each hitbox as it is
 *   now, moving evenly meanwhile as its actor's place did since the last
 *   one, so neither one faster than a hitbox is wide nor an actor dashing
 *   passes through the other. (One fired between two `step`s gets the
 *   actors' whole way too: off by less than a tick.) An actor turning round
 *   or changing size on the spot has not moved; nor has one not among the
 *   last one's `bodies` (just come on), or any after `forgetPlaces`. It
 *   hits the first it meets on that way (ties: the first in `bodies`),
 *   edges included, never the actor that fired it, and is gone. One that
 *   has flown its range, or whose centre is more than
 *   PROJECTILE_EXIT_MARGIN out of the canvas, is gone with no event.
 * - Its look: the pack's image, while that is there, else one of the
 *   stage's own GENERIC_OBJECTS, picked when it is fired. Once the image is
 *   not there (asked each `step`, before what it hits) it is generic for
 *   good, so a `hit`'s `projectile` is what is on screen.
 * - At most PROJECTILES_IN_FLIGHT_MAX of one actor: one more is not fired.
 */
import {
  PROJECTILE_EXIT_MARGIN,
  PROJECTILE_RANGE_DEFAULT,
  PROJECTILE_SPEED_DEFAULT,
  PROJECTILES_IN_FLIGHT_MAX,
} from '../../shared/constants';
import {
  type Facing,
  type FrameEvent,
  PROJECTILE_RANGE_MAX,
  PROJECTILE_RANGE_MIN,
  PROJECTILE_SPEED_MAX,
  PROJECTILE_SPEED_MIN,
} from '../../shared/pack-api';
import type { WorldPoint, WorldSize } from './layout';
import type { TargetBody } from './targets';
import type { WorldRect } from './wander';

type HitEvent = Extract<FrameEvent, { type: 'hit' }>;

/** The stage's own objects (renderer/projectile-layer.ts draws them). */
export const GENERIC_OBJECTS = [
  'ball',
  'star',
  'stone',
  'leaf',
  'paper',
] as const;

export type GenericObject = (typeof GENERIC_OBJECTS)[number];

/** A pack's image something is drawn with. */
export interface ProjectileImage {
  readonly packId: string;
  readonly version: string;
  /** The key in the pack's `assets`. */
  readonly asset: string;
  /** The spritesheet frame; undefined for an image. */
  readonly frame: string | undefined;
}

/** What a direction is worked out from, in world coordinates. */
export interface Aim {
  readonly from: WorldPoint;
  /** The point aimed at, if any. */
  readonly target: WorldPoint | undefined;
  /** Degrees on screen, 0 to the right, 90 down, if any. */
  readonly angle: number | undefined;
  /** The way the actor that fires faces. */
  readonly facing: Facing;
}

/** One thing to fire. */
export interface Shot {
  /** The actor that fires it. */
  readonly actorId: string;
  /** Where its centre starts, in world coordinates. */
  readonly from: WorldPoint;
  /** Where to, in radians clockwise from the right (directionOf). */
  readonly direction: number;
  /** That actor's 大小 now. */
  readonly scale: number;
  /** Base pixels a second; undefined: PROJECTILE_SPEED_DEFAULT. */
  readonly speed: number | undefined;
  /** Base pixels; undefined: PROJECTILE_RANGE_DEFAULT. */
  readonly range: number | undefined;
  /** The pack's image, which is there; null: a generic object. */
  readonly image: ProjectileImage | null;
}

/** One thing in flight, to draw. */
export interface FlyingProjectile {
  /** Its own for as long as it flies; never used again. */
  readonly id: number;
  /** Its centre, in world coordinates. */
  readonly x: number;
  readonly y: number;
  /** The way it flies, in radians clockwise from the right. */
  readonly rotation: number;
  /** The 大小 of the actor that fired it, then. */
  readonly scale: number;
  /** What it is drawn with; null: `generic`. */
  readonly image: ProjectileImage | null;
  /** Which of the stage's objects it is without its image. */
  readonly generic: GenericObject;
}

/** A body, and its actor's place (its origin) in world coordinates. */
export interface PlacedBody extends TargetBody {
  readonly at: WorldPoint;
}

export interface Projectiles {
  /**
   * Fires `shot` at stage time `t`; false, and nothing fired, when its
   * actor has PROJECTILES_IN_FLIGHT_MAX in flight already.
   */
  launch(shot: Shot, t: number): boolean;
  /**
   * Once a tick, with its stage time `t`: moves everything on, and answers
   * the `hit` events, in the order fired (see the module comment).
   */
  step(
    t: number,
    canvas: WorldSize,
    bodies: readonly PlacedBody[],
    imageReady: (image: ProjectileImage) => boolean,
  ): HitEvent[];
  /** What is in flight at stage time `t`, in the order fired. */
  flying(t: number): FlyingProjectile[];
  /**
   * Forgets where the actors were: the next `step` takes them for standing
   * still. For when the stage may put them elsewhere at once.
   */
  forgetPlaces(): void;
  /** Takes everything away, with no event, and forgets where actors were. */
  clear(): void;
}

export interface ProjectilesOptions {
  /** A random number in [0, 1); Math.random by default. */
  readonly random?: () => number;
}

/**
 * The direction of `aim`, in radians clockwise from the right: to its
 * target, else its angle, else straight the way its actor faces.
 */
export function directionOf({ from, target, angle, facing }: Aim): number {
  if (target !== undefined) {
    return Math.atan2(target.y - from.y, target.x - from.x);
  }
  if (angle !== undefined) {
    return ((angle % 360) * Math.PI) / 180;
  }
  return facing === 'right' ? 0 : Math.PI;
}

/**
 * How far along the line `from`–`to` (0 to 1) it first meets `rect`, edges
 * included; undefined when it does not, or is not a line (NaN, Infinity).
 */
function entryOf(
  from: WorldPoint,
  to: WorldPoint,
  rect: WorldRect,
): number | undefined {
  let enter = 0;
  let leave = 1;
  for (const [start, delta, low, high] of [
    [from.x, to.x - from.x, rect.x, rect.x + rect.width],
    [from.y, to.y - from.y, rect.y, rect.y + rect.height],
  ] as const) {
    if (delta === 0) {
      if (!(start >= low && start <= high)) {
        return undefined;
      }
      continue;
    }
    const a = (low - start) / delta;
    const b = (high - start) / delta;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter <= leave ? enter : undefined;
}

/** Whether `point` is at most PROJECTILE_EXIT_MARGIN out of `canvas`. */
function isNearCanvas({ x, y }: WorldPoint, canvas: WorldSize): boolean {
  return (
    x >= -PROJECTILE_EXIT_MARGIN &&
    x <= canvas.width + PROJECTILE_EXIT_MARGIN &&
    y >= -PROJECTILE_EXIT_MARGIN &&
    y <= canvas.height + PROJECTILE_EXIT_MARGIN
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** One thing in flight. */
interface Flight {
  readonly id: number;
  readonly actorId: string;
  readonly from: WorldPoint;
  readonly direction: number;
  /** DIP a second, and DIP. */
  readonly speed: number;
  readonly range: number;
  readonly scale: number;
  readonly startT: number;
  readonly generic: GenericObject;
  image: ProjectileImage | null;
  /** Where its centre was at the last `step`, or fired. */
  swept: WorldPoint;
}

/** How far `flight` has flown at stage time `t`, its range at most. */
function flownAt({ speed, range, startT }: Flight, t: number): number {
  return Math.min(range, (speed * Math.max(0, t - startT)) / 1000);
}

/** Where `flight`'s centre is once it has `flown` so far. */
function pointOf({ from, direction }: Flight, flown: number): WorldPoint {
  return {
    x: from.x + Math.cos(direction) * flown,
    y: from.y + Math.sin(direction) * flown,
  };
}

/** A body, and how far its actor's place moved since the last `step`. */
interface MovedBody extends TargetBody {
  readonly moved: WorldPoint;
}

export function createProjectiles({
  random = Math.random,
}: ProjectilesOptions = {}): Projectiles {
  let flights: Flight[] = [];
  let nextId = 1;
  /** Each body's place as of the last `step`. */
  let places: ReadonlyMap<string, WorldPoint> = new Map();

  /**
   * `bodies` with how far each moved since the last `step` (not at all for
   * one not there then), and where they are now kept for the next.
   */
  function movedOf(bodies: readonly PlacedBody[]): MovedBody[] {
    const before = places;
    places = new Map(bodies.map(({ actorId, at }) => [actorId, at]));
    return bodies.map(({ actorId, hitbox, at }) => {
      const from = before.get(actorId) ?? at;
      return { actorId, hitbox, moved: { x: at.x - from.x, y: at.y - from.y } };
    });
  }

  /**
   * The first of `bodies` that `flight` meets on its way to `to`: the way as
   * seen from each body, so with how far that moved added to its start,
   * against the hitbox where it is now.
   */
  function firstMet(
    flight: Flight,
    to: WorldPoint,
    bodies: readonly MovedBody[],
  ): TargetBody | undefined {
    const { swept } = flight;
    let met: TargetBody | undefined;
    let nearest = Infinity;
    for (const body of bodies) {
      if (body.actorId === flight.actorId) {
        continue;
      }
      const start = { x: swept.x + body.moved.x, y: swept.y + body.moved.y };
      const entry = entryOf(start, to, body.hitbox);
      if (entry !== undefined && entry < nearest) {
        met = body;
        nearest = entry;
      }
    }
    return met;
  }

  return {
    launch({ actorId, from, direction, scale, speed, range, image }, t) {
      const inFlight = flights.filter((flight) => flight.actorId === actorId);
      if (inFlight.length >= PROJECTILES_IN_FLIGHT_MAX) {
        return false;
      }
      flights.push({
        id: nextId,
        actorId,
        from,
        direction,
        speed: clamp(
          (speed ?? PROJECTILE_SPEED_DEFAULT) * scale,
          PROJECTILE_SPEED_MIN,
          PROJECTILE_SPEED_MAX,
        ),
        range: clamp(
          (range ?? PROJECTILE_RANGE_DEFAULT) * scale,
          PROJECTILE_RANGE_MIN,
          PROJECTILE_RANGE_MAX,
        ),
        scale,
        startT: t,
        generic:
          GENERIC_OBJECTS[Math.floor(random() * GENERIC_OBJECTS.length)] ??
          GENERIC_OBJECTS[0],
        image,
        swept: from,
      });
      nextId += 1;
      return true;
    },

    step(t, canvas, bodies, imageReady) {
      const hits: HitEvent[] = [];
      const kept: Flight[] = [];
      const moved = movedOf(bodies);
      for (const flight of flights) {
        if (flight.image !== null && !imageReady(flight.image)) {
          flight.image = null;
        }
        const flown = flownAt(flight, t);
        const to = pointOf(flight, flown);
        const met = firstMet(flight, to, moved);
        flight.swept = to;
        if (met !== undefined) {
          hits.push({
            type: 'hit',
            actorId: met.actorId,
            byActorId: flight.actorId,
            projectile: flight.image === null ? 'generic' : 'custom',
          });
        } else if (flown < flight.range && isNearCanvas(to, canvas)) {
          // Kept only while it is known to be in range and near the canvas:
          // one at NaN or Infinity is not.
          kept.push(flight);
        }
      }
      flights = kept;
      return hits;
    },

    flying: (t) =>
      flights.map((flight) => ({
        id: flight.id,
        ...pointOf(flight, flownAt(flight, t)),
        rotation: flight.direction,
        scale: flight.scale,
        image: flight.image,
        generic: flight.generic,
      })),

    forgetPlaces() {
      places = new Map();
    },

    clear() {
      flights = [];
      places = new Map();
    },
  };
}
