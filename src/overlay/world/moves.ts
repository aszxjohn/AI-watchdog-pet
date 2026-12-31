/**
 * overlay/world (Story 4.9): the arithmetic of a move, the segments a
 * character declares in its manifest's `moves` and its pack runs with
 * `stage.move`. Pure functions, so they are unit-tested under Node;
 * walker.ts keeps each actor's move, and legs.ts asks these where it is.
 *
 * - A `line` segment's point at a moment is its start plus its offset ×
 *   ease(its easing, how far through its time it is), clamped into the
 *   actor's range: going past an edge, it runs on at the same speed to the
 *   edge and stays there until the segment's time is up.
 * - Which way is forward: a move starts the way the actor faces, and a
 *   `line`'s `dx` is forward (negative: backwards). When a `line` starts,
 *   planLine looks only at where it ends: out of the range sideways, this
 *   segment and the ones after it go the other way (the facing turns
 *   with it); still out that way too, it goes towards the side with more
 *   room (the clamp then stops it at the edge). `dy` (down) never turns.
 * - Offsets are base pixels × the actor's 大小 (the `scale` fixed
 *   parameter).
 */
import type {
  Facing,
  MoveEasing,
  MoveLineSegment,
  MoveSegment,
} from '../../shared/pack-api';
import type { WorldPoint } from './geometry';

/**
 * Where an actor's local origin may be: its hitbox (mirrored too) wholly
 * inside the wander area (area.ts's rangeOf).
 */
export interface Range {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/** `point` moved to the nearest point in `range`. */
export function clampInto(range: Range, point: WorldPoint): WorldPoint {
  return {
    x: Math.min(Math.max(point.x, range.minX), range.maxX),
    y: Math.min(Math.max(point.y, range.minY), range.maxY),
  };
}

/** A move `stage.move` asked for: its key and its segments. */
export interface MoveRequest {
  readonly key: string;
  readonly segments: readonly MoveSegment[];
}

/** Which way forward is on screen: 1 to the right, −1 to the left. */
export type MoveDirection = 1 | -1;

/** Forward for a move that starts while the actor faces `facing`. */
export function forwardOf(facing: Facing): MoveDirection {
  return facing === 'right' ? 1 : -1;
}

/** The way an actor going forward in `direction` faces. */
export function facingOf(direction: MoveDirection): Facing {
  return direction === 1 ? 'right' : 'left';
}

/** How long `segment` lasts, in milliseconds (stage time). */
export function segmentMs(segment: MoveSegment): number {
  return segment.duration * 1000;
}

/**
 * How far through `startT` to `endT` the moment `t` is: 0 to 1, held to
 * that (1 for a span of no length).
 */
export function progressAt(startT: number, endT: number, t: number): number {
  if (endT <= startT) {
    return 1;
  }
  return Math.min(Math.max((t - startT) / (endT - startT), 0), 1);
}

/**
 * How far along its offset a `line` is at `progress` (0 to 1, held to
 * that), by `easing`: evenly, or a quadratic curve speeding up (`in`),
 * slowing down (`out`) or both (`in-out`). 0 at 0 and 1 at 1 for each.
 */
export function ease(easing: MoveEasing, progress: number): number {
  const p = Math.min(Math.max(progress, 0), 1);
  switch (easing) {
    case 'linear':
      return p;
    case 'in':
      return p * p;
    case 'out':
      return p * (2 - p);
    case 'in-out':
      return p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);
  }
}

/** How a `line` segment goes, as planLine works it out when it starts. */
export interface LinePlan {
  /** Forward for this segment and the ones after it. */
  readonly direction: MoveDirection;
  /** The way the actor faces from this segment on. */
  readonly facing: Facing;
  /** Where it ends up from its start, in world pixels, before clamping. */
  readonly offset: WorldPoint;
}

/**
 * How `segment` goes when it starts at `from`, forward being `direction`
 * so far, for an actor of 大小 `scale` in `range`: as written when its
 * end is in the range sideways; else turned the other way; else, out
 * that way too, towards the side with more room (as written on a tie).
 * Only where it ends counts, not where the move's later segments do.
 */
export function planLine(
  segment: Pick<MoveLineSegment, 'dx' | 'dy'>,
  from: WorldPoint,
  direction: MoveDirection,
  scale: number,
  range: Range,
): LinePlan {
  const forward = segment.dx * scale;
  const fits = (way: MoveDirection) => {
    const x = from.x + way * forward;
    return x >= range.minX && x <= range.maxX;
  };
  let way = direction;
  if (!fits(way)) {
    const turned: MoveDirection = way === 1 ? -1 : 1;
    if (fits(turned)) {
      way = turned;
    } else {
      const roomRight = range.maxX - from.x;
      const roomLeft = from.x - range.minX;
      const goesRight = way * forward > 0;
      const moreRoomAhead = goesRight
        ? roomRight >= roomLeft
        : roomLeft >= roomRight;
      way = moreRoomAhead ? way : turned;
    }
  }
  return {
    direction: way,
    facing: facingOf(way),
    // No −0 for a line with no dx going left.
    offset: {
      x: forward === 0 ? 0 : way * forward,
      y: (segment.dy ?? 0) * scale,
    },
  };
}

/**
 * Where a `line` that started at `from` with `offset` is at `progress`
 * through its time, by `easing`, clamped into `range`.
 */
export function linePoint(
  from: WorldPoint,
  offset: WorldPoint,
  easing: MoveEasing,
  progress: number,
  range: Range,
): WorldPoint {
  const along = ease(easing, progress);
  return clampInto(range, {
    x: from.x + offset.x * along,
    y: from.y + offset.y * along,
  });
}
