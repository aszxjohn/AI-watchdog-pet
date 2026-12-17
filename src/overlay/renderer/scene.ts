/**
 * overlay/renderer (Stories 3.6 to 3.9): what to draw this display frame,
 * worked out as plain data: no PixiJS and no DOM, so it is unit-tested
 * under Node. pixi-stage.ts draws it.
 *
 * - An actor is placed (sceneMembers; where: the `place` given, the
 *   overlay's being world/wander.ts's, Story 4.1, else world/layout.ts's
 *   row) when its pack is installed, its character is in StageView's
 *   `characters` and the pack's look (its manifest at the version
 *   installed) has come; one whose character is missing from `characters`
 *   (or from that manifest) is reported in `missing`, by pack, and drawn
 *   nowhere.
 * - A placed actor whose state maps (world/states.ts: in the character's
 *   `states` or its `fallback`) is drawn when its pack's latest valid
 *   draw, made by the version installed, has it: its sprite commands,
 *   ordered by `z` (ties keep the pack's order), its `bitmap` command, if
 *   any (Story 3.6's last part: checkDraw lets one an actor through, which
 *   pixi-stage.ts draws above its sprites), and its `particles` commands
 *   (its emitters, which particles.ts runs and pixi-stage.ts draws above
 *   the rest). An empty list draws nothing but the actor is there, with no
 *   placeholder; a draw that leaves it out (or no draw yet) draws nothing
 *   of it, with no placeholder either.
 * - A placed actor whose state does not map is drawn as the placeholder
 *   (Story 3.7, placeholder.ts: `placeholder` is its character's
 *   `hitbox`), whether or not its pack has drawn yet, and its pack's draw
 *   is not used, whatever it has: no sprite, no bitmap (pixi-stage.ts
 *   releases one it had up) and no particle (particleActorsOf() leaves it
 *   out, so particles.ts removes its emitters and their particles at once,
 *   as for an actor not drawn). Only its state now counts: once it maps
 *   again, the pack's latest draw is drawn, as at any change of state.
 *   So is every placed actor of a pack in trouble (Story 3.9, `troubled`:
 *   its sandbox failed, or was rebuilt and has not drawn yet), whatever
 *   its state, until the pack is out of trouble.
 * - Each drawn actor sits at its position, scaled by its 大小 (the `scale`
 *   fixed parameter), clipped to its manifest `bounds`. Actors are drawn
 *   by `y`, lower on the screen on top (ties keep StageView's order),
 *   placeholders among them; the one the user holds (Story 4.4, `held`:
 *   world/grab.ts) is drawn on top of them all, wherever it is.
 * - An actor of a pack declaring an API older than 1.1 (MOTION_API_VERSION:
 *   it gets no `motion`, so it is taken to draw facing left) that faces
 *   right (`facing`, world/wander.ts) is drawn mirrored left to right about
 *   its local origin (`mirrored`): its whole drawing, placeholder and
 *   `bounds` clip with it (pixi-stage.ts flips its container), and its
 *   `hitbox` and badge `anchor` (x → −x) too; the badge's text is not
 *   flipped. A 1.1 pack's actor is never mirrored: the pack draws the
 *   facing itself.
 * - A sprite: the image's top-left corner at `x`, `y` in the actor's local
 *   coordinates (base pixels); one image pixel is one base pixel times
 *   `scaleX`, `scaleY` (a negative one flips it about that corner), turned
 *   by `rotation` about that corner, at `alpha`. Left-out fields take
 *   SPRITE_COMMAND_DEFAULTS.
 * - A bitmap: its image's top-left corner at `x`, `y` in the actor's local
 *   coordinates, drawn `width` x `height` base pixels (whatever the
 *   image's own size).
 * - A drawn actor with at least one sprite on screen (its texture loaded:
 *   `ready`), or with a bitmap while pixi-stage.ts has a bitmap texture of
 *   it up (`bitmapReady`), or in the placeholder (always on screen: it
 *   loads nothing), takes the mouse over its manifest `hitbox` times its
 *   大小, at its position, named by its session key; the one drawn on top
 *   (the one held, if drawn) comes last (pointer.ts gives the last one
 *   under the cursor). Any other actor takes no mouse: not drawn, an empty
 *   list, only particles, or only sprites whose textures are still loading
 *   or failed, or only a bitmap not up yet, so nothing invisible catches a
 *   click. Particles never change an actor's area.
 * - Each actor drawn (placeholders and empty lists included) carries its
 *   name tag and state badge (Story 3.8, `badge`) unless its character's
 *   `badges` fixed parameter is off: its session's display name (its
 *   native id while it has none), state and confidence as StageView has
 *   them now, and its character's manifest `anchor`. An actor not drawn
 *   has none. The badges take no mouse: they never change `areas`.
 * - The scene's `resolution` is the canvas display's scaleFactor: what
 *   pixi-stage.ts paints the badges' text at; its `canvasWidth` is the
 *   world's width, which pixi-stage.ts keeps the badges within.
 * - What is in flight (Story 4.6, `projectiles`: world/projectiles.ts's) is
 *   drawn as it is given (projectile-layer.ts, above every actor and below
 *   the badges), clipped to no actor's `bounds`, and takes no mouse.
 * - While StageView's `power.paused` (Story 4.3: 暫停), the scene is empty,
 *   as with no actor: nothing drawn (no placeholder, particle, badge or
 *   anything in flight either) and nothing takes the mouse, so every click
 *   goes through.
 */
import {
  type SessionKey,
  splitSessionKey,
} from '../../shared/detection-events';
import {
  declaresAtLeast,
  type Facing,
  type LocalBox,
  type LocalPoint,
  MOTION_API_VERSION,
  type PackCharacter,
  SPRITE_COMMAND_DEFAULTS,
} from '../../shared/pack-api';
import type { StageCharacter, StageView } from '../../shared/stage-view';
import type { PackLook } from '../looks';
import type { PackDraw } from '../pack-host/host';
import type { ImageBitmapLike } from '../../shared/draw-size';
import type { BadgeContent } from './badges';
import type {
  DrawnCommand,
  ParticlesCommand,
  SpriteCommand,
} from '../pack-host/draw-rules';
import { packIdOf } from '../pack-host/rules';
import type { HitArea } from '../pointer';
import {
  rowLayout,
  type RowMember,
  type WorldPoint,
  type WorldSize,
} from '../world/layout';
import type { FlyingProjectile } from '../world/projectiles';
import { mappedState } from '../world/states';
import type { WanderMember, WorldRect } from '../world/wander';

/** One sprite to draw, every field given. */
export interface SceneSprite {
  /** The key in the pack's `assets`. */
  readonly asset: string;
  /** The spritesheet frame; undefined for an image. */
  readonly frame: string | undefined;
  readonly x: number;
  readonly y: number;
  readonly rotation: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly alpha: number;
}

/** One bitmap to draw (Story 3.6's last part). */
export interface SceneBitmap {
  readonly image: ImageBitmapLike;
  readonly x: number;
  readonly y: number;
  /** How wide and high it is drawn, in base pixels. */
  readonly width: number;
  readonly height: number;
}

/**
 * An actor's name tag and state badge (Story 3.8): what it shows, and
 * where.
 */
export interface SceneBadge extends BadgeContent {
  /**
   * Its character's manifest `anchor`, in the actor's local coordinates:
   * the tag's bottom middle, at the actor's 大小.
   */
  readonly anchor: LocalPoint;
}

/** One actor to draw. */
export interface SceneActor {
  readonly actorId: string;
  readonly sessionKey: SessionKey;
  readonly packId: string;
  /** The pack version its textures come from. */
  readonly version: string;
  /** Its local origin, in world coordinates (DIP). */
  readonly x: number;
  readonly y: number;
  /** Its 大小. */
  readonly scale: number;
  /** What it is clipped to, in its local coordinates. */
  readonly bounds: LocalBox;
  /** Its sprites, bottom first. */
  readonly sprites: readonly SceneSprite[];
  /** Its emitters: the `particles` commands of its latest draw, in order. */
  readonly emitters: readonly ParticlesCommand[];
  /** Its bitmap, when its latest draw has one (no key otherwise). */
  readonly bitmap?: SceneBitmap;
  /**
   * Its character's `hitbox`, when it is drawn as the placeholder (Story
   * 3.7; no key otherwise): then it has no sprite, emitter or bitmap.
   */
  readonly placeholder?: LocalBox;
  /**
   * Its name tag and state badge (Story 3.8); no key when its character's
   * `badges` fixed parameter is off.
   */
  readonly badge?: SceneBadge;
  /**
   * Drawn mirrored left to right about its local origin (Story 4.1: a 1.0
   * pack's actor facing right); no key otherwise. Its sprites, bitmap,
   * emitters, placeholder and `bounds` are as the pack and manifest give
   * them (pixi-stage.ts flips its container); its badge's `anchor` and its
   * area that takes the mouse are mirrored already.
   */
  readonly mirrored?: true;
}

/** What to draw this display frame. */
export interface Scene {
  /** The actors drawn, bottom first. */
  readonly actors: readonly SceneActor[];
  /**
   * The canvas display's scaleFactor: the device pixels to the DIP the
   * badges' text is painted at. 1 in a scene with no actor (the canvas not
   * placed yet, or no actor on it).
   */
  readonly resolution: number;
  /**
   * The canvas's width, DIP (StageView `canvas.bounds`): the badges are
   * kept within it. 0 in a scene with no actor.
   */
  readonly canvasWidth: number;
  /**
   * What is in flight (Story 4.6), in the order fired; none in a scene with
   * no actor.
   */
  readonly projectiles: readonly FlyingProjectile[];
  /** What takes the mouse, top last. */
  readonly areas: readonly HitArea<SessionKey>[];
  /**
   * The installed packs with an actor whose character the stage has no
   * values for (StageView's `characters`, or the pack's manifest).
   */
  readonly missing: ReadonlySet<string>;
}

export interface SceneInput {
  readonly view: Pick<
    StageView,
    'actors' | 'characters' | 'packs' | 'canvas' | 'power'
  >;
  /** The look of the version of a pack installed now, once it came. */
  readonly look: (packId: string) => PackLook | undefined;
  /** A pack's latest valid draw. */
  readonly draw: (packId: string) => PackDraw | undefined;
  /** Whether a sprite's texture is there to draw it with (textures.ts). */
  readonly ready: (
    packId: string,
    version: string,
    asset: string,
    frame: string | undefined,
  ) => boolean;
  /**
   * Whether pixi-stage.ts has a bitmap texture of `actorId` up (from the
   * previous frame); none by default.
   */
  readonly bitmapReady?: (actorId: string) => boolean;
  /**
   * Whether a pack's actors are drawn as the placeholder whatever their
   * state (Story 3.9, pack-host's troubled()). No default: the overlay
   * cannot leave it out by mistake.
   */
  readonly troubled: (packId: string) => boolean;
  /**
   * Where the actors stand (world/layout.ts's row by default; the overlay
   * gives world/wander.ts's, Story 4.1). One with no position is not drawn.
   */
  readonly place?: (
    world: WorldSize,
    members: readonly RowMember<string>[],
  ) => ReadonlyMap<string, WorldPoint>;
  /**
   * Which way an actor faces (world/wander.ts, Story 4.1); `left` for
   * every actor by default.
   */
  readonly facing?: (actorId: string) => Facing;
  /**
   * The `actorId` of the actor the user holds (Story 4.4, world/grab.ts),
   * drawn on top of every other actor; none by default.
   */
  readonly held?: string | undefined;
  /**
   * What is in flight now (Story 4.6, world/projectiles.ts), in the order
   * fired; nothing by default.
   */
  readonly projectiles?: readonly FlyingProjectile[];
}

/** A sprite command with every field given. */
export function sceneSprite(command: SpriteCommand): SceneSprite {
  return {
    asset: command.asset,
    frame: command.frame,
    x: command.x,
    y: command.y,
    rotation: command.rotation ?? SPRITE_COMMAND_DEFAULTS.rotation,
    scaleX: command.scaleX ?? SPRITE_COMMAND_DEFAULTS.scaleX,
    scaleY: command.scaleY ?? SPRITE_COMMAND_DEFAULTS.scaleY,
    alpha: command.alpha ?? SPRITE_COMMAND_DEFAULTS.alpha,
  };
}

/** The sprite commands of `commands` as sprites, ordered by `z` (stable). */
export function sceneSprites(commands: readonly DrawnCommand[]): SceneSprite[] {
  return commands
    .filter((command) => command.type === 'sprite')
    .map((command, index) => ({
      command,
      index,
      z: command.z ?? SPRITE_COMMAND_DEFAULTS.z,
    }))
    .sort((a, b) => a.z - b.z || a.index - b.index)
    .map(({ command }) => sceneSprite(command));
}

/** The bitmap command of `commands`, as a bitmap to draw, if it has one. */
export function sceneBitmap(
  commands: readonly DrawnCommand[],
): SceneBitmap | undefined {
  const command = commands.find((each) => each.type === 'bitmap');
  return command === undefined
    ? undefined
    : {
        image: command.image,
        x: command.x,
        y: command.y,
        width: command.width,
        height: command.height,
      };
}

/**
 * The actors of `scene` drawn with their pack's draw, for particles.ts:
 * the placeholders (Story 3.7) are left out, so their emitters and
 * particles go at once, as an actor's not drawn do.
 */
export function particleActorsOf(scene: Scene): SceneActor[] {
  return scene.actors.filter((actor) => actor.placeholder === undefined);
}

/**
 * Where `box` (in an actor's local coordinates) is in the world: × the
 * actor's `scale`, its local origin at `origin`.
 */
export function worldBoxOf(
  origin: WorldPoint,
  box: LocalBox,
  scale: number,
): WorldRect {
  return {
    x: origin.x + box.x * scale,
    y: origin.y + box.y * scale,
    width: box.width * scale,
    height: box.height * scale,
  };
}

/**
 * What takes the mouse for an actor: its `hitbox` × `scale` at its place
 * (buildScene passes placedHitbox()).
 */
export function hitAreaOf(
  actor: Pick<SceneActor, 'sessionKey' | 'x' | 'y' | 'scale'>,
  hitbox: LocalBox,
): HitArea<SessionKey> {
  return { key: actor.sessionKey, ...worldBoxOf(actor, hitbox, actor.scale) };
}

const EMPTY: Scene = Object.freeze({
  actors: [],
  resolution: 1,
  canvasWidth: 0,
  projectiles: [],
  areas: [],
  missing: new Set<string>(),
});

/**
 * What `actor`'s badge shows (Story 3.8): its display name, or its native
 * id while it has none (as the sessions panel names it), state and
 * confidence.
 */
export function badgeContentOf(
  actor: Pick<
    StageView['actors'][number],
    'sessionKey' | 'state' | 'confidence' | 'displayName'
  >,
): BadgeContent {
  return {
    name: actor.displayName ?? splitSessionKey(actor.sessionKey).nativeId,
    state: actor.state,
    confidence: actor.confidence,
  };
}

/**
 * An actor the stage can place (sceneMembers), with what placing it
 * (world/layout.ts, world/wander.ts: `key` is its `actorId`) and drawing it
 * needs.
 */
export interface SceneMember extends RowMember<string>, WanderMember {
  readonly bounds: LocalBox;
  /** Its character's `badges` fixed parameter. */
  readonly badges: boolean;
  readonly actor: StageView['actors'][number];
  readonly look: PackLook;
  readonly character: PackCharacter;
}

/** The actors the stage can place, and the packs with one it cannot. */
export interface SceneMembers {
  /** In StageView's order. */
  readonly members: readonly SceneMember[];
  /**
   * The installed packs with an actor whose character the stage has no
   * values for (StageView's `characters`, or the pack's manifest).
   */
  readonly missing: ReadonlySet<string>;
}

/**
 * The actors of `view` the stage can place (see the module comment): its
 * pack installed and compatible, its character in StageView's `characters`
 * and in the pack's look, which has come at the version installed. Whether
 * it is drawn as the placeholder, or its pack is in trouble, does not
 * matter here. buildScene places these, and the overlay hands them to
 * world/wander.ts each tick (Story 4.1).
 */
export function sceneMembers(
  view: Pick<StageView, 'actors' | 'characters' | 'packs'>,
  look: (packId: string) => PackLook | undefined,
): SceneMembers {
  const installed = new Map(
    view.packs.installed.map((pack) => [pack.id, pack]),
  );
  const missing = new Set<string>();
  const members: SceneMember[] = [];
  for (const actor of view.actors) {
    const packId = packIdOf(actor.characterKey);
    const pack = installed.get(packId);
    if (pack === undefined || !pack.compatibility.compatible) {
      // pack-host logs these: they get no sandbox.
      continue;
    }
    const values: StageCharacter | undefined =
      view.characters[actor.characterKey];
    if (values === undefined) {
      missing.add(packId);
      continue;
    }
    const packLook = look(packId);
    if (packLook === undefined || packLook.version !== pack.version) {
      continue;
    }
    const character = packLook.character(
      actor.characterKey.slice(packId.length + 1),
    );
    if (character === undefined) {
      missing.add(packId);
      continue;
    }
    members.push({
      key: actor.actorId,
      bounds: character.bounds,
      hitbox: character.hitbox,
      scale: values.fixed.scale,
      badges: values.fixed.badges,
      wander: values.fixed.wander,
      actor,
      look: packLook,
      character,
    });
  }
  return { members, missing };
}

/** `box` mirrored left to right about the local origin. */
export function mirrorBox(box: LocalBox): LocalBox {
  return { ...box, x: -box.x - box.width };
}

/** `point` mirrored left to right about the local origin (never −0). */
export function mirrorPoint(point: LocalPoint): LocalPoint {
  return { ...point, x: 0 - point.x };
}

/**
 * Whether the stage mirrors an actor of `look`'s pack facing `facing`: a
 * pack before 1.1 cannot know the facing (see the module comment).
 */
export function stageMirrors(
  look: Pick<PackLook, 'manifest'>,
  facing: Facing,
): boolean {
  return (
    facing === 'right' &&
    !declaresAtLeast(look.manifest.apiVersion, MOTION_API_VERSION)
  );
}

/**
 * The hitbox `member` takes the mouse with, and touches other actors with
 * (Story 4.5, world/proximity.ts), facing `facing`: its character's,
 * mirrored while the stage mirrors it (a 1.0 pack's actor facing right).
 */
export function placedHitbox(
  member: Pick<SceneMember, 'look' | 'character'>,
  facing: Facing,
): LocalBox {
  return stageMirrors(member.look, facing)
    ? mirrorBox(member.character.hitbox)
    : member.character.hitbox;
}

/** The scene for `input` (see the module comment). */
export function buildScene({
  view,
  look,
  draw,
  ready,
  bitmapReady = () => false,
  troubled,
  place = rowLayout,
  facing = () => 'left',
  held,
  projectiles = [],
}: SceneInput): Scene {
  const { canvas } = view;
  // 暫停 (Story 4.3): nothing drawn, nothing takes the mouse.
  if (
    view.power.paused === true ||
    canvas === null ||
    view.actors.length === 0
  ) {
    return EMPTY;
  }
  const { members, missing } = sceneMembers(view, look);
  const placed = place(canvas.bounds, members);
  const drawn: { readonly actor: SceneActor; readonly hitbox: LocalBox }[] = [];
  for (const member of members) {
    const at = placed.get(member.key);
    if (at === undefined) {
      continue;
    }
    const { actor, character } = member;
    const { packId, version } = member.look;
    // A pack before 1.1 cannot know the facing: the stage mirrors it.
    const side = facing(actor.actorId);
    const mirrored = stageMirrors(member.look, side);
    const hitbox = placedHitbox(member, side);
    const placedActor = {
      actorId: actor.actorId,
      sessionKey: actor.sessionKey,
      packId,
      version,
      x: at.x,
      y: at.y,
      scale: member.scale,
      bounds: member.bounds,
      ...(member.badges
        ? {
            badge: {
              ...badgeContentOf(actor),
              anchor: mirrored
                ? mirrorPoint(character.anchor)
                : character.anchor,
            },
          }
        : {}),
      ...(mirrored ? { mirrored: true as const } : {}),
    };
    if (mappedState(character, actor.state) === null || troubled(packId)) {
      // The placeholder; the pack's draw is not used, whatever it has.
      drawn.push({
        actor: {
          ...placedActor,
          sprites: [],
          emitters: [],
          placeholder: character.hitbox,
        },
        hitbox,
      });
      continue;
    }
    const latest = draw(packId);
    const commands =
      latest?.version === version
        ? latest.actors.get(actor.actorId)
        : undefined;
    if (commands === undefined) {
      continue;
    }
    const bitmap = sceneBitmap(commands);
    drawn.push({
      actor: {
        ...placedActor,
        sprites: sceneSprites(commands),
        emitters: commands.filter((command) => command.type === 'particles'),
        ...(bitmap === undefined ? {} : { bitmap }),
      },
      hitbox,
    });
  }
  // The one held on top, the others by y, lower on top;
  // Array.prototype.sort is stable.
  const onTop = (actorId: string): number => (actorId === held ? 1 : 0);
  drawn.sort(
    (a, b) =>
      onTop(a.actor.actorId) - onTop(b.actor.actorId) || a.actor.y - b.actor.y,
  );
  return {
    actors: drawn.map(({ actor }) => actor),
    resolution: canvas.scaleFactor,
    canvasWidth: canvas.bounds.width,
    projectiles,
    areas: drawn
      .filter(
        ({ actor }) =>
          actor.placeholder !== undefined ||
          actor.sprites.some((sprite) =>
            ready(actor.packId, actor.version, sprite.asset, sprite.frame),
          ) ||
          (actor.bitmap !== undefined && bitmapReady(actor.actorId)),
      )
      .map(({ actor, hitbox }) => hitAreaOf(actor, hitbox)),
    missing,
  };
}
