/**
 * overlay/world (Story 4.1): the overlay's wiring of wandering
 * (wander.ts), with the wanderer, the pack host, StageView and the looks
 * passed in, so it is unit-tested under Node (as context-loss.ts's
 * createContextStage is). overlay/main.ts only calls it.
 *
 * - At each world tick, first the actors move on to its stage time: within
 *   the canvas display's work area (wanderAreaOf), those renderer/scene.ts
 *   can place (sceneMembers) wandering and every actor on StageView's stage
 *   kept. Then the pack host hears the tick, so a `frame`'s `motion` is
 *   this tick's. With no StageView yet or the canvas not placed, nobody
 *   moves (they keep their places) and the pack host still hears the tick.
 *   It hears it even if wandering throws; the throw then goes on to the
 *   world, which logs it.
 * - Each display frame places the actors where the wanderer has them at
 *   the world's stage time then (which stands still while paused, so they
 *   do too) and faces them as it last said (`left` for one it has not
 *   placed), and says which one the user holds (Story 4.4, grab.ts's
 *   `held`), which renderer/scene.ts draws on top.
 */
import type { StageView } from '../../shared/stage-view';
import type { PackLook } from '../looks';
import type { PackHost } from '../pack-host/host';
import { sceneMembers, type SceneInput } from '../renderer/scene';
import { wanderAreaOf, type Wanderer } from './wander';
import type { WorldTick } from './world';

export interface WanderStageOptions {
  readonly wanderer: Wanderer;
  /** Hears each tick once the actors moved; none without the preload API. */
  readonly packHost: Pick<PackHost, 'tick'> | undefined;
  /** The latest StageView, if one has come. */
  readonly view: () =>
    | Pick<StageView, 'actors' | 'characters' | 'packs' | 'canvas'>
    | undefined;
  /** The look of the version of a pack installed now, once it came. */
  readonly look: (packId: string) => PackLook | undefined;
  /** The world's stage time now (world.ts's time()). */
  readonly time: () => number;
  /**
   * The `actorId` of the actor the user holds now (grab.ts's `held`), if
   * any. No default: the overlay cannot leave it out by mistake.
   */
  readonly held: () => string | undefined;
}

export interface WanderStage {
  /** The world's `onTick`. */
  onTick(tick: WorldTick): void;
  /** buildScene's `place`, `facing` and `held`, for one display frame. */
  placing(): Required<Pick<SceneInput, 'place' | 'facing'>> &
    Pick<SceneInput, 'held'>;
}

export function createWanderStage({
  wanderer,
  packHost,
  view,
  look,
  time,
  held,
}: WanderStageOptions): WanderStage {
  function wander(t: number): void {
    const current = view();
    if (current === undefined || current.canvas === null) {
      return;
    }
    wanderer.step(
      t,
      wanderAreaOf(current.canvas),
      sceneMembers(current, look).members,
      new Set(current.actors.map((actor) => actor.actorId)),
    );
  }

  return {
    onTick(tick) {
      try {
        wander(tick.t);
      } finally {
        packHost?.tick(tick);
      }
    },

    placing() {
      return {
        place: () => wanderer.positions(time()),
        facing: (actorId) => wanderer.motion(actorId)?.facing ?? 'left',
        held: held(),
      };
    },
  };
}
