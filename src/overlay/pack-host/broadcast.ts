/**
 * pack-host (Story 4.10, AD-18): which actors' states changed, tick by
 * tick: the `state-broadcast` events. Pure logic, so it is unit-tested
 * under Node; host.ts asks once a tick, whatever sandboxes there are, and
 * sends these events after the world's of that tick (`enter`, `leave`,
 * `grab`, `proximity`).
 *
 * - An actor whose state is not the one it had at the previous tick: one
 *   event with its state now, as StageView has it (never mapped through
 *   its character's `fallback`), in StageView's order. Only the two ticks
 *   count: what it went through between them, as while the stage is
 *   paused, is not sent.
 * - An actor seen for the first time: its state is only kept, for the next
 *   tick (a session changing character gets a new `actorId`, so its new
 *   actor is one too).
 * - An actor gone: its state is forgotten.
 */
import type { FrameEvent } from '../../shared/pack-api';
import type { StageActor } from '../../shared/pool';

export interface StateBroadcasts {
  /**
   * Once a tick: StageView's `actors`, in order, to this tick's
   * `state-broadcast` events (see the module comment).
   */
  update(
    actors: readonly Pick<StageActor, 'actorId' | 'state'>[],
  ): FrameEvent[];
}

export function createStateBroadcasts(): StateBroadcasts {
  /** Each actor's state at the previous tick. */
  let previous: ReadonlyMap<string, StageActor['state']> = new Map();

  return {
    update(actors) {
      const before = previous;
      previous = new Map(actors.map(({ actorId, state }) => [actorId, state]));
      return actors
        .filter(({ actorId, state }) => {
          const last = before.get(actorId);
          return last !== undefined && last !== state;
        })
        .map(
          ({ actorId, state }): FrameEvent => ({
            type: 'state-broadcast',
            actorId,
            state,
          }),
        );
    },
  };
}
