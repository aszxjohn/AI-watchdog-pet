/**
 * overlay/world (Story 4.4): picking an actor up and dragging it
 * (grab.ts), with a real wanderer and a real world on a fake clock, the
 * world's ticks moving the actors on as wander-stage.ts does: the grab
 * events each next tick carries, where the actor is held and put down,
 * and the drag ending when the held actor leaves.
 */
import { describe, expect, it } from 'vitest';
import { wanderAreaOf } from '../../src/overlay/world/area';
import { createGrab } from '../../src/overlay/world/grab';
import type { WorldPoint, WorldRect } from '../../src/overlay/world/geometry';
import type { WanderMember } from '../../src/overlay/world/walker';
import { createWanderer } from '../../src/overlay/world/wander';
import {
  createWorld,
  TICK_MS,
  type WorldTick,
} from '../../src/overlay/world/world';
import { seededRandom } from '../../src/sandbox/worker-bootstrap';
import { WANDER_PAUSE_MS } from '../../src/shared/constants';
import { FIXED_PARAM_DEFAULTS } from '../../src/shared/pack-api';
import type { StageView } from '../../src/shared/stage-view';
import { fakeClock } from '../helpers/fake-clock';

const AREA: WorldRect = wanderAreaOf({
  displayId: 1,
  bounds: { x: 0, y: 0, width: 1512, height: 982 },
  workArea: { x: 0, y: 33, width: 1512, height: 874 },
  scaleFactor: 2,
  fallback: false,
});

const HITBOX = { x: -20, y: -110, width: 60, height: 110 };

function member(key: string): WanderMember {
  return { key, hitbox: HITBOX, scale: 1, wander: FIXED_PARAM_DEFAULTS.wander };
}

function viewOf(
  actorIds: readonly string[],
): Pick<StageView, 'actors' | 'power'> {
  return {
    actors: actorIds.map((actorId) => ({
      actorId,
      sessionKey: `demo:${actorId}`,
      characterKey: 'sample-pack/probe-a',
      state: 'working',
      confidence: 'exact',
      displayName: null,
    })),
    power: { suspended: false, locked: false },
  };
}

function setup(seed: string) {
  const clock = fakeClock();
  const wanderer = createWanderer({ random: seededRandom(seed) });
  const members = [member('a1'), member('b1')];
  let current = viewOf(['a1', 'b1']);
  const ticks: WorldTick[] = [];
  const world = createWorld({
    clock: {
      now: clock.monotonic,
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
    },
    onTick: (tick) => {
      const onStage = new Set(current.actors.map((actor) => actor.actorId));
      wanderer.step(
        tick.t,
        AREA,
        members.filter((one) => onStage.has(one.key)),
        onStage,
      );
      ticks.push(tick);
    },
    logError: () => {},
  });
  const grab = createGrab({ wanderer, world, view: () => current });
  function show(actorIds: readonly string[]): void {
    current = viewOf(actorIds);
    world.onView(current);
    grab.onView(current);
  }
  function at(actorId: string): WorldPoint {
    const point = wanderer.positions(world.time()).get(actorId);
    expect(point).toBeDefined();
    return point as WorldPoint;
  }
  /** The events of the next tick. */
  function nextEvents(): WorldTick['events'] {
    const before = ticks.length;
    clock.advance(TICK_MS);
    expect(ticks).toHaveLength(before + 1);
    return ticks.at(-1)?.events ?? [];
  }
  show(['a1', 'b1']);
  clock.advance(TICK_MS * 10);
  return { clock, wanderer, world, grab, ticks, show, at, nextEvents };
}

describe('I/O matrix', () => {
  it('捏起來: the left button down on an actor picks it up where it stands; it follows the cursor by the point it was picked at, at once; the next tick carries grab begin, and its motion is held', () => {
    const t = setup('pick');
    const origin = t.at('a1');
    const cursor = { x: origin.x + 5, y: origin.y - 40 };

    expect(t.grab.begin('demo:a1', cursor)).toBe(true);
    expect(t.grab.held()).toBe('a1');
    expect(t.at('a1')).toEqual(origin);

    t.grab.move({ x: cursor.x - 100, y: cursor.y - 50 });
    expect(t.at('a1')).toEqual({ x: origin.x - 100, y: origin.y - 50 });
    expect(t.nextEvents()).toStrictEqual([
      { type: 'grab', actorId: 'a1', phase: 'begin' },
    ]);
    expect(t.wanderer.motion('a1')).toMatchObject({
      moving: false,
      held: true,
    });
    // It stays where it was dragged, tick after tick.
    t.clock.advance(TICK_MS * 30);
    expect(t.at('a1')).toEqual({ x: origin.x - 100, y: origin.y - 50 });
    expect(t.ticks.at(-1)?.events).toStrictEqual([]);
  });

  it('拖到邊界: dragged past the area, the actor stops at its edge', () => {
    const t = setup('edge');
    t.grab.begin('demo:a1', t.at('a1'));

    t.grab.move({ x: -5000, y: t.at('a1').y });

    const mirrored = Math.max(HITBOX.x + HITBOX.width, -HITBOX.x);
    expect(t.at('a1').x).toBeCloseTo(AREA.x + mirrored, 6);
  });

  it('放開: the button up puts the actor down where it is: the next tick carries grab end and it is not held; after a stop it wanders on from there', () => {
    const t = setup('put-down');
    const cursor = t.at('a1');
    t.grab.begin('demo:a1', cursor);
    const there = { x: cursor.x - 200, y: cursor.y - 100 };
    t.grab.move(there);
    t.nextEvents();

    t.grab.end();

    expect(t.grab.held()).toBeUndefined();
    expect(t.nextEvents()).toStrictEqual([
      { type: 'grab', actorId: 'a1', phase: 'end' },
    ]);
    expect(t.wanderer.motion('a1')).toMatchObject({
      moving: false,
      held: false,
    });
    expect(t.at('a1')).toEqual(there);
    // A stop (the default activity, medium), then a walk from there.
    expect(FIXED_PARAM_DEFAULTS.wander.activity).toBe('medium');
    t.clock.advance(WANDER_PAUSE_MS.medium.max + 2 * TICK_MS);
    expect(t.at('a1')).not.toEqual(there);
  });

  it('只點一下: down and up without a move, between two ticks: the next tick carries grab begin then end; the actor stays where it stood', () => {
    const t = setup('click');
    t.clock.advance(TICK_MS / 2);
    const origin = t.at('a1');

    t.grab.begin('demo:a1', origin);
    t.grab.end();

    expect(t.nextEvents()).toStrictEqual([
      { type: 'grab', actorId: 'a1', phase: 'begin' },
      { type: 'grab', actorId: 'a1', phase: 'end' },
    ]);
    expect(t.at('a1')).toEqual(origin);
    expect(t.wanderer.motion('a1')?.held).toBe(false);
  });

  it('捏住時離場: the held actor gone from StageView ends the drag: the next tick carries its leave, then grab end; the button up after that sends nothing more', () => {
    const t = setup('leave');
    t.grab.begin('demo:a1', t.at('a1'));
    t.nextEvents();

    t.show(['b1']);

    expect(t.grab.held()).toBeUndefined();
    expect(t.nextEvents()).toStrictEqual([
      { type: 'leave', actorId: 'a1' },
      { type: 'grab', actorId: 'a1', phase: 'end' },
    ]);
    t.grab.end();
    t.grab.move({ x: 10, y: 10 });
    expect(t.nextEvents()).toStrictEqual([]);
  });
});

describe('createGrab', () => {
  it('picks up nothing, and sends nothing, for a session key not on stage', () => {
    const t = setup('unknown');

    expect(t.grab.begin('demo:zz', { x: 10, y: 10 })).toBe(false);

    expect(t.grab.held()).toBeUndefined();
    expect(t.nextEvents()).toStrictEqual([]);
  });

  it('a button down while one is held (its release missed) puts that one down first, then picks the new one up', () => {
    const t = setup('missed');
    t.grab.begin('demo:a1', t.at('a1'));
    t.nextEvents();

    expect(t.grab.begin('demo:b1', t.at('b1'))).toBe(true);

    expect(t.grab.held()).toBe('b1');
    expect(t.wanderer.motion('a1')?.held).toBe(false);
    expect(t.nextEvents()).toStrictEqual([
      { type: 'grab', actorId: 'a1', phase: 'end' },
      { type: 'grab', actorId: 'b1', phase: 'begin' },
    ]);
  });
});
