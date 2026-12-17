/**
 * overlay/world (Story 4.1): wandering, tick by tick with seeded random
 * numbers: where actors come on, stop and walk, keep to their preferred
 * cells and to the work area, face, stand still when not wandering or not
 * fitting, and come back in when the area changes; picked up, dragged and
 * put down (Story 4.4); told by their pack to stay put, wander on or turn
 * (Story 4.8); the wander area of a canvas.
 */
import { describe, expect, it } from 'vitest';
import {
  createWanderer,
  wanderAreaOf,
  type WanderMember,
  type Wanderer,
  type WorldRect,
} from '../../src/overlay/world/wander';
import type { WorldPoint } from '../../src/overlay/world/layout';
import { TICK_MS } from '../../src/overlay/world/world';
import { seededRandom } from '../../src/sandbox/worker-bootstrap';
import {
  WANDER_PAUSE_MS,
  WANDER_SPEED_DIP_PER_SECOND,
} from '../../src/shared/constants';
import { FIXED_PARAM_DEFAULTS } from '../../src/shared/pack-api';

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

describe('wanderAreaOf', () => {
  it('moves the work area into world coordinates and cuts it to the canvas', () => {
    // A display to the right of and above the primary, the Dock on its left.
    expect(
      wanderAreaOf({
        displayId: 2,
        bounds: { x: 1512, y: -200, width: 1920, height: 1080 },
        workArea: { x: 1592, y: -175, width: 1840, height: 1100 },
        scaleFactor: 1,
        fallback: false,
      }),
    ).toEqual({ x: 80, y: 25, width: 1840, height: 1055 });
  });

  it('is the whole canvas with no work area, or one off the canvas', () => {
    const bounds = { x: 0, y: 0, width: 800, height: 600 };
    const canvas = { displayId: 1, bounds, scaleFactor: 1, fallback: false };

    expect(wanderAreaOf(canvas)).toEqual({
      x: 0,
      y: 0,
      width: 800,
      height: 600,
    });
    expect(
      wanderAreaOf({
        ...canvas,
        workArea: { x: 900, y: 0, width: 100, height: 600 },
      }),
    ).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });
});
