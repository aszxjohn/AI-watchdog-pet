/**
 * overlay/world (Story 4.1): the area the actors wander in, and where in
 * it one actor's local origin may be. Pure.
 *
 * - The wander area (wanderAreaOf) is the canvas display's work area in
 *   world coordinates, or the whole canvas.
 * - An actor's hitbox × 大小 (the `scale` fixed parameter), and that hitbox
 *   mirrored about the local origin (a 1.0 pack's actor facing right is
 *   drawn mirrored), stay wholly inside it: its reach (reachOf) is how far
 *   the two together go from its local origin, and its range (rangeOf,
 *   moves.ts's Range) is where that origin may then be.
 * - One whose hitbox does not fit the area has no range, and stands at the
 *   area's centre (centredIn).
 */
import type { LocalBox } from '../../shared/pack-api';
import type { StageCanvas } from '../../shared/stage-view';
import type { WorldPoint, WorldRect } from './geometry';
import type { Range } from './moves';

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

/**
 * An actor's hitbox with its mirror, from its local origin, × its 大小:
 * the half width either side, the top and bottom edges (y down), its middle
 * and its height.
 */
export interface Reach {
  readonly halfWidth: number;
  readonly top: number;
  readonly bottom: number;
  readonly middle: number;
  readonly height: number;
}

export function reachOf({
  hitbox,
  scale,
}: {
  readonly hitbox: LocalBox;
  readonly scale: number;
}): Reach {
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
export function rangeOf(area: WorldRect, reach: Reach): Range | null {
  const range = {
    minX: area.x + reach.halfWidth,
    maxX: area.x + area.width - reach.halfWidth,
    minY: area.y - reach.top,
    maxY: area.y + area.height - reach.bottom,
  };
  return range.minX <= range.maxX && range.minY <= range.maxY ? range : null;
}

export function inside(range: Range, point: WorldPoint): boolean {
  return (
    point.x >= range.minX &&
    point.x <= range.maxX &&
    point.y >= range.minY &&
    point.y <= range.maxY
  );
}

/** Where an actor stands when it does not fit: its hitbox's middle there. */
export function centredIn(area: WorldRect, reach: Reach): WorldPoint {
  return {
    x: area.x + area.width / 2,
    y: area.y + area.height / 2 - reach.middle,
  };
}

export function sameRange(a: Range, b: Range): boolean {
  return (
    a.minX === b.minX &&
    a.maxX === b.maxX &&
    a.minY === b.minY &&
    a.maxY === b.maxY
  );
}
