/**
 * overlay/world (Story 4.4): picking an actor up with the left button and
 * dragging it. Pure logic, with the wanderer, the world and StageView
 * passed in: no DOM, so it is unit-tested under Node. canvas-input.ts
 * calls it with the mouse over what takes the mouse (client coordinates
 * are world coordinates).
 *
 * - `begin`, with the session key of the actor under the cursor (its hit
 *   area's key) and the cursor: finds its `actorId` in StageView's
 *   `actors` and picks it up (wander.ts's `grab`, at the world's stage
 *   time now), keeping its local origin's offset from the cursor, so it
 *   is carried by the point it was picked at instead of jumping to the
 *   cursor. Only then does the world send `grab` `begin` with its next
 *   tick. Nothing for a key not in StageView or an actor not placed. One
 *   held still (its release missed) is put down first, as `end` does.
 * - `move`: the held actor's origin to the cursor plus that offset
 *   (wander.ts clamps it into the wander area).
 * - `end`: puts it down where it is (wander.ts's `drop`) and the world
 *   sends `grab` `end`. Nothing when none is held, so a release after the
 *   drag already ended does no harm.
 * - `onView`: the held actor gone from StageView ends the drag as `end`
 *   does, so every `begin` has its `end`.
 * - The packs get only these events (pack-host, for a pack declaring API
 *   1.1), never the mouse events nor where the actor is.
 */
import type { SessionKey } from '../../shared/detection-events';
import type { StageView } from '../../shared/stage-view';
import type { WorldPoint } from './geometry';
import type { Wanderer } from './wander';
import type { World } from './world';

export interface GrabOptions {
  readonly wanderer: Pick<Wanderer, 'grab' | 'dragTo' | 'drop' | 'positions'>;
  readonly world: Pick<World, 'emit' | 'time'>;
  /** The latest StageView, if one has come. */
  readonly view: () => Pick<StageView, 'actors'> | undefined;
}

export interface Grab {
  /**
   * The left button went down on the actor of `sessionKey`, the cursor at
   * `point`. Returns whether it was picked up.
   */
  begin(sessionKey: SessionKey, point: WorldPoint): boolean;
  /** The cursor moved to `point` with the actor held. */
  move(point: WorldPoint): void;
  /** The left button went up (or was found up): the actor is put down. */
  end(): void;
  /** The `actorId` of the actor held now; undefined when none. */
  held(): string | undefined;
  /** Follows a StageView state: the held actor gone ends the drag. */
  onView(view: Pick<StageView, 'actors'>): void;
}

export function createGrab({ wanderer, world, view }: GrabOptions): Grab {
  /** The actor held, and its origin's offset from the cursor. */
  let holding: {
    readonly actorId: string;
    readonly offset: WorldPoint;
  } | null = null;

  function end(): void {
    if (holding === null) {
      return;
    }
    const { actorId } = holding;
    holding = null;
    wanderer.drop(actorId);
    world.emit({ type: 'grab', actorId, phase: 'end' });
  }

  return {
    begin(sessionKey, point) {
      end();
      const actorId = view()?.actors.find(
        (actor) => actor.sessionKey === sessionKey,
      )?.actorId;
      if (actorId === undefined) {
        return false;
      }
      const t = world.time();
      if (!wanderer.grab(actorId, t)) {
        return false;
      }
      // grab succeeds only for an actor the wanderer places.
      const origin = wanderer.positions(t).get(actorId) as WorldPoint;
      holding = {
        actorId,
        offset: { x: origin.x - point.x, y: origin.y - point.y },
      };
      world.emit({ type: 'grab', actorId, phase: 'begin' });
      return true;
    },

    move(point) {
      if (holding === null) {
        return;
      }
      wanderer.dragTo(holding.actorId, {
        x: point.x + holding.offset.x,
        y: point.y + holding.offset.y,
      });
    },

    end,

    held: () => holding?.actorId,

    onView(current) {
      const actorId = holding?.actorId;
      if (
        actorId !== undefined &&
        !current.actors.some((actor) => actor.actorId === actorId)
      ) {
        end();
      }
    },
  };
}
