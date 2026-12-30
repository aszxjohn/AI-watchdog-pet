/**
 * overlay/world (Stories 4.9 and 4.12): one walker and the parts of a tick
 * that take nothing but it (walker.ts), each called on its own: a walker
 * come on, the move its pack asks for run segment by segment, a move
 * stopped, its state changing, its place to stay, and walking back there.
 * How wander.ts puts these in order tick by tick is wander.test.ts's.
 */
import { describe, expect, it } from 'vitest';
import type { WorldPoint } from '../../src/overlay/world/geometry';
import type { MoveRequest, Range } from '../../src/overlay/world/moves';
import {
  goBack,
  keepPlace,
  newWalker,
  noteState,
  runMove,
  startMove,
  type Walker,
  type WanderMember,
} from '../../src/overlay/world/walker';
import { MOVE_RETURN_SPEED_DIP_PER_SECOND } from '../../src/shared/constants';
import { FIXED_PARAM_DEFAULTS } from '../../src/shared/pack-api';

/** Origins may be 100 to 900 across and 200 to 600 down. */
const RANGE: Range = { minX: 100, maxX: 900, minY: 200, maxY: 600 };

/** 100 base pixels forward in a second, then half a second standing. */
const DASH: MoveRequest = {
  key: 'dash',
  segments: [
    { type: 'line', dx: 100, duration: 1 },
    { type: 'hold', duration: 0.5 },
  ],
};

const SPIN: MoveRequest = {
  key: 'spin',
  segments: [{ type: 'hold', duration: 2 }],
};

const HERE = { x: 500, y: 400 };

/** An actor of 大小 2. */
function member(overrides: Partial<WanderMember> = {}): WanderMember {
  return {
    key: 'a1',
    hitbox: { x: -20, y: -110, width: 60, height: 110 },
    scale: 2,
    wander: FIXED_PARAM_DEFAULTS.wander,
    ...overrides,
  };
}

/** A walker of `one` standing at `at` with no end, as of stage time 0. */
function standing(at: WorldPoint, one: WanderMember = member()): Walker {
  return newWalker(one, RANGE, 0, { kind: 'stop', at, untilT: Infinity });
}

describe('walker', () => {
  it('新角色: a walker comes on facing left, in no move, with no place to stay, its member’s state and state’s move noted', () => {
    const leg = { kind: 'stop', at: HERE, untilT: 4000 } as const;

    expect(
      newWalker(member({ state: 'working', stateMove: SPIN }), RANGE, 500, leg),
    ).toStrictEqual({
      leg,
      facing: 'left',
      held: false,
      wanders: true,
      range: RANGE,
      request: undefined,
      t: 500,
      place: null,
      placeFacing: null,
      moveFacing: 'left',
      state: 'working',
      stateMoveKey: 'spin',
      stateMoveStopped: false,
      dropped: false,
      stateMoveAfter: null,
    });
  });

  it('包的招式: the move asked for starts where the actor is, each segment at the first tick at or after the last one’s end; over, a stop with no end', () => {
    const one = member();
    const walker = standing(HERE, one);
    walker.facing = 'right';
    walker.request = DASH;

    expect(runMove(walker, one, RANGE, 1000)).toBe(true);
    expect(walker.request).toBeUndefined();
    expect(walker.moveFacing).toBe('right');
    expect(walker.leg).toMatchObject({
      kind: 'move',
      source: 'pack',
      key: 'dash',
      index: 0,
      from: HERE,
      startT: 1000,
      endT: 2000,
    });

    expect(runMove(walker, one, RANGE, 1500)).toBe(true);
    expect(walker.leg).toMatchObject({ index: 0 });

    // A tick after the line's end: the next segment starts at that tick,
    // from where the line ended (× 大小: 200 to the right).
    expect(runMove(walker, one, RANGE, 2010)).toBe(true);
    expect(walker.leg).toMatchObject({
      index: 1,
      from: { x: 700, y: 400 },
      startT: 2010,
      endT: 2510,
    });

    expect(runMove(walker, one, RANGE, 2520)).toBe(false);
    expect(walker.leg).toStrictEqual({
      kind: 'stop',
      at: { x: 700, y: 400 },
      untilT: Infinity,
    });
  });

  it('停掉招式: its pack’s null leaves a state’s move stopped for that state, the stage’s stop does not; either leaves it standing where it was', () => {
    const one = member({ state: 'working', stateMove: SPIN });
    const byPack = standing(HERE, one);
    startMove(byPack, SPIN, 'state', HERE, 0, one, RANGE);
    byPack.request = null;

    expect(runMove(byPack, one, RANGE, 500)).toBe(false);
    expect(byPack.stateMoveStopped).toBe(true);
    expect(byPack.leg).toStrictEqual({
      kind: 'stop',
      at: HERE,
      untilT: Infinity,
    });

    const byStage = standing(HERE, one);
    startMove(byStage, SPIN, 'state', HERE, 0, one, RANGE);
    byStage.request = 'stop';

    expect(runMove(byStage, one, RANGE, 500)).toBe(false);
    expect(byStage.stateMoveStopped).toBe(false);
    expect(byStage.leg).toStrictEqual({
      kind: 'stop',
      at: HERE,
      untilT: Infinity,
    });
  });

  it('狀態改變: only the state’s move changing leaves the pack’s move running and stops the state’s own; the state changing stops either', () => {
    const working = member({ state: 'working', stateMove: SPIN });
    const otherMove = member({ state: 'working', stateMove: DASH });
    const approval = member({ state: 'approval', stateMove: SPIN });

    const packs = standing(HERE, working);
    startMove(packs, DASH, 'pack', HERE, 0, working, RANGE);
    packs.stateMoveStopped = true;
    noteState(packs, otherMove, 500);
    expect(packs.leg.kind).toBe('move');
    expect(packs.stateMoveKey).toBe('dash');
    expect(packs.stateMoveStopped).toBe(false);
    noteState(packs, approval, 600);
    expect(packs.leg.kind).toBe('stop');
    expect(packs.state).toBe('approval');

    const states = standing(HERE, working);
    startMove(states, SPIN, 'state', HERE, 0, working, RANGE);
    noteState(states, working, 400);
    expect(states.leg.kind).toBe('move');
    noteState(states, otherMove, 500);
    expect(states.leg).toStrictEqual({
      kind: 'stop',
      at: HERE,
      untilT: Infinity,
    });
  });

  it('停留點: where it is at the first tick it stays put, or where it was put down; clamped into a changed range; none once it no longer stays put', () => {
    const walker = standing(HERE);

    keepPlace(walker, true, RANGE, 0);
    expect(walker.place).toStrictEqual(HERE);
    expect(walker.placeFacing).toBe('left');

    walker.leg = { kind: 'stop', at: { x: 300, y: 300 }, untilT: Infinity };
    keepPlace(walker, true, RANGE, 0);
    expect(walker.place).toStrictEqual(HERE);
    walker.dropped = true;
    keepPlace(walker, true, RANGE, 0);
    expect(walker.place).toStrictEqual({ x: 300, y: 300 });

    // Put down no longer (wander.ts's notePutDown clears it the same tick):
    // only a changed range moves its place, wherever the actor is by then.
    walker.dropped = false;
    walker.leg = { kind: 'stop', at: { x: 150, y: 250 }, untilT: Infinity };
    keepPlace(walker, true, { ...RANGE, maxX: 250 }, 0);
    expect(walker.place).toStrictEqual({ x: 250, y: 300 });

    keepPlace(walker, false, RANGE, 0);
    expect(walker.place).toBeNull();
    expect(walker.placeFacing).toBeNull();
  });

  it('招式途中開始留在原地: its place is where it is then, and it turns back to how it faced when the move began, not the way the move turned it', () => {
    const one = member();
    // 200 forward would end past the right edge, so the line goes left.
    const walker = standing({ x: 850, y: 400 }, one);
    walker.facing = 'right';
    walker.request = DASH;
    runMove(walker, one, RANGE, 0);
    expect(walker.facing).toBe('left');

    keepPlace(walker, true, RANGE, 500);

    expect(walker.place).toStrictEqual({ x: 750, y: 400 });
    expect(walker.placeFacing).toBe('right');
  });

  it('走回停留點: a move started at its place notes how it faced; over away from there, it walks straight back at the return speed × 大小, facing that way, and there faces as before', () => {
    const one = member();
    const walker = standing(HERE, one);
    keepPlace(walker, true, RANGE, 0);
    walker.facing = 'right';
    walker.request = DASH;
    runMove(walker, one, RANGE, 1000);
    expect(walker.placeFacing).toBe('right');
    runMove(walker, one, RANGE, 2000);
    expect(runMove(walker, one, RANGE, 2500)).toBe(false);

    expect(goBack(walker, one, true, RANGE, 2500)).toBe(true);
    const walkMs = (200 / (MOVE_RETURN_SPEED_DIP_PER_SECOND * 2)) * 1000;
    expect(walker.leg).toStrictEqual({
      kind: 'return',
      from: { x: 700, y: 400 },
      to: HERE,
      startT: 2500,
      endT: 2500 + walkMs,
    });
    expect(walker.facing).toBe('left');

    expect(goBack(walker, one, true, RANGE, 2500 + walkMs / 2)).toBe(true);
    expect(walker.leg.kind).toBe('return');

    expect(goBack(walker, one, true, RANGE, 2500 + walkMs)).toBe(false);
    expect(walker.leg).toStrictEqual({
      kind: 'stop',
      at: HERE,
      untilT: Infinity,
    });
    expect(walker.facing).toBe('right');
    // At its place: nowhere to walk back to.
    expect(goBack(walker, one, true, RANGE, 4000)).toBe(false);
  });

  it('走回途中不再留在原地: it stops where it is', () => {
    const one = member();
    const walker = standing({ x: 700, y: 400 }, one);
    walker.place = HERE;
    expect(goBack(walker, one, true, RANGE, 0)).toBe(true);
    const { leg } = walker;
    const half = leg.kind === 'return' ? leg.endT / 2 : Number.NaN;

    keepPlace(walker, false, RANGE, half);
    expect(goBack(walker, one, false, RANGE, half)).toBe(false);
    expect(walker.leg).toStrictEqual({
      kind: 'stop',
      at: { x: 600, y: 400 },
      untilT: Infinity,
    });
  });
});
