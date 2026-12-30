/**
 * Stands the actors in one row, for the tests that need them somewhere
 * known: buildScene takes its placing and has none of its own. It was the
 * overlay's placing (Story 3.6) until the actors wandered (Story 4.1,
 * world/wander.ts), and src/ has not used it since. The row is near the
 * bottom right of the world (STAGE_ROW_*), in the order given (StageView's
 * `actors`): the first rightmost, each next one to its left, so a new
 * session's actor never moves the ones already there. An actor that
 * leaves moves those after it right; one that takes another's place (a
 * swap of character, Story 3.9) keeps its slot, and moves those after it
 * when its width differs. Pure.
 *
 * An actor takes its `bounds`' width times its 大小 (the `scale` fixed
 * parameter), then STAGE_ROW_GAP to the next. Its position is its local
 * origin (the centre of its feet) in world coordinates (DIP, origin top
 * left): its scaled `bounds` start at the left of its slot, and its feet
 * are STAGE_ROW_BOTTOM_MARGIN above the world's bottom edge (never above
 * the top). The first actor whose slot would start left of the world's
 * left edge does not fit, nor does any after it: they get no position and
 * are not drawn.
 */
import type { WorldPoint, WorldSize } from '../../src/overlay/world/geometry';
import type { LocalBox } from '../../src/shared/pack-api';

/**
 * The row (Story 3.6): one row near the bottom right of the canvas, the
 * first actor rightmost, STAGE_ROW_RIGHT_MARGIN DIP from the world's right
 * edge, their feet STAGE_ROW_BOTTOM_MARGIN DIP above its bottom edge (past
 * a Windows taskbar of 48 DIP or a bottom macOS Dock), each as wide as its
 * `bounds` times its 大小 and STAGE_ROW_GAP DIP from the next. One that
 * does not fit is not drawn.
 */
export const STAGE_ROW_RIGHT_MARGIN = 24;

/** See STAGE_ROW_RIGHT_MARGIN. */
export const STAGE_ROW_BOTTOM_MARGIN = 96;

/** See STAGE_ROW_RIGHT_MARGIN. */
export const STAGE_ROW_GAP = 16;

/** One actor to place: its key, its `bounds` and its 大小. */
export interface RowMember<K> {
  readonly key: K;
  readonly bounds: Pick<LocalBox, 'x' | 'width'>;
  readonly scale: number;
}

/** Each member that fits, by key, at its local origin's world position. */
export function rowLayout<K>(
  world: WorldSize,
  members: readonly RowMember<K>[],
): Map<K, WorldPoint> {
  const placed = new Map<K, WorldPoint>();
  const feet = Math.max(0, world.height - STAGE_ROW_BOTTOM_MARGIN);
  let right = world.width - STAGE_ROW_RIGHT_MARGIN;
  for (const { key, bounds, scale } of members) {
    const left = right - bounds.width * scale;
    if (left < 0) {
      break;
    }
    placed.set(key, { x: left - bounds.x * scale, y: feet });
    right = left - STAGE_ROW_GAP;
  }
  return placed;
}
