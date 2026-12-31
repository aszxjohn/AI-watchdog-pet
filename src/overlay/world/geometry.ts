/**
 * overlay/world (Stories 3.6 and 4.1): the world's coordinates, and where
 * an actor's boxes and points are in them. Pure.
 *
 * - World coordinates are DIP, origin top left, y down. An actor's local
 *   coordinates are base pixels from its local origin (the centre of its
 *   feet); in the world they are × its 大小 (the `scale` fixed parameter).
 * - Mirroring is left to right about the local origin: what the stage does
 *   to a 1.0 pack's actor facing right (hitbox.ts's stageMirrors), and to
 *   every actor's `near` boxes while it faces right.
 */
import type { LocalBox, LocalPoint } from '../../shared/pack-api';

/** A point in world coordinates. */
export interface WorldPoint {
  readonly x: number;
  readonly y: number;
}

/** The world's size, in DIP. */
export interface WorldSize {
  readonly width: number;
  readonly height: number;
}

/** A rectangle in world coordinates (DIP, origin top left). */
export interface WorldRect extends WorldPoint, WorldSize {}

/**
 * Where `box` (in an actor's local coordinates) is in the world: × the
 * actor's `scale`, its local origin at `origin`.
 */
export function worldBoxOf(
  origin: WorldPoint,
  box: LocalBox,
  scale: number,
): WorldRect {
  return {
    x: origin.x + box.x * scale,
    y: origin.y + box.y * scale,
    width: box.width * scale,
    height: box.height * scale,
  };
}

/** `box` mirrored left to right about the local origin. */
export function mirrorBox(box: LocalBox): LocalBox {
  return { ...box, x: -box.x - box.width };
}

/** `point` mirrored left to right about the local origin (never −0). */
export function mirrorPoint(point: LocalPoint): LocalPoint {
  return { ...point, x: 0 - point.x };
}
