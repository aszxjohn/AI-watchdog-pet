/**
 * overlay/world (Stories 4.1, 4.9 and 4.12): a leg, what an actor does from
 * one moment of stage time to another: where it is at a moment of it, and
 * where it ends. Pure, but for segmentLeg turning the walker it is handed
 * (a `line` faces the way it goes).
 *
 * - A stop (`at` until `untilT`), a walk (`from` to `to`, `startT` to
 *   `endT`; a `return` is one straight back to its place to stay,
 *   walker.ts) or a move's segment (moves.ts's arithmetic), in stage time
 *   (world.ts's `t`, ms).
 * - positionAt only reads, so a frame drawn between two ticks gets the
 *   point the walk has reached by then, and stage time standing still
 *   (paused) holds everyone where they are.
 * - A leg ends at the first tick at or after its end, and the next starts
 *   at that tick: wander.ts's `step` alone picks the next leg, once a tick.
 */
import type { Facing, MoveEasing, MoveSegment } from '../../shared/pack-api';
import type { WorldPoint } from './geometry';
import {
  linePoint,
  type MoveDirection,
  type MoveRequest,
  planLine,
  progressAt,
  type Range,
  segmentMs,
} from './moves';

/** What an actor does from one moment to another (see the module comment). */
export type Leg =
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
export interface MoveLeg {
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
export type MoveSource = 'pack' | 'state';

/** Where `leg` has its actor at stage time `t`. */
export function positionAt(leg: Leg, t: number): WorldPoint {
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

/** Where `leg` ends (a move's segment: that segment, not the move). */
export function destinationOf(leg: Leg): WorldPoint {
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

/**
 * Segment `index` of a move starting at `from` at `t`, forward being
 * `direction` so far, for an actor of 大小 `scale` in `range`; a `line`
 * turns the walker to face the way it goes (planLine).
 */
export function segmentLeg(
  walker: { facing: Facing },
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
