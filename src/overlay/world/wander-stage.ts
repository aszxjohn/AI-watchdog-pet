/**
 * overlay/world (Story 4.1): the overlay's wiring of wandering
 * (wander.ts), with the wanderer, the pack host, StageView and the looks
 * passed in, so it is unit-tested under Node (as context-loss.ts's
 * createContextStage is). overlay/main.ts only calls it.
 *
 * - At each world tick, first the actors move on to its stage time: within
 *   the canvas display's work area (wanderAreaOf), those renderer/scene.ts
 *   can place (sceneMembers) wandering and every actor on StageView's stage
 *   kept. Then (Story 4.5) the same members, where the wanderer has them
 *   now and facing as it says, go to proximity.ts, each with its hitbox as
 *   it takes the mouse (scene.ts's placedHitbox: a 1.0 pack's actor facing
 *   right mirrored) and its character's `near` boxes (mirrored while it
 *   faces right, whatever its pack's API), both × 大小 at its place; the
 *   `proximity` events it answers follow the tick's own. Then the pack host
 *   hears the tick, so a `frame`'s `motion` and events are this tick's.
 *   With no StageView yet or the canvas not placed, nobody moves (they keep
 *   their places), no pairing begins or ends but for an actor gone from the
 *   stage, and the pack host still hears the tick. It hears it even if
 *   wandering throws, with the tick's own events only; the throw then goes
 *   on to the world, which logs it.
 * - Each display frame places the actors where the wanderer has them at
 *   the world's stage time then (which stands still while paused, so they
 *   do too) and faces them as it last said (`left` for one it has not
 *   placed), and says which one the user holds (Story 4.4, grab.ts's
 *   `held`), which renderer/scene.ts draws on top.
 * - The packs' `stage.hold` and `stage.face` calls (Story 4.8), already
 *   checked by the pack host (an actor of the pack's own), go to the
 *   wanderer. A pack's sandbox gone, its actors on StageView's stage are
 *   on hold no longer: the one built next does not know what the last one
 *   asked for.
 */
import type { FrameEvent, StageCall } from '../../shared/pack-api';
import type { StageView } from '../../shared/stage-view';
import type { PackLook } from '../looks';
import type { PackHost } from '../pack-host/host';
import { actorsByPack } from '../pack-host/rules';
import {
  mirrorBox,
  placedHitbox,
  type SceneInput,
  type SceneMember,
  sceneMembers,
  worldBoxOf,
} from '../renderer/scene';
import { createProximity, type ProximityBody } from './proximity';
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
  /**
   * The pack host's `onCall`: a pack's `stage.hold` or `stage.face` acts on
   * its actor; any other call does nothing here.
   */
  onCall(packId: string, call: StageCall): void;
  /** The pack host's `onSandboxGone`: the pack's actors are on hold no longer. */
  onSandboxGone(packId: string): void;
}

export function createWanderStage({
  wanderer,
  packHost,
  view,
  look,
  time,
  held,
}: WanderStageOptions): WanderStage {
  const proximity = createProximity();

  /**
   * The bodies of `members` (proximity.ts) where the wanderer has them at
   * stage time `t`.
   */
  function bodiesOf(
    members: readonly SceneMember[],
    t: number,
  ): ProximityBody[] {
    const placed = wanderer.positions(t);
    const bodies: ProximityBody[] = [];
    for (const member of members) {
      const at = placed.get(member.key);
      if (at === undefined) {
        continue;
      }
      const facing = wanderer.motion(member.key)?.facing ?? 'left';
      bodies.push({
        actorId: member.key,
        hitbox: worldBoxOf(at, placedHitbox(member, facing), member.scale),
        near: (member.character.near ?? []).map((box) =>
          worldBoxOf(
            at,
            facing === 'right' ? mirrorBox(box) : box,
            member.scale,
          ),
        ),
      });
    }
    return bodies;
  }

  /**
   * Moves the actors on to stage time `t`, and answers this tick's
   * `proximity` events (see the module comment).
   */
  function moveOn(t: number): FrameEvent[] {
    const current = view();
    if (current === undefined) {
      return [];
    }
    const onStage = current.actors.map((actor) => actor.actorId);
    if (current.canvas === null) {
      return proximity.update(onStage, []);
    }
    const { members } = sceneMembers(current, look);
    wanderer.step(t, wanderAreaOf(current.canvas), members, new Set(onStage));
    return proximity.update(onStage, bodiesOf(members, t));
  }

  return {
    onTick(tick) {
      let events = tick.events;
      try {
        const found = moveOn(tick.t);
        if (found.length > 0) {
          events = [...tick.events, ...found];
        }
      } finally {
        packHost?.tick(events === tick.events ? tick : { t: tick.t, events });
      }
    },

    placing() {
      return {
        place: () => wanderer.positions(time()),
        facing: (actorId) => wanderer.motion(actorId)?.facing ?? 'left',
        held: held(),
      };
    },

    onCall(packId, call) {
      if (call.type === 'stage.hold') {
        wanderer.hold(call.actorId, call.on);
      } else if (call.type === 'stage.face') {
        wanderer.face(call.actorId, call.direction, time());
      }
    },

    onSandboxGone(packId) {
      const own = actorsByPack(view()?.actors ?? []).get(packId) ?? [];
      for (const actorId of own) {
        wanderer.hold(actorId, false);
      }
    },
  };
}
