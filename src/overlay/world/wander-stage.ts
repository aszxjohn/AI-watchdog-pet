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
 *   wandering throws, with the tick's own events and the `interact` ones
 *   waiting only; the throw then goes on to the world, which logs it.
 * - A pack's `stage.fire` (onCall, Story 4.6, once the pack host let it
 *   through) is fired at once, at the world's stage time then, from its
 *   `from` × 大小 at its actor's place (projectiles.ts): `from` and `angle`
 *   mirrored with the actor while the stage mirrors it (a 1.0 pack's facing
 *   right), at the middle of its `target`'s hitbox then, with the image of
 *   the manifest projectile its `object` names (a spritesheet's first
 *   frame) if that is there. Nothing for an actor not placed now. After
 *   `proximity`, each tick moves what is in flight on over the canvas
 *   against those same hitboxes, and its `hit` events follow the
 *   `proximity` ones. With no actor on stage all of it is gone, at that
 *   tick or (paused, no tick comes) display frame.
 * - Each display frame places the actors where the wanderer has them at
 *   the world's stage time then (which stands still while paused, so they
 *   do too) and faces them as it last said (`left` for one it has not
 *   placed), and says which one the user holds (Story 4.4, grab.ts's
 *   `held`), which renderer/scene.ts draws on top, and where what is in
 *   flight is at that time too.
 * - The packs' `stage.hold` and `stage.face` calls (Story 4.8), already
 *   checked by the pack host (an actor of the pack's own), go to the
 *   wanderer. A pack's sandbox gone, its actors on StageView's stage are
 *   on hold no longer: the one built next does not know what the last one
 *   asked for.
 * - A pack's `stage.interact` (onCall, Story 4.11, once the pack host let
 *   it through within its actor's limit) is judged at once, where the
 *   actors are at the world's stage time then (targets.ts's
 *   interactTargets, over the same bodies as `proximity`): nothing for an
 *   actor not placed now or not of the pack that calls. Its `interact`
 *   events, one for each target reached in the order named, wait for the
 *   next tick and follow its `hit` ones (even if wandering throws); at
 *   most FRAME_EVENTS_MAX wait, the oldest going first.
 */
import { FRAME_EVENTS_MAX } from '../../shared/constants';
import {
  type FrameEvent,
  projectileOf,
  type StageCall,
  type StageCallOf,
} from '../../shared/pack-api';
import type { StageView } from '../../shared/stage-view';
import type { PackLook } from '../looks';
import type { PackHost } from '../pack-host/host';
import { actorsByPack } from '../pack-host/rules';
import {
  mirrorBox,
  mirrorPoint,
  placedHitbox,
  type SceneInput,
  type SceneMember,
  sceneMembers,
  stageMirrors,
  worldBoxOf,
} from '../renderer/scene';
import {
  createProjectiles,
  directionOf,
  type ProjectileImage,
} from './projectiles';
import { createProximity, type ProximityBody } from './proximity';
import { centreOf, findTarget, interactTargets } from './targets';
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
  /**
   * Whether the texture of a pack version's `asset` (a spritesheet's
   * `frame`) is there to draw with (textures.ts). No default: the overlay
   * cannot leave it out by mistake.
   */
  readonly imageReady: (
    packId: string,
    version: string,
    asset: string,
    frame: string | undefined,
  ) => boolean;
  /** Picks the generic objects: in [0, 1); Math.random by default. */
  readonly random?: () => number;
}

export interface WanderStage {
  /** The world's `onTick`. */
  onTick(tick: WorldTick): void;
  /**
   * The pack host's `onCall`: `call`, from one of `packId`'s actors. Its
   * `stage.fire` is fired; its `stage.hold` and `stage.face` act on its
   * actor; its `stage.interact`'s events go with the next tick; any other
   * call does nothing here.
   */
  onCall(packId: string, call: StageCall): void;
  /**
   * buildScene's `place`, `facing`, `held` and `projectiles`, for one
   * display frame.
   */
  placing(): Required<Pick<SceneInput, 'place' | 'facing' | 'projectiles'>> &
    Pick<SceneInput, 'held'>;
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
  imageReady,
  random,
}: WanderStageOptions): WanderStage {
  const proximity = createProximity();
  const projectiles = createProjectiles(random === undefined ? {} : { random });
  /** `interact` events waiting for the next tick, in the order made. */
  let interacts: FrameEvent[] = [];

  /** Whether `image` is there to draw with now. */
  function isUp({ packId, version, asset, frame }: ProjectileImage): boolean {
    return imageReady(packId, version, asset, frame);
  }

  /** `asset` of `from`'s pack, if it is there; a spritesheet's first frame. */
  function imageOf(from: PackLook, asset: string): ProjectileImage | null {
    const { packId, version } = from;
    const [frame] = from.frames(asset) ?? [];
    const image = { packId, version, asset, frame };
    return isUp(image) ? image : null;
  }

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
   * Moves the actors, and what is in flight, on to stage time `t`, and
   * answers this tick's `proximity` and `hit` events (see the module
   * comment).
   */
  function moveOn(t: number): FrameEvent[] {
    const current = view();
    if (current === undefined) {
      return [];
    }
    const onStage = current.actors.map((actor) => actor.actorId);
    if (onStage.length === 0) {
      projectiles.clear();
    }
    if (current.canvas === null) {
      return proximity.update(onStage, []);
    }
    const { members } = sceneMembers(current, look);
    wanderer.step(t, wanderAreaOf(current.canvas), members, new Set(onStage));
    const bodies = bodiesOf(members, t);
    return [
      ...proximity.update(onStage, bodies),
      ...projectiles.step(t, current.canvas.bounds, bodies, isUp),
    ];
  }

  /**
   * Judges `packId`'s `call` where the actors are now, and keeps its
   * events for the next tick (see the module comment).
   */
  function interact(
    packId: string,
    call: StageCallOf<'stage.interact'>,
    current: NonNullable<ReturnType<WanderStageOptions['view']>>,
  ): void {
    const { actorId, kind, targets } = call;
    const { members } = sceneMembers(current, look);
    if (
      !members.some(
        (member) => member.key === actorId && member.look.packId === packId,
      )
    ) {
      return;
    }
    const bodies = bodiesOf(members, time());
    const from = bodies.find((body) => body.actorId === actorId);
    if (from === undefined) {
      return;
    }
    const facing = wanderer.motion(actorId)?.facing ?? 'left';
    for (const { targetId, side } of interactTargets(
      bodies,
      from,
      facing,
      targets,
      kind,
    )) {
      interacts.push({ type: 'interact', actorId, targetId, kind, side });
    }
    if (interacts.length > FRAME_EVENTS_MAX) {
      interacts = interacts.slice(-FRAME_EVENTS_MAX);
    }
  }

  return {
    onTick(tick) {
      let found: FrameEvent[] = [];
      try {
        found = moveOn(tick.t);
      } finally {
        const added = [...found, ...interacts];
        interacts = [];
        packHost?.tick(
          added.length === 0
            ? tick
            : { t: tick.t, events: [...tick.events, ...added] },
        );
      }
    },

    onCall(packId, call) {
      if (call.type === 'stage.hold') {
        wanderer.hold(call.actorId, call.on);
        return;
      }
      if (call.type === 'stage.face') {
        wanderer.face(call.actorId, call.direction, time());
        return;
      }
      const current = view();
      if (call.type === 'stage.interact') {
        if (current !== undefined) {
          interact(packId, call, current);
        }
        return;
      }
      if (call.type !== 'stage.fire' || current === undefined) {
        return;
      }
      const t = time();
      const { actorId } = call;
      const { members } = sceneMembers(current, look);
      const shooter = members.find(
        (member) => member.key === actorId && member.look.packId === packId,
      );
      const at = wanderer.positions(t).get(actorId);
      if (shooter === undefined || at === undefined) {
        return;
      }
      const { scale } = shooter;
      const facing = wanderer.motion(actorId)?.facing ?? 'left';
      // A pack before 1.1 cannot know the facing: the stage mirrors it.
      const mirrored = stageMirrors(shooter.look, facing);
      const point = mirrored ? mirrorPoint(call.from) : call.from;
      const from = { x: at.x + point.x * scale, y: at.y + point.y * scale };
      const target = findTarget(bodiesOf(members, t), actorId, call.target);
      const projectile =
        call.object === undefined
          ? undefined
          : projectileOf(shooter.look.manifest, call.object);
      projectiles.launch(
        {
          actorId,
          from,
          direction: directionOf({
            from,
            target: target === undefined ? undefined : centreOf(target.hitbox),
            angle:
              mirrored && call.angle !== undefined
                ? 180 - call.angle
                : call.angle,
            facing,
          }),
          scale,
          speed: projectile?.speed,
          range: projectile?.range,
          image:
            projectile === undefined
              ? null
              : imageOf(shooter.look, projectile.asset),
        },
        t,
      );
    },

    placing() {
      if (view()?.actors.length === 0) {
        projectiles.clear();
      }
      return {
        place: () => wanderer.positions(time()),
        facing: (actorId) => wanderer.motion(actorId)?.facing ?? 'left',
        held: held(),
        projectiles: projectiles.flying(time()),
      };
    },

    onSandboxGone(packId) {
      const own = actorsByPack(view()?.actors ?? []).get(packId) ?? [];
      for (const actorId of own) {
        wanderer.hold(actorId, false);
      }
    },
  };
}
