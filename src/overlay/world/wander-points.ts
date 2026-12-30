/**
 * overlay/world (Story 4.1): the points a wandering actor picks: where a
 * new one comes on, and where one walks to next. Pure functions, with the
 * random numbers passed in, so they are unit-tested under Node; wander.ts
 * asks them and makes the legs.
 *
 * - The next point is the old "direction wheel": one step
 *   (WANDER_STEP_HEIGHTS of its height, its hitbox height × 大小) in each of
 *   WANDER_DIRECTIONS directions, those that would leave the area dropped;
 *   with chance WANDER_PREFERRED_CHANCE each candidate weighs exp(−4·d/σ),
 *   d the distance from its hitbox's middle to the nearest of its `areas`
 *   (cells of the 3 × 3 grid over the wander area), σ half a cell's
 *   height, else every direction weighs the same. A candidate within about
 *   WANDER_PERSONAL_SPACE_HEIGHTS of its heights of another actor (where it
 *   stands or where it is heading) weighs much less.
 * - A new actor comes on in one of its `areas`, as far from the others as
 *   it can of a few tries.
 */
import {
  WANDER_DIRECTIONS,
  WANDER_PERSONAL_SPACE_HEIGHTS,
  WANDER_PREFERRED_CHANCE,
  WANDER_STEP_HEIGHTS,
} from '../../shared/constants';
import type { StageFixedParams } from '../../shared/stage-view';
import { inside, type Reach } from './area';
import type { WorldPoint, WorldRect } from './geometry';
import { clampInto, type Range } from './moves';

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

/** How many points a new actor's place is picked from. */
const ARRIVAL_TRIES = 16;

/** Every cell of the grid: what an actor with no `areas` prefers. */
const ALL_CELLS: readonly number[] = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8]);

/** What picking a point takes of an actor: the cells it prefers. */
interface PointMember {
  readonly wander: Pick<StageFixedParams['wander'], 'areas'>;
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

function preferredCells(member: PointMember): readonly number[] {
  return member.wander.areas.length === 0 ? ALL_CELLS : member.wander.areas;
}

function between(random: () => number, min: number, max: number): number {
  return min + random() * (max - min);
}

/** A new actor's place: in a preferred cell, far from the others. */
export function arrivalPoint(
  member: PointMember,
  area: WorldRect,
  reach: Reach,
  range: Range,
  others: readonly WorldPoint[],
  random: () => number,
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
export function nextPoint(
  from: WorldPoint,
  member: PointMember,
  area: WorldRect,
  reach: Reach,
  range: Range,
  others: readonly WorldPoint[],
  random: () => number,
): WorldPoint | null {
  let length =
    between(random, WANDER_STEP_HEIGHTS.min, WANDER_STEP_HEIGHTS.max) *
    reach.height;
  let candidates: WorldPoint[] = [];
  for (let halved = 0; halved <= STEP_HALVINGS; halved += 1) {
    for (let k = 0; k < WANDER_DIRECTIONS; k += 1) {
      const angle =
        (2 * Math.PI * k) / WANDER_DIRECTIONS +
        between(random, -DIRECTION_JITTER, DIRECTION_JITTER);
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
