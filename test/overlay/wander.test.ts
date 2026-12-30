/**
 * overlay/world (Story 4.1): wandering, tick by tick with seeded random
 * numbers: where actors come on, stop and walk, keep to their preferred
 * cells and to the work area, face, stand still when not wandering or not
 * fitting, and come back in when the area changes; picked up, dragged and
 * put down (Story 4.4); told by their pack to stay put, wander on or turn
 * (Story 4.8); running the moves their pack asks for (Story 4.9), and
 * their state's moves over and over, walking back to where they stay put
 * (Story 4.12); where these meet (the Epic 4 closeout's S1, S3, S4: a new
 * version, a move asked for as the walk back ends, the state changing while
 * held).
 */
import { describe, expect, it } from 'vitest';
import { wanderAreaOf } from '../../src/overlay/world/area';
import type { WanderMember } from '../../src/overlay/world/walker';
import { createWanderer, type Wanderer } from '../../src/overlay/world/wander';
import type { WorldPoint, WorldRect } from '../../src/overlay/world/geometry';
import { ease, type MoveRequest } from '../../src/overlay/world/moves';
import { TICK_MS } from '../../src/overlay/world/world';
import { seededRandom } from '../../src/sandbox/worker-bootstrap';
import {
  MOVE_RETURN_SPEED_DIP_PER_SECOND,
  WANDER_DIRECTIONS,
  WANDER_PAUSE_MS,
  WANDER_SPEED_DIP_PER_SECOND,
  WANDER_STEP_HEIGHTS,
} from '../../src/shared/constants';
import {
  type ActorMotion,
  FIXED_PARAM_DEFAULTS,
  type MoveEasing,
  type MoveSegment,
} from '../../src/shared/pack-api';

/** A 1512 × 982 display with a 33 DIP menu bar and a 75 DIP Dock. */
const AREA: WorldRect = wanderAreaOf({
  displayId: 1,
  bounds: { x: 0, y: 0, width: 1512, height: 982 },
  workArea: { x: 0, y: 33, width: 1512, height: 874 },
  scaleFactor: 2,
  fallback: false,
});

/** Off centre, so its mirror reaches further than it does. */
const HITBOX = { x: -20, y: -110, width: 60, height: 110 };

/** Simulated minutes for the share-of-time cases. */
const MINUTES = 20;

const EPSILON = 1e-6;

function member(
  key: string,
  overrides: Partial<WanderMember['wander']> = {},
  scale = 1,
): WanderMember {
  return {
    key,
    hitbox: HITBOX,
    scale,
    wander: { ...FIXED_PARAM_DEFAULTS.wander, ...overrides },
  };
}

/** The hitbox with its mirror, at `at`. */
function reachBox(at: WorldPoint, { hitbox, scale }: WanderMember): WorldRect {
  const left = Math.min(hitbox.x, -hitbox.x - hitbox.width) * scale;
  const right = Math.max(hitbox.x + hitbox.width, -hitbox.x) * scale;
  return {
    x: at.x + left,
    y: at.y + hitbox.y * scale,
    width: right - left,
    height: hitbox.height * scale,
  };
}

function within(box: WorldRect, area: WorldRect): boolean {
  return (
    box.x >= area.x - EPSILON &&
    box.y >= area.y - EPSILON &&
    box.x + box.width <= area.x + area.width + EPSILON &&
    box.y + box.height <= area.y + area.height + EPSILON
  );
}

/** Which row of the grid over `area` the hitbox's middle is in, 0 to 2. */
function rowOf(at: WorldPoint, one: WanderMember, area: WorldRect): number {
  const box = reachBox(at, one);
  const middle = box.y + box.height / 2;
  return Math.min(2, Math.floor(((middle - area.y) / area.height) * 3));
}

/** The actor ids on stage: those of `members`. */
function everyone(members: readonly WanderMember[]): ReadonlySet<string> {
  return new Set(members.map((one) => one.key));
}

function position(wanderer: Wanderer, key: string, t: number): WorldPoint {
  const at = wanderer.positions(t).get(key);
  expect(at).toBeDefined();
  return at as WorldPoint;
}

/** Ticks `count` times from `from`, calling `each` after each step. */
function run(
  wanderer: Wanderer,
  area: WorldRect,
  members: readonly WanderMember[],
  from: number,
  count: number,
  each: (t: number) => void = () => {},
): number {
  let t = from;
  for (let i = 0; i < count; i += 1) {
    t = from + i * TICK_MS;
    wanderer.step(t, area, members, everyone(members));
    each(t);
  }
  return t;
}

/** Ticks until `until` holds after a step; the tick's time. */
function runUntil(
  wanderer: Wanderer,
  area: WorldRect,
  members: readonly WanderMember[],
  from: number,
  until: (t: number) => boolean,
): number {
  for (let i = 0; i < 100_000; i += 1) {
    const t = from + i * TICK_MS;
    wanderer.step(t, area, members, everyone(members));
    if (until(t)) {
      return t;
    }
  }
  throw new Error('never happened');
}

/**
 * Random numbers by the script: `values` in turn, the last one over and
 * over, and how many were asked for.
 */
function scripted(values: readonly number[]) {
  let calls = 0;
  return {
    random: (): number => {
      calls += 1;
      return values[Math.min(calls, values.length) - 1] as number;
    },
    calls: (): number => calls,
  };
}

/** a1 some way into a walk, at a tick; the wanderer and that tick. */
function walking(seed: string, one: WanderMember = member('a1')) {
  const wanderer = createWanderer({ random: seededRandom(seed) });
  const t = runUntil(
    wanderer,
    AREA,
    [one],
    0,
    (now) =>
      wanderer.motion('a1')?.moving === true &&
      position(wanderer, 'a1', now).x !==
        position(wanderer, 'a1', now + TICK_MS).x,
  );
  return { wanderer, t };
}

/**
 * Ticks from `from` until a1 walks, standing at `there` till then; the time
 * it walks on at.
 */
function walksOnFrom(
  wanderer: Wanderer,
  one: WanderMember,
  from: number,
  there: WorldPoint,
): number {
  const walksAt = runUntil(wanderer, AREA, [one], from, (now) => {
    expect(position(wanderer, 'a1', now)).toEqual(there);
    return wanderer.motion('a1')?.moving === true;
  });
  expect(position(wanderer, 'a1', walksAt + 1e6)).not.toEqual(there);
  return walksAt;
}

/** `walksAt` is a wandering actor's stop (活動量 中) after `from`. */
function expectStopFrom(from: number, walksAt: number): void {
  expect(walksAt - from).toBeGreaterThanOrEqual(WANDER_PAUSE_MS.medium.min);
  expect(walksAt - from).toBeLessThanOrEqual(
    WANDER_PAUSE_MS.medium.max + 2 * TICK_MS,
  );
}

/** a1's point and motion at a tick. */
interface Tick {
  readonly t: number;
  readonly at: WorldPoint;
  readonly motion: ActorMotion;
}

/**
 * From `over` (the tick its move ended, its walk back starting there),
 * ticks until a1 is back at `place` (Story 4.12): in between, on the
 * straight line from where it was, `returning` and `moving`, in no move;
 * back, neither. The tick it is back.
 */
function expectReturn(
  wanderer: Wanderer,
  one: WanderMember,
  over: Tick,
  place: WorldPoint,
  area: WorldRect = AREA,
  each: (t: number) => void = () => {},
): Tick {
  const length = Math.hypot(place.x - over.at.x, place.y - over.at.y);
  expect(length).toBeGreaterThan(1);
  const speed = MOVE_RETURN_SPEED_DIP_PER_SECOND * one.scale;
  const ticks: Tick[] = [];
  runUntil(wanderer, area, [one], over.t + TICK_MS, (t) => {
    const motion = wanderer.motion('a1') as ActorMotion;
    ticks.push({ t, at: position(wanderer, 'a1', t), motion });
    each(t);
    return motion.returning !== true;
  });
  for (const { t, at, motion } of ticks.slice(0, -1)) {
    expect(motion).toEqual({ ...over.motion, returning: true });
    const share = Math.min(((t - over.t) * speed) / 1000 / length, 1);
    expect(at.x).toBeCloseTo(over.at.x + (place.x - over.at.x) * share, 6);
    expect(at.y).toBeCloseTo(over.at.y + (place.y - over.at.y) * share, 6);
  }
  const back = ticks.at(-1) as Tick;
  expect(back.at).toEqual(place);
  expect(back.motion).not.toHaveProperty('returning');
  expect(back.t - over.t).toBeGreaterThanOrEqual(
    (length / speed) * 1000 - EPSILON,
  );
  expect(back.t - over.t).toBeLessThan((length / speed) * 1000 + TICK_MS);
  return back;
}

/** Ticks past any stop: a1 stands at `there` all along, facing `facing`. */
function expectStandsAt(
  wanderer: Wanderer,
  one: WanderMember,
  from: number,
  there: WorldPoint,
  facing: 'left' | 'right',
): number {
  const ticks = 600;
  expect(ticks * TICK_MS).toBeGreaterThan(WANDER_PAUSE_MS.medium.max);
  return run(wanderer, AREA, [one], from, ticks, (now) => {
    expect(position(wanderer, 'a1', now)).toEqual(there);
    expect(wanderer.motion('a1')).toEqual({
      moving: false,
      facing,
      held: false,
    });
  });
}

/** The share of ticks each row holds, over every member. */
function rowShares(
  members: readonly WanderMember[],
  seed: string,
): { shares: number[]; outside: number } {
  const wanderer = createWanderer({ random: seededRandom(seed) });
  const rows = [0, 0, 0];
  let outside = 0;
  run(wanderer, AREA, members, 0, (MINUTES * 60_000) / TICK_MS, (t) => {
    for (const one of members) {
      const at = position(wanderer, one.key, t);
      if (!within(reachBox(at, one), AREA)) {
        outside += 1;
      }
      rows[rowOf(at, one, AREA)] += 1;
    }
  });
  const total = rows.reduce((sum, count) => sum + count, 0);
  return { shares: rows.map((count) => count / total), outside };
}

describe('I/O matrix', () => {
  it('一般遊走: stands 5 to 10 s, walks at medium speed × 大小, stays in the work area and mostly in the bottom row', () => {
    const members = [
      member('a1'),
      member('a2', {}, 1.5),
      member('a3', {}, 0.5),
    ];
    const wanderer = createWanderer({ random: seededRandom('general') });
    const stops: number[] = [];
    const fastest = new Map<string, number>();
    let stoppedSince: number | null = 0;
    let before = new Map<string, WorldPoint>();
    run(wanderer, AREA, members, 0, (MINUTES * 60_000) / TICK_MS, (t) => {
      const moving = wanderer.motion('a1')?.moving;
      if (moving === true && stoppedSince !== null) {
        stops.push(t - stoppedSince);
        stoppedSince = null;
      } else if (moving === false && stoppedSince === null) {
        stoppedSince = t;
      }
      const now = wanderer.positions(t);
      for (const one of members) {
        const was = before.get(one.key);
        const is = now.get(one.key) as WorldPoint;
        if (was !== undefined && wanderer.motion(one.key)?.moving === true) {
          const moved = Math.hypot(is.x - was.x, is.y - was.y);
          fastest.set(one.key, Math.max(fastest.get(one.key) ?? 0, moved));
        }
      }
      before = new Map(now);
    });

    const { min, max } = WANDER_PAUSE_MS.medium;
    expect(stops.length).toBeGreaterThan(20);
    for (const stop of stops) {
      expect(stop).toBeGreaterThanOrEqual(min);
      expect(stop).toBeLessThan(max + TICK_MS + EPSILON);
    }
    for (const one of members) {
      const perTick =
        (WANDER_SPEED_DIP_PER_SECOND.medium * one.scale * TICK_MS) / 1000;
      expect(fastest.get(one.key)).toBeLessThanOrEqual(perTick + EPSILON);
      expect(fastest.get(one.key)).toBeGreaterThan(perTick * 0.99);
    }

    const { shares, outside } = rowShares(members, 'general-share');
    expect(outside).toBe(0);
    expect(shares[2]).toBeGreaterThan(0.5);
  });

  it('不遊走: with enabled false the actor stands where it came on, never moving', () => {
    const members = [member('a1'), member('still', { enabled: false })];
    const wanderer = createWanderer({ random: seededRandom('still') });
    wanderer.step(0, AREA, members, everyone(members));
    const at = position(wanderer, 'still', 0);
    expect(rowOf(at, members[1] as WanderMember, AREA)).toBe(2);
    let a1Moved = false;

    run(wanderer, AREA, members, TICK_MS, 3000, (t) => {
      expect(position(wanderer, 'still', t)).toEqual(at);
      expect(wanderer.motion('still')).toEqual({
        moving: false,
        facing: 'left',
        held: false,
      });
      a1Moved ||= wanderer.motion('a1')?.moving === true;
    });
    // The other actor did wander meanwhile.
    expect(a1Moved).toBe(true);
  });

  it('不遊走: turned off mid-walk, the actor stands where it is', () => {
    const walking = member('a1');
    const wanderer = createWanderer({ random: seededRandom('turned-off') });
    const t = runUntil(
      wanderer,
      AREA,
      [walking],
      0,
      (now) =>
        wanderer.motion('a1')?.moving === true &&
        now > 0 &&
        // Some way into the walk.
        wanderer.positions(now).get('a1')?.x !==
          wanderer.positions(now - TICK_MS).get('a1')?.x,
    );
    const next = t + TICK_MS;
    const there = position(wanderer, 'a1', next);

    run(
      wanderer,
      AREA,
      [member('a1', { enabled: false })],
      next,
      300,
      (now) => {
        expect(position(wanderer, 'a1', now)).toEqual(there);
        expect(wanderer.motion('a1')?.moving).toBe(false);
      },
    );
  });

  it('偏好上排: with areas [0, 1, 2] the actors are mostly in the top row', () => {
    const members = ['a1', 'a2', 'a3'].map((key) =>
      member(key, { areas: [0, 1, 2] }),
    );

    const { shares, outside } = rowShares(members, 'top');

    expect(outside).toBe(0);
    expect(shares[0]).toBeGreaterThan(0.5);
    // Now and then elsewhere.
    expect(shares[0]).toBeLessThan(1);
  });

  it('換螢幕或工作區變小: from the next tick an actor out of the area is back in, heading for a point inside', () => {
    const one = member('a1');
    const wanderer = createWanderer({ random: seededRandom('smaller') });
    // Walking, in the right half.
    const t = runUntil(
      wanderer,
      AREA,
      [one],
      0,
      (now) =>
        wanderer.motion('a1')?.moving === true &&
        position(wanderer, 'a1', now).x > AREA.width / 2,
    );
    // The Dock moves to the right and takes half the screen.
    const smaller: WorldRect = { ...AREA, width: AREA.width / 2 };
    expect(within(reachBox(position(wanderer, 'a1', t), one), smaller)).toBe(
      false,
    );
    const next = t + TICK_MS;
    wanderer.step(next, smaller, [one], everyone([one]));

    expect(within(reachBox(position(wanderer, 'a1', next), one), smaller)).toBe(
      true,
    );
    // Where the walk ends.
    expect(
      within(reachBox(position(wanderer, 'a1', next + 1e9), one), smaller),
    ).toBe(true);
    expect(wanderer.motion('a1')?.moving).toBe(true);
    run(wanderer, smaller, [one], next + TICK_MS, 6000, (now) => {
      expect(
        within(reachBox(position(wanderer, 'a1', now), one), smaller),
      ).toBe(true);
    });
  });

  it('換螢幕或工作區變小: an actor standing in the right half when the area shrinks to the left half is back in it from the next tick, still standing', () => {
    const one = member('a1');
    // The Dock moves to the right and takes half the screen.
    const smaller: WorldRect = { ...AREA, width: AREA.width / 2 };
    const wanderer = createWanderer({
      random: seededRandom('smaller-standing'),
    });
    // Just stopped (a whole stop ahead), out of the smaller area.
    let walked = false;
    const t = runUntil(wanderer, AREA, [one], 0, (now) => {
      const moving = wanderer.motion('a1')?.moving === true;
      const stopped = walked && !moving;
      walked = moving;
      return (
        stopped &&
        !within(reachBox(position(wanderer, 'a1', now), one), smaller)
      );
    });

    const next = t + TICK_MS;
    wanderer.step(next, smaller, [one], everyone([one]));

    expect(within(reachBox(position(wanderer, 'a1', next), one), smaller)).toBe(
      true,
    );
    expect(wanderer.motion('a1')?.moving).toBe(false);
  });

  it('換螢幕或工作區變小: an actor not wandering is back in the smaller area from the next tick, and stands there', () => {
    const one = member('a1', { enabled: false });
    const wanderer = createWanderer({ random: seededRandom('smaller-still') });
    wanderer.step(0, AREA, [one], everyone([one]));
    const at = position(wanderer, 'a1', 0);
    // The half it is not in.
    const half = AREA.width / 2;
    const smaller: WorldRect =
      at.x > AREA.x + half
        ? { ...AREA, width: half }
        : { ...AREA, x: AREA.x + half, width: half };
    expect(within(reachBox(at, one), smaller)).toBe(false);

    wanderer.step(TICK_MS, smaller, [one], everyone([one]));
    const back = position(wanderer, 'a1', TICK_MS);

    expect(within(reachBox(back, one), smaller)).toBe(true);
    run(wanderer, smaller, [one], TICK_MS * 2, 300, (now) => {
      expect(position(wanderer, 'a1', now)).toEqual(back);
      expect(wanderer.motion('a1')?.moving).toBe(false);
    });
  });

  it('範圍放不下角色: an actor whose hitbox does not fit stands at the centre of the area, without an error', () => {
    const one = member('a1');
    const tiny: WorldRect = { x: 100, y: 100, width: 50, height: 60 };
    const wanderer = createWanderer({ random: seededRandom('tiny') });

    run(wanderer, tiny, [one], 0, 600, (t) => {
      const box = reachBox(position(wanderer, 'a1', t), one);
      expect(box.x + box.width / 2).toBeCloseTo(125, 9);
      expect(box.y + box.height / 2).toBeCloseTo(130, 9);
      expect(wanderer.motion('a1')?.moving).toBe(false);
    });

    // Room again: it wanders from there.
    let moved = false;
    run(wanderer, AREA, [one], 600 * TICK_MS, 1000, () => {
      moved ||= wanderer.motion('a1')?.moving === true;
    });
    expect(moved).toBe(true);
  });

  it('暫停: while stage time stands still the actor stays where it is, and walks on from there', () => {
    const one = member('a1');
    const wanderer = createWanderer({ random: seededRandom('paused') });
    const t = runUntil(
      wanderer,
      AREA,
      [one],
      0,
      () => wanderer.motion('a1')?.moving === true,
    );
    const later = t + TICK_MS * 5;
    run(wanderer, AREA, [one], t + TICK_MS, 4);
    const there = position(wanderer, 'a1', later - TICK_MS);

    // Paused: no tick, and frames drawn at the same stage time.
    expect(position(wanderer, 'a1', later - TICK_MS)).toEqual(there);
    wanderer.step(later, AREA, [one], everyone([one]));
    const next = position(wanderer, 'a1', later);
    const perTick = (WANDER_SPEED_DIP_PER_SECOND.medium * TICK_MS) / 1000;
    expect(Math.hypot(next.x - there.x, next.y - there.y)).toBeCloseTo(
      perTick,
      6,
    );
    // A frame between two ticks: halfway.
    const half = position(wanderer, 'a1', later - TICK_MS / 2);
    expect(half.x).toBeCloseTo((there.x + next.x) / 2, 6);
    expect(half.y).toBeCloseTo((there.y + next.y) / 2, 6);
  });

  it('亂數的用法: alone, coming on takes four numbers (which cell, how far across and down it, how long it stands first), setting off the step, each direction’s turn, preferred or not and the pick, arriving one and put down one (how long it stands)', () => {
    const { random, calls } = scripted([
      // Coming on: the middle cell of the nine, a quarter across it and
      // three quarters down; it stands 6 s.
      0.5,
      0.25,
      0.75,
      0.2,
      // Setting off: 2.75 heights, no direction turned, not a preferred
      // walk, the wheel's first direction (straight right).
      0.5,
      ...Array.from({ length: WANDER_DIRECTIONS }, () => 0.5),
      0.9,
      0.01,
      // Arriving, then put down: how long it stands, one number each.
      0.6,
      0.4,
    ]);
    const one = member('a1', { areas: [] });
    const wanderer = createWanderer({ random });
    const pause = WANDER_PAUSE_MS.medium;
    const step =
      ((WANDER_STEP_HEIGHTS.min + WANDER_STEP_HEIGHTS.max) / 2) * HITBOX.height;
    const walkMs = (step / WANDER_SPEED_DIP_PER_SECOND.medium) * 1000;

    wanderer.step(0, AREA, [one], everyone([one]));
    expect(calls()).toBe(4);
    const cameOn = position(wanderer, 'a1', 0);
    expect(cameOn.x).toBeCloseTo(AREA.x + (1.25 * AREA.width) / 3, 6);
    // Its hitbox's middle, 55 above its origin, is what lands in the cell.
    expect(cameOn.y).toBeCloseTo(AREA.y + (1.75 * AREA.height) / 3 + 55, 6);

    const standsUntil = pause.min + 0.2 * (pause.max - pause.min);
    const setOff = runUntil(wanderer, AREA, [one], TICK_MS, () => calls() > 4);
    expect(setOff).toBeGreaterThanOrEqual(standsUntil);
    expect(setOff - TICK_MS).toBeLessThan(standsUntil);
    const afterSetOff = 4 + 1 + WANDER_DIRECTIONS + 1 + 1;
    expect(calls()).toBe(afterSetOff);
    expect(wanderer.motion('a1')).toEqual({
      moving: true,
      facing: 'right',
      held: false,
    });

    const arrived = runUntil(
      wanderer,
      AREA,
      [one],
      setOff + TICK_MS,
      () => calls() > afterSetOff,
    );
    expect(arrived).toBeGreaterThanOrEqual(setOff + walkMs);
    expect(arrived - TICK_MS).toBeLessThan(setOff + walkMs);
    expect(calls()).toBe(afterSetOff + 1);
    expect(position(wanderer, 'a1', arrived)).toEqual({
      x: cameOn.x + step,
      y: cameOn.y,
    });

    wanderer.grab('a1', arrived);
    wanderer.drop('a1');
    wanderer.step(arrived + TICK_MS, AREA, [one], everyone([one]));
    expect(calls()).toBe(afterSetOff + 2);
  });
});

// Story 4.4: picked up with the mouse (grab.ts drives these).
describe('I/O matrix', () => {
  it('捏起來: grab between two ticks stops a walking actor where it is then; held, it stands there tick after tick, not moving, its facing kept', () => {
    const one = member('a1');
    const { wanderer, t } = walking('grab');
    const facing = wanderer.motion('a1')?.facing;
    const at = t + TICK_MS / 2;
    const there = position(wanderer, 'a1', at);

    expect(wanderer.grab('a1', at)).toBe(true);

    expect(position(wanderer, 'a1', at + 1e6)).toEqual(there);
    expect(wanderer.motion('a1')).toEqual({
      moving: false,
      facing,
      held: true,
    });
    // Past any stop: it would have walked on, were it not held.
    run(wanderer, AREA, [one], t + TICK_MS, 600, (now) => {
      expect(position(wanderer, 'a1', now)).toEqual(there);
      expect(wanderer.motion('a1')).toEqual({
        moving: false,
        facing,
        held: true,
      });
    });
    expect(600 * TICK_MS).toBeGreaterThan(WANDER_PAUSE_MS.medium.max);
    // Held already, or not on stage: nothing.
    expect(wanderer.grab('a1', at)).toBe(false);
    expect(wanderer.grab('nobody', at)).toBe(false);
  });

  it('拖到邊界: dragTo moves the held actor at once, to the point inside the area, and past the area only to its edge (the hitbox, mirrored too, wholly inside); one not held is not moved', () => {
    const one = member('a1');
    const { wanderer, t } = walking('drag');
    wanderer.grab('a1', t);
    const inArea = { x: AREA.x + 400, y: AREA.y + 500 };

    wanderer.dragTo('a1', inArea);
    expect(position(wanderer, 'a1', t)).toEqual(inArea);

    // Far past the bottom left corner.
    wanderer.dragTo('a1', { x: -5000, y: 5000 });
    const edge = position(wanderer, 'a1', t);
    const box = reachBox(edge, one);
    expect(within(box, AREA)).toBe(true);
    expect(box.x).toBeCloseTo(AREA.x, 6);
    expect(box.y + box.height).toBeCloseTo(AREA.y + AREA.height, 6);

    // Past the top right corner.
    wanderer.dragTo('a1', { x: 5000, y: -5000 });
    const other = reachBox(position(wanderer, 'a1', t), one);
    expect(other.x + other.width).toBeCloseTo(AREA.x + AREA.width, 6);
    expect(other.y).toBeCloseTo(AREA.y, 6);

    // Put down, it is no longer dragged.
    wanderer.drop('a1');
    const dropped = position(wanderer, 'a1', t);
    wanderer.dragTo('a1', inArea);
    expect(position(wanderer, 'a1', t)).toEqual(dropped);
  });

  it('放開: drop leaves the actor where it is; from the next tick it stands a while, then walks on from there', () => {
    const one = member('a1');
    const { wanderer, t } = walking('drop');
    wanderer.grab('a1', t);
    const there = { x: AREA.x + 300, y: AREA.y + 400 };
    wanderer.dragTo('a1', there);
    run(wanderer, AREA, [one], t + TICK_MS, 30);
    const droppedAt = t + 30 * TICK_MS;

    wanderer.drop('a1');
    expect(wanderer.motion('a1')?.held).toBe(false);
    expect(wanderer.motion('a1')?.moving).toBe(false);
    const walksAt = runUntil(
      wanderer,
      AREA,
      [one],
      droppedAt + TICK_MS,
      (now) => {
        if (wanderer.motion('a1')?.moving !== true) {
          expect(position(wanderer, 'a1', now)).toEqual(there);
        }
        return wanderer.motion('a1')?.moving === true;
      },
    );

    // A stop as long as a wandering actor's, then on from where it was put.
    expect(walksAt - droppedAt).toBeGreaterThanOrEqual(
      WANDER_PAUSE_MS.medium.min,
    );
    expect(walksAt - droppedAt).toBeLessThanOrEqual(
      WANDER_PAUSE_MS.medium.max + 2 * TICK_MS,
    );
    expect(position(wanderer, 'a1', walksAt)).toEqual(there);
    expect(position(wanderer, 'a1', walksAt + 1e6)).not.toEqual(there);
  });

  it('放開: one not wandering stays where it was put down', () => {
    const still = member('a1', { enabled: false });
    const wanderer = createWanderer({ random: seededRandom('drop-still') });
    wanderer.step(0, AREA, [still], everyone([still]));
    expect(wanderer.grab('a1', 0)).toBe(true);
    const there = { x: AREA.x + 300, y: AREA.y + 400 };
    wanderer.dragTo('a1', there);
    wanderer.drop('a1');

    run(wanderer, AREA, [still], TICK_MS, 3000, (now) => {
      expect(position(wanderer, 'a1', now)).toEqual(there);
      expect(wanderer.motion('a1')).toEqual({
        moving: false,
        facing: 'left',
        held: false,
      });
    });
  });

  it('換螢幕或工作區變小: a held actor out of the smaller area is back in it from the next tick, still held, and dragged within it', () => {
    const one = member('a1');
    const wanderer = createWanderer({ random: seededRandom('held-smaller') });
    wanderer.step(0, AREA, [one], everyone([one]));
    wanderer.grab('a1', 0);
    wanderer.dragTo('a1', { x: AREA.x + AREA.width - 100, y: AREA.y + 500 });
    const smaller: WorldRect = { ...AREA, width: AREA.width / 2 };
    expect(within(reachBox(position(wanderer, 'a1', 0), one), smaller)).toBe(
      false,
    );

    wanderer.step(TICK_MS, smaller, [one], everyone([one]));

    expect(
      within(reachBox(position(wanderer, 'a1', TICK_MS), one), smaller),
    ).toBe(true);
    expect(wanderer.motion('a1')?.held).toBe(true);
    wanderer.dragTo('a1', { x: AREA.x + AREA.width, y: AREA.y + 500 });
    expect(
      within(reachBox(position(wanderer, 'a1', TICK_MS), one), smaller),
    ).toBe(true);
  });
});

// Story 4.8: told by its pack (wander-stage.ts's onCall and onSandboxGone).
describe('I/O matrix', () => {
  const one = member('a1');
  const off = member('a1', { enabled: false });

  /** A walk that faces `facing`, some way into it. */
  function walkingTo(facing: 'left' | 'right') {
    for (let i = 0; i < 50; i += 1) {
      const found = walking(`${facing}-${i}`);
      if (found.wanderer.motion('a1')?.facing === facing) {
        return found;
      }
    }
    throw new Error(`no walk to the ${facing}`);
  }

  /** a1 just come on at tick 0, standing and facing left. */
  function standing(seed: string, as: WanderMember = one) {
    const wanderer = createWanderer({ random: seededRandom(seed) });
    wanderer.step(0, AREA, [as], everyone([as]));
    return { wanderer, there: position(wanderer, 'a1', 0) };
  }

  it('走到一半停下: hold(true) stops a walking actor where it is at the next tick, and it stands there', () => {
    const { wanderer, t } = walking('hold');
    const facing = wanderer.motion('a1')?.facing as 'left' | 'right';

    wanderer.hold('a1', true);

    const next = t + TICK_MS;
    const there = position(wanderer, 'a1', next);
    expect(there).not.toEqual(position(wanderer, 'a1', t));
    expectStandsAt(wanderer, one, next, there, facing);
  });

  it('恢復: hold(false) lets it stand a while, then walk on from where it stood', () => {
    const { wanderer, there } = standing('resume');
    wanderer.hold('a1', true);
    const last = expectStandsAt(wanderer, one, TICK_MS, there, 'left');

    wanderer.hold('a1', false);

    expectStopFrom(last, walksOnFrom(wanderer, one, last + TICK_MS, there));
  });

  it('重複呼叫: hold(true) at every tick keeps it standing; hold(false) at every tick, on hold before or never, does not start its stop again', () => {
    const { wanderer, there } = standing('again');
    let last = 0;
    for (let i = 1; i <= 600; i += 1) {
      last = i * TICK_MS;
      wanderer.hold('a1', true);
      wanderer.step(last, AREA, [one], everyone([one]));
      expect(position(wanderer, 'a1', last)).toEqual(there);
    }
    const untilWalks = (
      each: Wanderer,
      from: number,
      before: () => void,
    ): number =>
      runUntil(each, AREA, [one], from, () => {
        before();
        return each.motion('a1')?.moving === true;
      });

    wanderer.hold('a1', false);
    const walksAt = untilWalks(wanderer, last + TICK_MS, () => {
      wanderer.hold('a1', false);
    });
    expectStopFrom(last, walksAt);

    const asked = standing('never').wanderer;
    const left = standing('never').wanderer;
    expect(
      untilWalks(asked, TICK_MS, () => {
        asked.hold('a1', false);
      }),
    ).toBe(untilWalks(left, TICK_MS, () => {}));
  });

  it('轉向: face turns a standing actor at once, on hold too, where it is', () => {
    const { wanderer, there } = standing('turn');

    wanderer.face('a1', 'right', TICK_MS / 2);
    expect(wanderer.motion('a1')?.facing).toBe('right');
    expect(position(wanderer, 'a1', TICK_MS / 2)).toEqual(there);

    wanderer.hold('a1', true);
    wanderer.step(TICK_MS, AREA, [one], everyone([one]));
    wanderer.face('a1', 'left', TICK_MS);
    expect(wanderer.motion('a1')?.facing).toBe('left');
    wanderer.face('a1', 'right', TICK_MS);
    expectStandsAt(wanderer, one, TICK_MS * 2, there, 'right');
  });

  it('轉向: a standing actor turned at every tick starts walking at the same tick as one never turned', () => {
    const asked = standing('look-around').wanderer;
    const left = standing('look-around').wanderer;
    let side: 'left' | 'right' = 'left';
    const turnedWalksAt = runUntil(asked, AREA, [one], TICK_MS, (now) => {
      // Before turning it: turned once it walks, it would stop.
      if (asked.motion('a1')?.moving === true) {
        return true;
      }
      side = side === 'left' ? 'right' : 'left';
      asked.face('a1', side, now);
      expect(asked.motion('a1')?.facing).toBe(side);
      return false;
    });

    expect(turnedWalksAt).toBe(
      runUntil(
        left,
        AREA,
        [one],
        TICK_MS,
        () => left.motion('a1')?.moving === true,
      ),
    );
  });

  it('走路中轉向: face to the other side stops a walking actor where it is then, turned; it stands a while, then walks on from there', () => {
    const { wanderer, t } = walkingTo('left');
    const at = t + TICK_MS / 2;
    const there = position(wanderer, 'a1', at);

    wanderer.face('a1', 'right', at);

    expect(position(wanderer, 'a1', at + 1e6)).toEqual(there);
    expect(wanderer.motion('a1')).toEqual({
      moving: false,
      facing: 'right',
      held: false,
    });
    wanderer.step(t + TICK_MS, AREA, [one], everyone([one]));
    expect(wanderer.motion('a1')?.facing).toBe('right');
    expectStopFrom(t, walksOnFrom(wanderer, one, t + TICK_MS * 2, there));
  });

  it('走路中同方向: face to the side it walks to changes nothing', () => {
    const { wanderer, t } = walkingTo('left');
    const next = t + TICK_MS;
    const ahead = position(wanderer, 'a1', next);

    wanderer.face('a1', 'left', t);
    wanderer.step(next, AREA, [one], everyone([one]));

    expect(wanderer.motion('a1')).toEqual({
      moving: true,
      facing: 'left',
      held: false,
    });
    expect(position(wanderer, 'a1', next)).toEqual(ahead);
    expect(ahead).not.toEqual(position(wanderer, 'a1', t));
  });

  it('使用者設不遊走: with enabled false, hold(false) and face do nothing, nor later once wandering is on again', () => {
    const { wanderer, there } = standing('off', off);

    wanderer.hold('a1', false);
    wanderer.face('a1', 'right', 0);

    const last = expectStandsAt(wanderer, off, TICK_MS, there, 'left');
    wanderer.step(last + TICK_MS, AREA, [one], everyone([one]));
    expect(wanderer.motion('a1')?.facing).toBe('left');
  });

  it('使用者設不遊走: turned off while on stage, face does nothing from the next tick', () => {
    const { wanderer } = standing('switched-off');
    wanderer.step(TICK_MS, AREA, [off], everyone([off]));

    wanderer.face('a1', 'right', TICK_MS);

    expect(wanderer.motion('a1')?.facing).toBe('left');
  });

  it('重新打開遊走: turned on while on stage, face turns it from the next tick', () => {
    const { wanderer } = standing('switched-on', off);
    wanderer.step(TICK_MS, AREA, [one], everyone([one]));

    wanderer.face('a1', 'right', TICK_MS);

    expect(wanderer.motion('a1')?.facing).toBe('right');
  });

  it('重新打開遊走: the last hold asked for while it was off counts: true keeps it standing, false lets it wander', () => {
    const held = standing('on-again-true', off);
    held.wanderer.hold('a1', false);
    held.wanderer.hold('a1', true);
    run(held.wanderer, AREA, [off], TICK_MS, 10);
    expectStandsAt(held.wanderer, one, TICK_MS * 11, held.there, 'left');

    const freed = standing('on-again-false');
    freed.wanderer.hold('a1', true);
    run(freed.wanderer, AREA, [one], TICK_MS, 10);
    const last = run(freed.wanderer, AREA, [off], TICK_MS * 11, 10);
    freed.wanderer.hold('a1', false);
    expectStopFrom(
      last,
      walksOnFrom(freed.wanderer, one, last + TICK_MS, freed.there),
    );
  });

  it('被捏著: hold(false) and face do nothing to an actor held by the user: still dragged, its facing kept', () => {
    const { wanderer } = standing('held');
    wanderer.grab('a1', 0);

    wanderer.hold('a1', false);
    wanderer.face('a1', 'right', 0);
    wanderer.step(TICK_MS, AREA, [one], everyone([one]));
    const there = { x: AREA.x + 400, y: AREA.y + 500 };
    wanderer.dragTo('a1', there);

    expect(position(wanderer, 'a1', TICK_MS)).toEqual(there);
    expect(wanderer.motion('a1')).toEqual({
      moving: false,
      facing: 'left',
      held: true,
    });
  });

  it('停住的被捏走: an actor on hold put down elsewhere stays there', () => {
    const { wanderer } = standing('carried');
    wanderer.hold('a1', true);
    run(wanderer, AREA, [one], TICK_MS, 10);
    wanderer.grab('a1', TICK_MS * 10);
    const there = { x: AREA.x + 400, y: AREA.y + 500 };
    wanderer.dragTo('a1', there);
    run(wanderer, AREA, [one], TICK_MS * 11, 10);

    wanderer.drop('a1');

    expectStandsAt(wanderer, one, TICK_MS * 21, there, 'left');
  });

  it('捏著時解除: on hold no longer while held, it stands a while where it is put down, then walks on from there', () => {
    const { wanderer } = standing('freed-held');
    wanderer.hold('a1', true);
    run(wanderer, AREA, [one], TICK_MS, 10);
    wanderer.grab('a1', TICK_MS * 10);
    const there = { x: AREA.x + 400, y: AREA.y + 500 };
    wanderer.dragTo('a1', there);
    wanderer.hold('a1', false);
    const last = run(wanderer, AREA, [one], TICK_MS * 11, 600);

    wanderer.drop('a1');

    expectStopFrom(last, walksOnFrom(wanderer, one, last + TICK_MS, there));
  });
});

describe('I/O matrix', () => {
  const one = member('a1');

  /** Where a1's origin may be in AREA: its hitbox, mirrored too, inside. */
  const RANGE = { minX: 40, maxX: 1472, minY: 143, maxY: 907 };

  /** Stands 0.3 s, then dashes 300 forward over 1 s, speeding up. */
  const DASH: MoveRequest = {
    key: 'dash',
    segments: [
      { type: 'hold', duration: 0.3 },
      { type: 'line', dx: 300, duration: 1, easing: 'in' },
    ],
  };

  /** One `line` segment, `dx` forward and `dy` down over 0.4 s. */
  function line(dx: number, dy: number, easing?: MoveEasing): MoveRequest {
    return {
      key: 'line',
      segments: [
        {
          type: 'line',
          dx,
          dy,
          duration: 0.4,
          ...(easing === undefined ? {} : { easing }),
        },
      ],
    };
  }

  /** Records a1's point and motion at each tick into `ticks`. */
  function recorder(wanderer: Wanderer, ticks: Tick[]): (t: number) => void {
    return (t) => {
      ticks.push({
        t,
        at: position(wanderer, 'a1', t),
        motion: wanderer.motion('a1') as ActorMotion,
      });
    };
  }

  /**
   * Asks a1 for `request`, then ticks from `from` until its move is over
   * (that tick included), calling `each` after each tick's record.
   */
  function runMove(
    wanderer: Wanderer,
    request: MoveRequest,
    from: number,
    as: WanderMember = one,
    each: (t: number) => void = () => {},
  ): Tick[] {
    const ticks: Tick[] = [];
    const record = recorder(wanderer, ticks);
    wanderer.move('a1', request);
    runUntil(wanderer, AREA, [as], from, (t) => {
      record(t);
      each(t);
      return ticks.at(-1)?.motion.move === undefined;
    });
    return ticks;
  }

  /**
   * a1 on hold (so it stays put), put down at `at` and turned to `facing`
   * at tick 0, in `area`; it stands there from tick 1, whose time is
   * returned.
   */
  function standingAt(
    at: WorldPoint,
    facing: 'left' | 'right',
    area: WorldRect = AREA,
  ) {
    const wanderer = createWanderer({ random: seededRandom('moves') });
    wanderer.hold('a1', true);
    wanderer.step(0, area, [one], everyone([one]));
    wanderer.grab('a1', 0);
    wanderer.dragTo('a1', at);
    wanderer.drop('a1');
    wanderer.face('a1', facing, 0);
    wanderer.step(TICK_MS, area, [one], everyone([one]));
    expect(position(wanderer, 'a1', TICK_MS)).toEqual(at);
    expect(wanderer.motion('a1')?.facing).toBe(facing);
    return { wanderer, t: TICK_MS };
  }

  /**
   * The move ran segment by segment: each from the first tick at or after
   * the one before's end (the first from the first tick), `move`, `step`
   * and `progress` by stage time, `moving` in a `line` only; over at the
   * first tick at or after the last one's end, its fields gone then.
   */
  function expectTiming(
    ticks: readonly Tick[],
    { key, segments }: MoveRequest,
  ): void {
    const starts = [(ticks[0] as Tick).t];
    const lengthOf = (index: number) =>
      (segments[index] as MoveSegment).duration * 1000;
    const endOf = (index: number) =>
      (starts[index] as number) + lengthOf(index);
    for (const [i, { t, motion }] of ticks.entries()) {
      const index = starts.length - 1;
      const due = t >= endOf(index) && t - TICK_MS < endOf(index);
      if (motion.move === undefined) {
        expect(i).toBe(ticks.length - 1);
        expect(index).toBe(segments.length - 1);
        expect(due).toBe(true);
        expect(motion).not.toHaveProperty('step');
        expect(motion).not.toHaveProperty('progress');
        continue;
      }
      expect(motion.move).toBe(key);
      if (motion.step === index) {
        expect(t).toBeLessThan(endOf(index));
      } else {
        expect(motion.step).toBe(index + 1);
        expect(due).toBe(true);
        starts.push(t);
      }
      const now = starts.length - 1;
      expect(motion.progress).toBeCloseTo(
        (t - (starts[now] as number)) / lengthOf(now),
        9,
      );
      expect(motion.moving).toBe(
        (segments[now] as MoveSegment).type === 'line',
      );
    }
  }

  it('包觸發: a walking actor stops where it is at the next tick and runs the move from there; over, it stands a while, then walks on from where it got to', () => {
    const { wanderer, t } = walking('move');
    const facing = wanderer.motion('a1')?.facing;
    const next = t + TICK_MS;
    const start = position(wanderer, 'a1', next);

    const ticks = runMove(wanderer, DASH, next);

    expect(ticks[0]).toEqual({
      t: next,
      at: start,
      motion: {
        moving: false,
        facing,
        held: false,
        move: 'dash',
        step: 0,
        progress: 0,
      },
    });
    expectTiming(ticks, DASH);
    const dashing = ticks.find((tick) => tick.motion.step === 1) as Tick;
    const way = dashing.motion.facing === 'right' ? 1 : -1;
    for (const { at, motion } of ticks) {
      const along =
        motion.move === undefined
          ? 1
          : motion.step === 0
            ? 0
            : ease('in', motion.progress as number);
      expect(at.x).toBeCloseTo(start.x + way * 300 * along, 9);
      expect(at.y).toBe(start.y);
    }
    const over = ticks.at(-1) as Tick;
    expect(over.motion).toEqual({
      moving: false,
      facing: dashing.motion.facing,
      held: false,
    });
    expectStopFrom(
      over.t,
      walksOnFrom(wanderer, one, over.t + TICK_MS, over.at),
    );
  });

  it('停頓段: in a hold segment the actor stays where it is, not moving, step and progress going on', () => {
    const { wanderer, t } = standingAt({ x: 600, y: 500 }, 'left');

    const ticks = runMove(wanderer, DASH, t + TICK_MS);

    expectTiming(ticks, DASH);
    const holding = ticks.filter((tick) => tick.motion.step === 0);
    expect(holding.length).toBeGreaterThan(5);
    for (const { at, motion } of holding) {
      expect(at).toEqual({ x: 600, y: 500 });
      expect(motion.moving).toBe(false);
    }
    expect((holding.at(-1) as Tick).motion.progress).toBeGreaterThan(0.8);
    expect((ticks.at(-1) as Tick).at).toEqual({ x: 300, y: 500 });
  });

  it.each([
    ['linear', 'linear', 0.5],
    ['linear when not given', undefined, 0.5],
    ['in', 'in', 0.25],
    ['out', 'out', 0.75],
    ['in-out', 'in-out', 0.5],
  ] as const)(
    '加減速: %s: at each tick its start plus its offset × the curve, the same end',
    (_name, easing, half) => {
      const { wanderer, t } = standingAt({ x: 600, y: 500 }, 'right');
      const request = line(300, -60, easing);

      const ticks = runMove(wanderer, request, t + TICK_MS);

      expectTiming(ticks, request);
      for (const { at, motion } of ticks.slice(0, -1)) {
        const along = ease(easing ?? 'linear', motion.progress as number);
        expect(at.x).toBeCloseTo(600 + 300 * along, 9);
        expect(at.y).toBeCloseTo(500 - 60 * along, 9);
      }
      const halfway = ticks.find(
        ({ motion }) => Math.abs((motion.progress ?? 0) - 0.5) < 1e-9,
      ) as Tick;
      expect(halfway.at.x).toBeCloseTo(600 + 300 * half, 9);
      const over = ticks.at(-1) as Tick;
      expect(over.at.x).toBeCloseTo(900, 9);
      expect(over.at.y).toBeCloseTo(440, 9);
    },
  );

  it('重複觸發: asked again mid-run, the same move starts over from where the actor is then, and another one too', () => {
    const { wanderer, t } = standingAt({ x: 600, y: 500 }, 'right');
    wanderer.move('a1', DASH);
    let last = run(wanderer, AREA, [one], t + TICK_MS, 15);
    expect(wanderer.motion('a1')?.step).toBe(1);
    let next = last + TICK_MS;
    let there = position(wanderer, 'a1', next);
    expect(there.x).toBeGreaterThan(600);

    const again = runMove(wanderer, DASH, next);

    expect(again[0]?.at).toEqual(there);
    expectTiming(again, DASH);
    expect((again.at(-1) as Tick).at.x).toBeCloseTo(there.x + 300, 9);

    wanderer.move('a1', DASH);
    last = run(wanderer, AREA, [one], (again.at(-1) as Tick).t + TICK_MS, 15);
    next = last + TICK_MS;
    there = position(wanderer, 'a1', next);
    const hop: MoveRequest = {
      key: 'hop',
      segments: [{ type: 'hold', duration: 0.2 }],
    };
    const other = runMove(wanderer, hop, next);
    // On hold, the second dash went from its walk back (Story 4.12), to
    // the left: it faces that way.
    expect(other[0]?.motion).toEqual({
      moving: false,
      facing: 'left',
      held: false,
      move: 'hop',
      step: 0,
      progress: 0,
    });
    expectTiming(other, hop);
    for (const { at } of other) {
      expect(at).toEqual(there);
    }
  });

  it('停止: move(null) ends a move where the actor is at the next tick, as one over (a stop, then on from there); with no move it changes nothing', () => {
    const { wanderer, t } = walking('move-stop');
    wanderer.move('a1', DASH);
    const last = run(wanderer, AREA, [one], t + TICK_MS, 15);
    expect(wanderer.motion('a1')?.step).toBe(1);
    const facing = wanderer.motion('a1')?.facing;
    const next = last + TICK_MS;
    const there = position(wanderer, 'a1', next);

    wanderer.move('a1', null);
    wanderer.step(next, AREA, [one], everyone([one]));

    expect(position(wanderer, 'a1', next)).toEqual(there);
    expect(wanderer.motion('a1')).toEqual({
      moving: false,
      facing,
      held: false,
    });
    expectStopFrom(next, walksOnFrom(wanderer, one, next + TICK_MS, there));

    const standing = () => {
      const each = createWanderer({ random: seededRandom('no-move') });
      each.step(0, AREA, [one], everyone([one]));
      return each;
    };
    const asked = standing();
    const left = standing();
    const walksAt = (each: Wanderer, before: () => void) =>
      runUntil(each, AREA, [one], TICK_MS, () => {
        before();
        return each.motion('a1')?.moving === true;
      });
    expect(
      walksAt(asked, () => {
        asked.move('a1', null);
      }),
    ).toBe(walksAt(left, () => {}));
  });

  it.each([
    ['不遊走', member('a1', { enabled: false }), false],
    ['包請停下, at 大小 2', member('a1', {}, 2), true],
  ])(
    '停留回位: %s: the move runs; over, the actor walks straight back to where it stood at the return speed × 大小, returning, facing that way; there it faces as before and stands',
    (_name, as, onHold) => {
      const wanderer = createWanderer({ random: seededRandom('stays') });
      wanderer.hold('a1', onHold);
      wanderer.step(0, AREA, [as], everyone([as]));
      const there = position(wanderer, 'a1', 0);
      expect(wanderer.motion('a1')?.facing).toBe('left');
      const request = line(100, -50);

      const ticks = runMove(wanderer, request, TICK_MS, as);

      expectTiming(ticks, request);
      const over = ticks.at(-1) as Tick;
      // Facing left, 100 forward is 100 to the left (× 大小).
      const away = { x: there.x - 100 * as.scale, y: there.y - 50 * as.scale };
      expect(over.at.x).toBeCloseTo(away.x, 9);
      expect(over.at.y).toBeCloseTo(away.y, 9);
      expect(over.motion).toEqual({
        moving: true,
        facing: 'right',
        held: false,
        returning: true,
      });
      const back = expectReturn(wanderer, as, over, there);
      expect(back.t - over.t).toBeGreaterThanOrEqual(
        (Math.hypot(100, 50) / MOVE_RETURN_SPEED_DIP_PER_SECOND) * 1000,
      );
      expectStandsAt(wanderer, as, back.t + TICK_MS, there, 'left');
    },
  );

  it('招式中停留改變: hold(true) or hold(false) mid-move leaves the move as it is; over, the actor walks back to where it was when put on hold and stays put (招式中開始停留, Story 4.12), or wanders on from where it got to (招式中不再停留)', () => {
    const { wanderer, t } = walking('move-hold');
    let count = 0;
    const held = runMove(wanderer, DASH, t + TICK_MS, one, () => {
      count += 1;
      if (count === 12) {
        wanderer.hold('a1', true);
      }
    });
    expectTiming(held, DASH);
    // On hold from the 13th tick (Story 4.12): its place is where it was
    // then; over, it walks back there and faces as before the move.
    const place = (held[12] as Tick).at;
    const end = held.at(-1) as Tick;
    expect(end.at).not.toEqual(place);
    const back = expectReturn(wanderer, one, end, place);
    expectStandsAt(
      wanderer,
      one,
      back.t + TICK_MS,
      place,
      (held[0] as Tick).motion.facing,
    );

    const standing = standingAt({ x: 600, y: 500 }, 'left');
    count = 0;
    // No longer on hold mid-move: no place to go back to.
    const freed = runMove(
      standing.wanderer,
      DASH,
      standing.t + TICK_MS,
      one,
      () => {
        count += 1;
        if (count === 12) {
          standing.wanderer.hold('a1', false);
        }
      },
    );
    expectTiming(freed, DASH);
    const over = freed.at(-1) as Tick;
    expect(over.at).toEqual({ x: 300, y: 500 });
    expectStopFrom(
      over.t,
      walksOnFrom(standing.wanderer, one, over.t + TICK_MS, over.at),
    );
  });

  it('水平出界: a line whose end is out of the range sideways goes the other way, facing it from that tick, and so do the segments after it', () => {
    const from = { x: RANGE.maxX - 100, y: 500 };
    const { wanderer, t } = standingAt(from, 'right');
    const request: MoveRequest = {
      key: 'turn',
      segments: [
        { type: 'line', dx: 300, duration: 0.4 },
        { type: 'line', dx: 100, duration: 0.4 },
      ],
    };

    const ticks = runMove(wanderer, request, t + TICK_MS);

    expectTiming(ticks, request);
    // The last tick: over, walking back (Story 4.12).
    for (const { at, motion } of ticks.slice(0, -1)) {
      expect(motion.facing).toBe('left');
      expect(at.x).toBeLessThanOrEqual(from.x);
    }
    expect((ticks.at(-1) as Tick).at.x).toBeCloseTo(from.x - 400, 9);
  });

  it.each([
    ['more room ahead', 150, 'right', 360],
    ['more room behind', 250, 'left', 40],
  ] as const)(
    '兩邊都放不下: %s: it goes towards the side with more room at the same speed, and stops at the edge till the segment is over',
    (_name, x, facing, edge) => {
      // Origins may be 40 to 360 across: 300 fits neither way.
      const narrow: WorldRect = { x: 0, y: 33, width: 400, height: 874 };
      const { wanderer, t } = standingAt({ x, y: 500 }, 'right', narrow);
      const request = line(300, 0);
      const ticks: Tick[] = [];
      const record = recorder(wanderer, ticks);
      wanderer.move('a1', request);
      runUntil(wanderer, narrow, [one], t + TICK_MS, (now) => {
        record(now);
        return ticks.at(-1)?.motion.move === undefined;
      });

      expectTiming(ticks, request);
      const way = facing === 'right' ? 1 : -1;
      for (const { at, motion } of ticks.slice(0, -1)) {
        expect(motion.facing).toBe(facing);
        const free = x + way * 300 * (motion.progress as number);
        expect(at.x).toBeCloseTo(
          way === 1 ? Math.min(free, edge) : Math.max(free, edge),
          9,
        );
      }
      const atEdge = ticks.filter(
        ({ at, motion }) => motion.move === 'line' && at.x === edge,
      );
      expect(atEdge.length).toBeGreaterThan(1);
      expect((ticks.at(-1) as Tick).at.x).toBe(edge);
    },
  );

  it('垂直出界: a line whose end is out of the range downwards stops at the bottom edge, going on sideways', () => {
    const { wanderer, t } = standingAt({ x: 600, y: 800 }, 'right');
    const request = line(200, 300);

    const ticks = runMove(wanderer, request, t + TICK_MS);

    expectTiming(ticks, request);
    for (const { at, motion } of ticks.slice(0, -1)) {
      const p = motion.progress as number;
      expect(at.x).toBeCloseTo(600 + 200 * p, 9);
      expect(at.y).toBeCloseTo(Math.min(800 + 300 * p, RANGE.maxY), 9);
    }
    expect(ticks.some(({ at }) => at.y === RANGE.maxY && at.x < 790)).toBe(
      true,
    );
    expect((ticks.at(-1) as Tick).at).toEqual({ x: 800, y: RANGE.maxY });
  });

  it('捏起來: grab mid-move ends it where the actor is then; held, then put down, it does not go on with it', () => {
    const { wanderer, t } = standingAt({ x: 600, y: 500 }, 'right');
    wanderer.move('a1', DASH);
    const last = run(wanderer, AREA, [one], t + TICK_MS, 15);
    expect(wanderer.motion('a1')?.step).toBe(1);
    const at = last + TICK_MS / 2;
    const there = position(wanderer, 'a1', at);

    expect(wanderer.grab('a1', at)).toBe(true);

    expect(wanderer.motion('a1')).toEqual({
      moving: false,
      facing: 'right',
      held: true,
    });
    run(wanderer, AREA, [one], last + TICK_MS, 60, (now) => {
      expect(position(wanderer, 'a1', now)).toEqual(there);
      expect(wanderer.motion('a1')?.held).toBe(true);
    });
    wanderer.drop('a1');
    expectStandsAt(wanderer, one, last + TICK_MS * 61, there, 'right');
  });

  it('捏著時叫: move while held does nothing, nor once put down', () => {
    const { wanderer, t } = standingAt({ x: 600, y: 500 }, 'right');
    wanderer.grab('a1', t);

    wanderer.move('a1', DASH);

    run(wanderer, AREA, [one], t + TICK_MS, 10, () => {
      expect(wanderer.motion('a1')).toEqual({
        moving: false,
        facing: 'right',
        held: true,
      });
    });
    wanderer.drop('a1');
    expectStandsAt(
      wanderer,
      one,
      t + TICK_MS * 11,
      { x: 600, y: 500 },
      'right',
    );
  });

  it('捏著時叫: a move asked for, then grabbed before any tick, is never run: held, nor once put down', () => {
    const { wanderer, t } = standingAt({ x: 600, y: 500 }, 'right');
    wanderer.move('a1', DASH);

    wanderer.grab('a1', t);

    run(wanderer, AREA, [one], t + TICK_MS, 10, () => {
      expect(wanderer.motion('a1')).toEqual({
        moving: false,
        facing: 'right',
        held: true,
      });
    });
    wanderer.drop('a1');
    expectStandsAt(
      wanderer,
      one,
      t + TICK_MS * 11,
      { x: 600, y: 500 },
      'right',
    );
  });

  it('範圍改變: a move asked for, then a tick where the actor does not fit, is never run, room again or not', () => {
    const { wanderer, t } = standingAt({ x: 600, y: 500 }, 'right');
    const tiny: WorldRect = { x: 0, y: 33, width: 50, height: 874 };
    wanderer.move('a1', DASH);

    const last = run(wanderer, tiny, [one], t + TICK_MS, 3, (now) => {
      expect(position(wanderer, 'a1', now)).toEqual({ x: 25, y: 525 });
      expect(wanderer.motion('a1')?.move).toBeUndefined();
    });
    let settled: WorldPoint | undefined;
    run(wanderer, AREA, [one], last + TICK_MS, 100, (now) => {
      settled ??= position(wanderer, 'a1', now);
      expect(position(wanderer, 'a1', now)).toEqual(settled);
      expect(wanderer.motion('a1')).toEqual({
        moving: false,
        facing: 'right',
        held: false,
      });
    });
  });

  it('轉向: face mid-move does nothing, nor once it is over', () => {
    const { wanderer, t } = standingAt({ x: 600, y: 500 }, 'right');

    const ticks = runMove(wanderer, DASH, t + TICK_MS, one, (now) => {
      if (wanderer.motion('a1')?.move !== undefined) {
        wanderer.face('a1', 'left', now);
        wanderer.face('a1', 'left', now + TICK_MS / 2);
      }
    });

    expectTiming(ticks, DASH);
    for (const { motion } of ticks.slice(0, -1)) {
      expect(motion.facing).toBe('right');
    }
    const over = ticks.at(-1) as Tick;
    expect(over.at).toEqual({ x: 900, y: 500 });
    // On hold, it walks back (Story 4.12) and faces right as before.
    const back = expectReturn(wanderer, one, over, { x: 600, y: 500 });
    expectStandsAt(
      wanderer,
      one,
      back.t + TICK_MS,
      { x: 600, y: 500 },
      'right',
    );
  });

  it('範圍改變: the area shrinking mid-move puts the actor back in from the next tick, and the move goes on there', () => {
    const { wanderer, t } = standingAt({ x: 1200, y: 500 }, 'right');
    // Origins may be 40 to 716 across.
    const half: WorldRect = { x: 0, y: 33, width: 756, height: 874 };
    const ticks: Tick[] = [];
    const record = recorder(wanderer, ticks);
    wanderer.move('a1', DASH);
    const last = run(wanderer, AREA, [one], t + TICK_MS, 15, record);
    expect(wanderer.motion('a1')?.step).toBe(1);
    const before = ticks.length;

    runUntil(wanderer, half, [one], last + TICK_MS, (now) => {
      record(now);
      return ticks.at(-1)?.motion.move === undefined;
    });

    expectTiming(ticks, DASH);
    expect(ticks.length - before).toBeGreaterThan(5);
    for (const { at } of ticks.slice(before)) {
      expect(at).toEqual({ x: 716, y: 500 });
    }
  });

  it('範圍改變: an actor that no longer fits mid-move ends it, standing at the centre', () => {
    const { wanderer, t } = standingAt({ x: 600, y: 500 }, 'right');
    wanderer.move('a1', DASH);
    const last = run(wanderer, AREA, [one], t + TICK_MS, 15);
    expect(wanderer.motion('a1')?.step).toBe(1);
    const tiny: WorldRect = { x: 0, y: 33, width: 50, height: 874 };

    run(wanderer, tiny, [one], last + TICK_MS, 60, (now) => {
      expect(position(wanderer, 'a1', now)).toEqual({ x: 25, y: 525 });
      expect(wanderer.motion('a1')).toEqual({
        moving: false,
        facing: 'right',
        held: false,
      });
    });
  });

  it('暫停: while stage time stands still mid-move the actor stays where it is, then goes on from the same progress', () => {
    const { wanderer, t } = standingAt({ x: 600, y: 500 }, 'right');
    const ticks: Tick[] = [];
    const record = recorder(wanderer, ticks);
    wanderer.move('a1', DASH);
    const last = run(wanderer, AREA, [one], t + TICK_MS, 15, record);
    const paused = ticks.at(-1) as Tick;
    expect(paused.motion.step).toBe(1);

    for (let i = 0; i < 30; i += 1) {
      wanderer.step(last, AREA, [one], everyone([one]));
      expect(position(wanderer, 'a1', last)).toEqual(paused.at);
      expect(wanderer.motion('a1')).toEqual(paused.motion);
    }
    runUntil(wanderer, AREA, [one], last + TICK_MS, (now) => {
      record(now);
      return ticks.at(-1)?.motion.move === undefined;
    });

    expectTiming(ticks, DASH);
    expect((ticks.at(-1) as Tick).at).toEqual({ x: 900, y: 500 });
  });

  it('離場: an actor leaving mid-move is dropped with it; back on stage, it runs no move', () => {
    const { wanderer, t } = standingAt({ x: 600, y: 500 }, 'right');
    wanderer.move('a1', DASH);
    const last = run(wanderer, AREA, [one], t + TICK_MS, 15);
    expect(wanderer.motion('a1')?.step).toBe(1);

    wanderer.step(last + TICK_MS, AREA, [], new Set());
    expect(wanderer.motion('a1')).toBeUndefined();

    run(wanderer, AREA, [one], last + TICK_MS * 2, 60, () => {
      expect(wanderer.motion('a1')).not.toHaveProperty('move');
    });
  });
});

// Story 4.12: a state's move run over and over, and going back.
describe('I/O matrix', () => {
  const one = member('a1');

  /** 120 forward over 0.5 s: one lap. */
  const LAP: MoveRequest = {
    key: 'lap',
    segments: [{ type: 'line', dx: 120, duration: 0.5 }],
  };

  /** Stands 0.2 s, then 60 forward over 0.2 s. */
  const HOP: MoveRequest = {
    key: 'hop',
    segments: [
      { type: 'hold', duration: 0.2 },
      { type: 'line', dx: 60, duration: 0.2 },
    ],
  };

  /** One `line` segment, `dx` forward over 0.4 s. */
  function line(dx: number): MoveRequest {
    return {
      key: 'line',
      segments: [{ type: 'line', dx, duration: 0.4 }],
    };
  }

  /** `as` in `state`, its state's move `move`: a fresh copy each call. */
  function inState(
    state: string,
    move: MoveRequest | null,
    as: WanderMember = one,
  ): WanderMember {
    return {
      ...as,
      state,
      stateMove: move === null ? null : { ...move },
    };
  }

  /** One tick at `t` with `as`; a1's point and motion then. */
  function tick(
    wanderer: Wanderer,
    as: WanderMember,
    t: number,
    area: WorldRect = AREA,
  ): Tick {
    wanderer.step(t, area, [as], everyone([as]));
    return {
      t,
      at: position(wanderer, 'a1', t),
      motion: wanderer.motion('a1') as ActorMotion,
    };
  }

  /**
   * Ticks from `from` with `as()` (afresh each tick) until `until` holds
   * after one, that tick included.
   */
  function ticksUntil(
    wanderer: Wanderer,
    as: () => WanderMember,
    from: number,
    until: (now: Tick) => boolean,
  ): Tick[] {
    const ticks: Tick[] = [];
    for (let i = 0; i < 10_000; i += 1) {
      const now = tick(wanderer, as(), from + i * TICK_MS);
      ticks.push(now);
      if (until(now)) {
        return ticks;
      }
    }
    throw new Error('never happened');
  }

  /** The motion of a move's first tick. */
  function started(move: MoveRequest, facing: 'left' | 'right'): ActorMotion {
    return {
      moving: (move.segments[0] as MoveSegment).type === 'line',
      facing,
      held: false,
      move: move.key,
      step: 0,
      progress: 0,
    };
  }

  /** a1 wandering, come on at tick 0 as `as`; the wanderer. */
  function cameOn(seed: string, as: WanderMember): Wanderer {
    const wanderer = createWanderer({ random: seededRandom(seed) });
    const first = tick(wanderer, as, 0);
    expect(first.motion).not.toHaveProperty('move');
    return wanderer;
  }

  /**
   * a1 on hold, put down at `at` and turned to `facing` at tick 0, with no
   * state's move: its place is `at` from tick 1, whose time is returned.
   */
  function placedAt(at: WorldPoint, facing: 'left' | 'right') {
    const wanderer = createWanderer({ random: seededRandom('places') });
    wanderer.hold('a1', true);
    tick(wanderer, one, 0);
    wanderer.grab('a1', 0);
    wanderer.dragTo('a1', at);
    wanderer.drop('a1');
    wanderer.face('a1', facing, 0);
    const first = tick(wanderer, one, TICK_MS);
    expect(first.at).toEqual(at);
    expect(first.motion.facing).toBe(facing);
    return { wanderer, t: TICK_MS };
  }

  /** Runs `request` from `from`, as `as`, to the tick it is over. */
  function moveOver(
    wanderer: Wanderer,
    request: MoveRequest,
    from: number,
    as: WanderMember = one,
  ): Tick {
    wanderer.move('a1', request);
    return ticksUntil(
      wanderer,
      () => as,
      from,
      (now) => now.motion.move !== request.key,
    ).at(-1) as Tick;
  }

  it('狀態循環: from the tick after it comes on, its state’s move runs over and over, each lap from where the last ended at the first tick at or after its end, never wandering; the same state and move afresh each tick (對應後同狀態) do not start it over', () => {
    const as = () => inState('thinking', LAP);
    const wanderer = cameOn('state-lap', as());

    const ticks = ticksUntil(wanderer, as, TICK_MS, (now) => now.t > 1800);

    const first = ticks[0] as Tick;
    expect(first.motion.move).toBe('lap');
    expect(first.motion.step).toBe(0);
    expect(first.motion.progress).toBe(0);
    for (const { motion } of ticks) {
      expect(motion.move).toBe('lap');
      expect(motion.moving).toBe(true);
    }
    const laps = ticks.filter(({ motion }) => motion.progress === 0);
    expect(laps.length).toBe(4);
    for (const [i, lap] of laps.slice(1).entries()) {
      const before = laps[i] as Tick;
      expect(lap.t - before.t).toBeGreaterThanOrEqual(500 - EPSILON);
      expect(lap.t - before.t).toBeLessThan(500 + TICK_MS);
      expect(Math.abs(lap.at.x - before.at.x)).toBeCloseTo(120, 9);
      expect(lap.at.y).toBe(before.at.y);
    }
  });

  it('狀態改變: mid-lap, a state with no move stops it where the actor is; it stands a while, then wanders on from there', () => {
    const wanderer = cameOn('state-change', inState('thinking', LAP));
    const last = run(wanderer, AREA, [inState('thinking', LAP)], TICK_MS, 8);
    const next = last + TICK_MS;
    const there = position(wanderer, 'a1', next);
    const idle = inState('working', null);

    const now = tick(wanderer, idle, next);

    expect(now.at).toEqual(there);
    expect(now.motion).not.toHaveProperty('move');
    expect(now.motion.moving).toBe(false);
    expectStopFrom(next, walksOnFrom(wanderer, idle, next + TICK_MS, there));
  });

  it('狀態改變: mid-lap, a state with a move starts that one at once, from where the actor is', () => {
    const wanderer = cameOn('state-change', inState('thinking', LAP));
    const last = run(wanderer, AREA, [inState('thinking', LAP)], TICK_MS, 8);
    const next = last + TICK_MS;
    const there = position(wanderer, 'a1', next);
    const facing = wanderer.motion('a1')?.facing as 'left' | 'right';

    const now = tick(wanderer, inState('working', HOP), next);

    expect(now).toEqual({ t: next, at: there, motion: started(HOP, facing) });
  });

  /** a1 come on in `thinking` with no state's move, its pack's `line(300)` some way in; the wanderer, the next tick's time and a1's point then. */
  function packMoveRunning(seed: string) {
    const thinking = inState('thinking', null);
    const wanderer = cameOn(seed, thinking);
    wanderer.move('a1', line(300));
    const last = run(wanderer, AREA, [thinking], TICK_MS, 5);
    expect(wanderer.motion('a1')?.move).toBe('line');
    const next = last + TICK_MS;
    return { wanderer, next, there: position(wanderer, 'a1', next) };
  }

  it('狀態改變: a pack’s move mid-run, a state with no move stops it where the actor is; it stands a while, then wanders on from there', () => {
    const { wanderer, next, there } = packMoveRunning('pack-cut');
    const idle = inState('working', null);

    const now = tick(wanderer, idle, next);

    expect(now.at).toEqual(there);
    expect(now.motion).not.toHaveProperty('move');
    expect(now.motion.moving).toBe(false);
    expectStopFrom(next, walksOnFrom(wanderer, idle, next + TICK_MS, there));
  });

  it('狀態改變: a pack’s move mid-run, a state with a move starts that one at once, from where the actor is', () => {
    const { wanderer, next, there } = packMoveRunning('pack-cut');
    const facing = wanderer.motion('a1')?.facing as 'left' | 'right';

    const now = tick(wanderer, inState('working', HOP), next);

    expect(now).toEqual({ t: next, at: there, motion: started(HOP, facing) });
  });

  it('包出問題: its state’s move given back, the state the same, leaves a pack’s move running to its end; the state’s move starts then', () => {
    const { wanderer, next } = packMoveRunning('pack-kept');

    const ticks = ticksUntil(
      wanderer,
      () => inState('thinking', LAP),
      next,
      (now) => now.motion.move !== 'line',
    );

    expect(ticks.length).toBeGreaterThan(2);
    const over = ticks.at(-1) as Tick;
    // The pack's move started at the first tick and lasts 0.4 s.
    expect(over.t - TICK_MS).toBeGreaterThanOrEqual(400 - EPSILON);
    expect(over.t - TICK_MS).toBeLessThan(400 + TICK_MS);
    expect(over.motion).toEqual(started(LAP, over.motion.facing));
  });

  it('包出問題: the stage’s stop (its sandbox gone) mid-lap ends it as one over; on hold it walks back, and the lap starts over there, not stopped for the state', () => {
    const place = { x: 600, y: 500 };
    const { wanderer, t } = placedAt(place, 'right');
    const as = inState('thinking', LAP);
    const last = run(wanderer, AREA, [as], t + TICK_MS, 8);
    expect(wanderer.motion('a1')?.move).toBe('lap');
    const next = last + TICK_MS;
    const there = position(wanderer, 'a1', next);

    wanderer.stop('a1');
    const over = tick(wanderer, as, next);

    expect(over.at).toEqual(there);
    expect(over.motion.returning).toBe(true);
    const back = expectReturn(wanderer, as, over, place);
    expect(back.motion).toEqual(started(LAP, 'right'));
  });

  it('包觸發優先: stage.move mid-lap runs that move once, at once, from where the actor is; over, the state’s move starts over there', () => {
    const as = () => inState('thinking', LAP);
    const wanderer = cameOn('pack-first', as());
    const last = run(wanderer, AREA, [as()], TICK_MS, 8);
    const next = last + TICK_MS;
    const there = position(wanderer, 'a1', next);
    wanderer.move('a1', line(90));

    const ticks = ticksUntil(
      wanderer,
      as,
      next,
      (now) => now.motion.move !== 'line',
    );

    expect((ticks[0] as Tick).at).toEqual(there);
    expect((ticks[0] as Tick).motion.move).toBe('line');
    const over = ticks.at(-1) as Tick;
    expect(Math.abs(over.at.x - there.x)).toBeCloseTo(90, 9);
    expect(over.motion).toEqual(started(LAP, over.motion.facing));
  });

  it('停止: move(null) on the pack’s move starts the state’s over at once; on the state’s, it runs no more while that state lasts, and again once the state changes', () => {
    const as = () => inState('thinking', LAP);
    const wanderer = cameOn('stop-lap', as());
    wanderer.move('a1', line(90));
    let last = run(wanderer, AREA, [as()], TICK_MS, 5);
    expect(wanderer.motion('a1')?.move).toBe('line');
    let next = last + TICK_MS;
    let there = position(wanderer, 'a1', next);

    wanderer.move('a1', null);
    const restarted = tick(wanderer, as(), next);

    expect(restarted.at).toEqual(there);
    expect(restarted.motion).toEqual(started(LAP, restarted.motion.facing));

    last = run(wanderer, AREA, [as()], next + TICK_MS, 5);
    next = last + TICK_MS;
    there = position(wanderer, 'a1', next);
    wanderer.move('a1', null);
    const stopped = tick(wanderer, as(), next);
    expect(stopped.at).toEqual(there);
    expect(stopped.motion).not.toHaveProperty('move');
    last = run(wanderer, AREA, [as()], next + TICK_MS, 400, () => {
      expect(wanderer.motion('a1')).not.toHaveProperty('move');
    });

    const changed = tick(wanderer, inState('working', LAP), last + TICK_MS);
    expect(changed.motion).toEqual(started(LAP, changed.motion.facing));
  });

  it('已在停留點: on hold, a move that ends where it started does not walk back; it stands there', () => {
    const place = { x: 600, y: 500 };
    const { wanderer, t } = placedAt(place, 'left');
    const swing: MoveRequest = {
      key: 'swing',
      segments: [
        { type: 'line', dx: 100, duration: 0.3 },
        { type: 'line', dx: -100, duration: 0.3 },
      ],
    };

    const over = moveOver(wanderer, swing, t + TICK_MS);

    expect(over.at).toEqual(place);
    expect(over.motion).toEqual({ moving: false, facing: 'left', held: false });
    expectStandsAt(wanderer, one, over.t + TICK_MS, place, 'left');
  });

  it('循環回位: on hold, each lap of its state’s move ends with a walk back to its place, facing that way, and the next lap starts there, facing as before', () => {
    const place = { x: 600, y: 500 };
    const { wanderer, t } = placedAt(place, 'right');
    const as = inState('thinking', LAP);

    let start = tick(wanderer, as, t + TICK_MS);
    for (let lap = 0; lap < 2; lap += 1) {
      expect(start).toEqual({
        t: start.t,
        at: place,
        motion: started(LAP, 'right'),
      });
      const over = ticksUntil(
        wanderer,
        () => as,
        start.t + TICK_MS,
        (now) => now.motion.move !== 'lap',
      ).at(-1) as Tick;
      expect(over.at).toEqual({ x: 720, y: 500 });
      expect(over.motion).toEqual({
        moving: true,
        facing: 'left',
        held: false,
        returning: true,
      });
      // Back at its place, the next lap starts at that tick.
      start = expectReturn(wanderer, as, over, place);
    }
  });

  it('回位中不再停留: hold(false) while walking back stops it where it is from the next tick; it stands a while, then wanders on from there', () => {
    const { wanderer, t } = placedAt({ x: 600, y: 500 }, 'right');
    const over = moveOver(wanderer, line(200), t + TICK_MS);
    expect(over.motion.returning).toBe(true);
    const last = run(wanderer, AREA, [one], over.t + TICK_MS, 3);
    expect(wanderer.motion('a1')?.returning).toBe(true);
    const next = last + TICK_MS;
    const there = position(wanderer, 'a1', next);
    expect(there.x).toBeLessThan(800);
    expect(there.x).toBeGreaterThan(600);

    wanderer.hold('a1', false);
    const now = tick(wanderer, one, next);

    expect(now.at).toEqual(there);
    expect(now.motion).toEqual({ moving: false, facing: 'left', held: false });
    expectStopFrom(next, walksOnFrom(wanderer, one, next + TICK_MS, there));
  });

  it('回位中叫招式: stage.move while walking back runs from where the actor is; over, it walks back to the same place and faces as before the first move', () => {
    const place = { x: 600, y: 500 };
    const { wanderer, t } = placedAt(place, 'right');
    const first = moveOver(wanderer, line(200), t + TICK_MS);
    const last = run(wanderer, AREA, [one], first.t + TICK_MS, 3);
    const next = last + TICK_MS;
    const there = position(wanderer, 'a1', next);
    expect(there.x).toBeLessThan(800);

    wanderer.move('a1', line(100));
    const now = tick(wanderer, one, next);
    expect(now).toEqual({
      t: next,
      at: there,
      motion: started(line(100), 'left'),
    });
    const over = ticksUntil(
      wanderer,
      () => one,
      next + TICK_MS,
      (at) => at.motion.move !== 'line',
    ).at(-1) as Tick;

    expect(over.at.x).toBeCloseTo(there.x - 100, 9);
    const back = expectReturn(wanderer, one, over, place);
    expectStandsAt(wanderer, one, back.t + TICK_MS, place, 'right');
  });

  it('回位中狀態改變: a state changing while walking back waits for it to be back; the new state’s move starts at its place', () => {
    const place = { x: 600, y: 500 };
    const { wanderer, t } = placedAt(place, 'right');
    const over = ticksUntil(
      wanderer,
      () => inState('thinking', LAP),
      t + TICK_MS,
      (now) => now.motion.returning === true,
    ).at(-1) as Tick;

    const back = expectReturn(wanderer, inState('working', HOP), over, place);

    expect(back.motion).toEqual(started(HOP, 'right'));
  });

  it('回位中轉向: face while walking back does nothing, nor once it is back', () => {
    const place = { x: 600, y: 500 };
    const { wanderer, t } = placedAt(place, 'left');
    // Backwards: 200 to the right, still facing left.
    const over = moveOver(wanderer, line(-200), t + TICK_MS);
    expect(over.at).toEqual({ x: 800, y: 500 });
    expect(over.motion.facing).toBe('left');

    const back = expectReturn(wanderer, one, over, place, AREA, (now) => {
      if (wanderer.motion('a1')?.returning === true) {
        wanderer.face('a1', 'right', now);
        wanderer.face('a1', 'right', now + TICK_MS / 2);
      }
    });

    expect(back.motion.facing).toBe('left');
    expectStandsAt(wanderer, one, back.t + TICK_MS, place, 'left');
  });

  it('捏著時狀態改變: held, it runs no move; put down in a new state, it stands a while where it is, then runs that state’s move from there', () => {
    const wanderer = cameOn('held-state', inState('thinking', LAP));
    const last = run(wanderer, AREA, [inState('thinking', LAP)], TICK_MS, 8);
    wanderer.grab('a1', last + TICK_MS / 2);
    wanderer.dragTo('a1', { x: 300, y: 600 });
    const working = inState('working', HOP);
    let now = last;
    for (let i = 1; i <= 20; i += 1) {
      now = last + i * TICK_MS;
      const held = tick(wanderer, working, now);
      expect(held.motion).toEqual({
        moving: false,
        facing: held.motion.facing,
        held: true,
      });
    }

    wanderer.drop('a1');
    const ticks = ticksUntil(
      wanderer,
      () => working,
      now + TICK_MS,
      (at) => at.motion.move !== undefined,
    );

    for (const { at, motion } of ticks.slice(0, -1)) {
      expect(at).toEqual({ x: 300, y: 600 });
      expect(motion.moving).toBe(false);
    }
    const hop = ticks.at(-1) as Tick;
    expectStopFrom(now, hop.t);
    expect(hop.at).toEqual({ x: 300, y: 600 });
    expect(hop.motion).toEqual(started(HOP, hop.motion.facing));
  });

  it('放開(狀態的招式): on hold, put down elsewhere mid-lap, it stands a while there, starts the lap over from there, and walks back there', () => {
    const { wanderer, t } = placedAt({ x: 600, y: 500 }, 'right');
    const as = inState('thinking', LAP);
    const last = run(wanderer, AREA, [as], t + TICK_MS, 8);
    expect(wanderer.motion('a1')?.move).toBe('lap');
    wanderer.grab('a1', last);
    wanderer.dragTo('a1', { x: 1000, y: 300 });
    wanderer.drop('a1');
    const dropped = { x: 1000, y: 300 };

    const ticks = ticksUntil(
      wanderer,
      () => as,
      last + TICK_MS,
      (now) => now.motion.move !== undefined,
    );

    for (const { at } of ticks) {
      expect(at).toEqual(dropped);
    }
    const lap = ticks.at(-1) as Tick;
    expectStopFrom(last, lap.t);
    expect(lap.motion).toEqual(started(LAP, 'right'));
    const over = ticksUntil(
      wanderer,
      () => as,
      lap.t + TICK_MS,
      (now) => now.motion.move !== 'lap',
    ).at(-1) as Tick;
    expect(over.at).toEqual({ x: 1120, y: 300 });
    expectReturn(wanderer, as, over, dropped);
  });

  it('範圍改變: the area shrinking while walking back, its place still in it, puts the actor back in from that tick and it walks on to its place from there', () => {
    const place = { x: 600, y: 500 };
    const { wanderer, t } = placedAt(place, 'right');
    const over = moveOver(wanderer, line(200), t + TICK_MS);
    expect(over.at).toEqual({ x: 800, y: 500 });
    const first = tick(wanderer, one, over.t + TICK_MS);
    expect(first.motion.returning).toBe(true);
    // Origins may be 40 to 716 across: the place in, the actor out.
    const half: WorldRect = { x: 0, y: 33, width: 756, height: 874 };
    expect(first.at.x).toBeGreaterThan(716);

    const shrunk = tick(wanderer, one, first.t + TICK_MS, half);

    expect(shrunk.at).toEqual({ x: 716, y: 500 });
    expect(shrunk.motion.returning).toBe(true);
    const back = expectReturn(wanderer, one, shrunk, place, half);
    run(wanderer, half, [one], back.t + TICK_MS, 30, (now) => {
      expect(position(wanderer, 'a1', now)).toEqual(place);
    });
  });

  it('範圍改變: the area shrinking while walking back moves its place into it, and it walks to that place instead', () => {
    const { wanderer, t } = placedAt({ x: 1200, y: 500 }, 'right');
    // Backwards: 300 to the left, still facing right.
    const over = moveOver(wanderer, line(-300), t + TICK_MS);
    expect(over.at).toEqual({ x: 900, y: 500 });
    // Origins may be 40 to 1060 across.
    const narrow: WorldRect = { x: 0, y: 33, width: 1100, height: 874 };

    const back = expectReturn(wanderer, one, over, { x: 1060, y: 500 }, narrow);

    run(wanderer, narrow, [one], back.t + TICK_MS, 100, (now) => {
      expect(position(wanderer, 'a1', now)).toEqual({ x: 1060, y: 500 });
      expect(wanderer.motion('a1')).toEqual({
        moving: false,
        facing: 'right',
        held: false,
      });
    });
  });

  it('包出問題: its state’s move gone (null) mid-lap stops it, and on hold it walks back; given again, the lap starts over', () => {
    const place = { x: 600, y: 500 };
    const { wanderer, t } = placedAt(place, 'right');
    const last = run(
      wanderer,
      AREA,
      [inState('thinking', LAP)],
      t + TICK_MS,
      8,
    );
    const next = last + TICK_MS;
    const there = position(wanderer, 'a1', next);
    const troubled = inState('thinking', null);

    const over = tick(wanderer, troubled, next);

    expect(over.at).toEqual(there);
    expect(over.motion.returning).toBe(true);
    const back = expectReturn(wanderer, troubled, over, place);
    expectStandsAt(wanderer, troubled, back.t + TICK_MS, place, 'right');
    const again = tick(
      wanderer,
      inState('thinking', LAP),
      back.t + TICK_MS * 601,
    );
    expect(again).toEqual({
      t: back.t + TICK_MS * 601,
      at: place,
      motion: started(LAP, 'right'),
    });
  });

  /**
   * a1 on hold at `place` facing right, in `thinking`, whose move its pack
   * stopped mid-lap: it stands there, long past any stop; its last tick.
   */
  function lapStopped(place: WorldPoint) {
    const { wanderer, t } = placedAt(place, 'right');
    const as = inState('thinking', LAP);
    const last = run(wanderer, AREA, [as], t + TICK_MS, 8);
    expect(wanderer.motion('a1')?.move).toBe('lap');
    wanderer.move('a1', null);
    const over = tick(wanderer, as, last + TICK_MS);
    expect(over.motion.returning).toBe(true);
    const back = expectReturn(wanderer, as, over, place);
    return {
      wanderer,
      as,
      t: expectStandsAt(wanderer, as, back.t + TICK_MS, place, 'right'),
    };
  }

  it('S1 換版本: a state’s move its pack stopped (move null) starts over at the tick after the stage’s stop (the old version’s sandbox gone), the state the same', () => {
    const place = { x: 600, y: 500 };
    const { wanderer, as, t } = lapStopped(place);

    wanderer.stop('a1');

    expect(tick(wanderer, as, t + TICK_MS)).toEqual({
      t: t + TICK_MS,
      at: place,
      motion: started(LAP, 'right'),
    });
  });

  it('S1 換版本: held by the user at the stage’s stop, it starts over once put down, a stop first', () => {
    const { wanderer, as, t } = lapStopped({ x: 600, y: 500 });
    wanderer.grab('a1', t);

    wanderer.stop('a1');

    const held = run(wanderer, AREA, [as], t + TICK_MS, 5);
    expect(wanderer.motion('a1')).toEqual({
      moving: false,
      facing: 'right',
      held: true,
    });
    wanderer.drop('a1');
    const lap = ticksUntil(
      wanderer,
      () => as,
      held + TICK_MS,
      (now) => now.motion.move !== undefined,
    ).at(-1) as Tick;
    expectStopFrom(held, lap.t);
    expect(lap.motion).toEqual(started(LAP, 'right'));
  });

  it('S3 走回最後一刻叫招式: stage.move at the very tick the walk back ends runs forward the way it walked; over, it walks back and faces as before the first move', () => {
    const place = { x: 600, y: 500 };
    /** Walking back from 200 to the right: the tick that starts it. */
    const walkingBack = () => {
      const { wanderer, t } = placedAt(place, 'right');
      return { wanderer, over: moveOver(wanderer, line(200), t + TICK_MS) };
    };
    const first = walkingBack();
    const back = expectReturn(first.wanderer, one, first.over, place);

    const { wanderer, over } = walkingBack();
    const last = runUntil(
      wanderer,
      AREA,
      [one],
      over.t + TICK_MS,
      (t) => t + TICK_MS * 1.5 > back.t,
    );
    expect(wanderer.motion('a1')?.returning).toBe(true);
    wanderer.move('a1', line(100));
    const now = tick(wanderer, one, last + TICK_MS);
    expect(now.at).toEqual(place);
    expect(now.motion).toEqual(started(line(100), 'left'));
    const again = ticksUntil(
      wanderer,
      () => one,
      now.t + TICK_MS,
      (at) => at.motion.move !== 'line',
    ).at(-1) as Tick;

    expect(again.at.x).toBeCloseTo(500, 9);
    const there = expectReturn(wanderer, one, again, place);
    expectStandsAt(wanderer, one, there.t + TICK_MS, place, 'right');
  });

  it('S4 捏著時狀態來回變: a state’s move its pack stopped starts over once put down, a stop first, when the state changed and changed back while held', () => {
    const { wanderer, as, t } = lapStopped({ x: 600, y: 500 });
    wanderer.grab('a1', t);
    wanderer.dragTo('a1', { x: 300, y: 600 });
    tick(wanderer, inState('working', null), t + TICK_MS);
    const held = tick(wanderer, as, t + 2 * TICK_MS);
    expect(held.at).toEqual({ x: 300, y: 600 });
    expect(held.motion.held).toBe(true);

    wanderer.drop('a1');
    const ticks = ticksUntil(
      wanderer,
      () => as,
      held.t + TICK_MS,
      (now) => now.motion.move !== undefined,
    );

    for (const { at } of ticks) {
      expect(at).toEqual({ x: 300, y: 600 });
    }
    const lap = ticks.at(-1) as Tick;
    expectStopFrom(held.t, lap.t);
    expect(lap.motion).toEqual(started(LAP, 'right'));
  });
});

describe('coming on, leaving, facing', () => {
  it('a new actor comes on in its preferred cells, away from the others; one gone is dropped', () => {
    const members = [member('a1'), member('a2')];
    const wanderer = createWanderer({ random: seededRandom('arrive') });
    wanderer.step(0, AREA, members.slice(0, 1), everyone(members.slice(0, 1)));
    wanderer.step(TICK_MS, AREA, members, everyone(members));

    const a1 = position(wanderer, 'a1', TICK_MS);
    const a2 = position(wanderer, 'a2', TICK_MS);
    expect(rowOf(a2, members[1] as WanderMember, AREA)).toBe(2);
    // Two of its heights apart, at least.
    expect(Math.hypot(a2.x - a1.x, a2.y - a1.y)).toBeGreaterThan(
      2 * HITBOX.height,
    );
    expect(wanderer.motion('a2')).toEqual({
      moving: false,
      facing: 'left',
      held: false,
    });

    wanderer.step(
      TICK_MS * 2,
      AREA,
      members.slice(1),
      everyone(members.slice(1)),
    );
    expect([...wanderer.positions(TICK_MS * 2).keys()]).toEqual(['a2']);
    expect(wanderer.motion('a1')).toBeUndefined();
  });

  it('one still on stage but not placeable for a while (its look not come) keeps its place and leg, and goes on from there; dropped only once gone from the stage', () => {
    const members = [member('a1'), member('a2')];
    const onStage = everyone(members);
    const wanderer = createWanderer({ random: seededRandom('kept') });
    wanderer.step(0, AREA, members, onStage);
    const there = position(wanderer, 'a2', 0);
    // Past its stop: a2 would have walked on, were it placed.
    let last = 0;
    for (let i = 1; i <= 600; i += 1) {
      last = i * TICK_MS;
      wanderer.step(last, AREA, members.slice(0, 1), onStage);
    }
    expect(last).toBeGreaterThan(WANDER_PAUSE_MS.medium.max);
    expect(position(wanderer, 'a2', last)).toEqual(there);
    expect(wanderer.motion('a2')).toEqual({
      moving: false,
      facing: 'left',
      held: false,
    });

    // Back: on from where it stood, not brought on again elsewhere.
    const back = last + TICK_MS;
    wanderer.step(back, AREA, members, onStage);
    expect(position(wanderer, 'a2', back)).toEqual(there);
    expect(wanderer.motion('a2')?.moving).toBe(true);

    wanderer.step(back + TICK_MS, AREA, members.slice(0, 1), everyone([]));
    expect([...wanderer.positions(back + TICK_MS).keys()]).toEqual(['a1']);
    expect(wanderer.motion('a2')).toBeUndefined();
  });

  it('on hold: one asked to stay put before it is placed comes on and stands there; gone from the stage, it is on hold no longer', () => {
    const one = member('a1');
    const wanderer = createWanderer({ random: seededRandom('hold-first') });
    wanderer.hold('a1', true);
    wanderer.step(0, AREA, [one], everyone([one]));
    const there = position(wanderer, 'a1', 0);
    const last = expectStandsAt(wanderer, one, TICK_MS, there, 'left');

    wanderer.step(last + TICK_MS, AREA, [], everyone([]));
    const back = last + TICK_MS * 2;
    wanderer.step(back, AREA, [one], everyone([one]));

    walksOnFrom(wanderer, one, back + TICK_MS, position(wanderer, 'a1', back));
  });

  it('faces right walking right and left walking left; a stop keeps the facing', () => {
    const one = member('a1', { activity: 'high' });
    const wanderer = createWanderer({ random: seededRandom('facing') });
    const seen = new Set<string>();
    let before: WorldPoint | undefined;
    let facing = 'left';
    run(wanderer, AREA, [one], 0, (5 * 60_000) / TICK_MS, (t) => {
      const motion = wanderer.motion('a1');
      const at = position(wanderer, 'a1', t);
      if (motion?.moving === true && before !== undefined) {
        const dx = at.x - before.x;
        const moved = Math.hypot(dx, at.y - before.y);
        if (moved > 0 && Math.abs(dx) >= 0.5 * moved) {
          // Clearly sideways.
          expect(motion.facing).toBe(dx > 0 ? 'right' : 'left');
          seen.add(motion.facing);
        }
      } else if (motion?.moving === false) {
        expect(motion.facing).toBe(facing);
      }
      facing = motion?.facing ?? facing;
      before = at;
    });

    expect(seen).toEqual(new Set(['left', 'right']));
  });
});
