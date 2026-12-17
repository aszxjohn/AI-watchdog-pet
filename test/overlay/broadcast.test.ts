/**
 * pack-host (Story 4.10): the `state-broadcast` events (broadcast.ts), from
 * StageView's actors, tick by tick. Which packs get them, next to the
 * world's events and the `frame`'s own states, is pack-host-draw.test.ts's
 * and stage-messages.test.ts's.
 */
import { describe, expect, it } from 'vitest';
import { createStateBroadcasts } from '../../src/overlay/pack-host/broadcast';
import type { FrameEvent } from '../../src/shared/pack-api';
import type { StateCode } from '../../src/shared/states';

/** The actors of one tick, `[actorId, state]` each, in StageView's order. */
type Stage = readonly (readonly [string, StateCode])[];

/** The events of each tick, one tracker over all of them. */
function ticks(...stages: readonly Stage[]): FrameEvent[][] {
  const broadcasts = createStateBroadcasts();
  return stages.map((stage) =>
    broadcasts.update(stage.map(([actorId, state]) => ({ actorId, state }))),
  );
}

function changed(actorId: string, state: StateCode): FrameEvent {
  return { type: 'state-broadcast', actorId, state };
}

describe('I/O matrix', () => {
  it('狀態改變: an actor with another state than at the previous tick is one event with its state now; several at once come in StageView’s order', () => {
    expect(
      ticks(
        [
          ['b', 'working'],
          ['a', 'working'],
          ['c', 'working'],
        ],
        [
          ['b', 'working'],
          ['a', 'error'],
          ['c', 'working'],
        ],
        [
          ['b', 'done'],
          ['a', 'working'],
          ['c', 'working'],
        ],
      ),
    ).toStrictEqual([
      [],
      [changed('a', 'error')],
      [changed('b', 'done'), changed('a', 'working')],
    ]);
  });

  it('沒變: a state that stays is not sent, nor sent again after its change', () => {
    expect(
      ticks(
        [['a', 'working']],
        [['a', 'working']],
        [['a', 'done']],
        [['a', 'done']],
      ),
    ).toStrictEqual([[], [], [changed('a', 'done')], []]);
  });

  it('進場: the state an actor comes on stage with is not sent; its first change after is', () => {
    expect(
      ticks(
        [['a', 'working']],
        [
          ['a', 'working'],
          ['b', 'thinking'],
        ],
        [
          ['a', 'working'],
          ['b', 'done'],
        ],
      ),
    ).toStrictEqual([[], [], [changed('b', 'done')]]);
  });

  it('換角色: a new actorId in the place of the old one sends neither’s state, though it is another one', () => {
    expect(ticks([['old', 'working']], [['new', 'error']])).toStrictEqual([
      [],
      [],
    ]);
  });

  it('離場: an actor that leaves sends nothing and its state is forgotten, so the same id seen again is as new', () => {
    expect(
      ticks(
        [
          ['a', 'working'],
          ['b', 'working'],
        ],
        [['a', 'working']],
        [
          ['a', 'working'],
          ['b', 'done'],
        ],
      ),
    ).toStrictEqual([[], [], []]);
  });
});
