import { z } from '../zod-setup';
import { idSchema } from './common';
import { localPointSchema } from './manifest';
import { actorIdSchema, INTERACT_KINDS, type InteractKind } from './messages';

/**
 * The `stage.*` calls a pack makes that reach the stage as messages (API
 * 1.0, Story 3.5): the Worker bootstrap turns each call on `stage` into one
 * of these and the stage checks it here. Besides these, a pack sends only
 * `draw` (draw.ts). `stage.random` and `stage.canvas` stay inside the
 * sandbox and send nothing.
 *
 * The stage drops a whole call whose `actorId` is not one of the pack's
 * actors. `fire`, `hold`, `face` and `move` act on the world
 * (overlay/world, Stories 4.6, 4.8 and 4.9); `interact` sends `interact`
 * events (Story 4.11).
 */

/** `stage.log(…)`: one line for the run log; the stage adds the pack id. */
export const stageLogCallSchema = z.strictObject({
  type: z.literal('stage.log'),
  text: z.string(),
});

/**
 * `stage.fire(fromActorId, { from, object, angle, target })` (Story 4.6):
 * one of the pack's actors fires something in a straight line. Without a
 * valid `from` the stage drops the whole call.
 */
export const stageFireCallSchema = z.strictObject({
  type: z.literal('stage.fire'),
  actorId: actorIdSchema,
  /** Where it starts, in `actorId`'s local coordinates. */
  from: localPointSchema,
  /**
   * A `projectiles` key. Any string passes: one that is not a key of the
   * pack's, like none at all, fires a generic object of the stage's.
   */
  object: z.string().exactOptional(),
  /** Degrees, 0 to the right, 90 down; used when there is no `target`. */
  angle: z.number().exactOptional(),
  /**
   * The actor (any pack's) it is aimed at. One that is not on stage counts
   * as none: then by `angle`, then the way `actorId` faces.
   */
  target: actorIdSchema.exactOptional(),
});

/**
 * `stage.hold(actorId, on)`: the actor stays put (true) or wanders again
 * (false). The user holding it with the mouse, or having its wandering off,
 * comes first; the last `on` counts once neither is so.
 */
export const stageHoldCallSchema = z.strictObject({
  type: z.literal('stage.hold'),
  actorId: actorIdSchema,
  on: z.boolean(),
});

/** Which way `stage.face` turns an actor. */
export const FACE_DIRECTIONS = ['left', 'right'] as const;

/**
 * `stage.face(actorId, direction)`: the actor turns to face `direction`,
 * stopping first if it is walking (about straight up or down too); nothing
 * when it faces that way already, nor while the user holds it or has its
 * wandering off, or the stage has no place for it yet, nor while it runs a
 * move (Story 4.9: the move decides which way it faces).
 */
export const stageFaceCallSchema = z.strictObject({
  type: z.literal('stage.face'),
  actorId: actorIdSchema,
  direction: z.enum(FACE_DIRECTIONS),
});

/**
 * `stage.move(actorId, move)` (Story 4.9): the stage runs the move `move`
 * names in the actor's character's `moves` once, from where the actor is,
 * starting at the next tick; one running already stops for it. `null`
 * stops the one running (nothing when none is). The stage drops a whole
 * call naming a move the character does not declare, and does nothing
 * while the user holds the actor (nor makes up for it later).
 */
export const stageMoveCallSchema = z.strictObject({
  type: z.literal('stage.move'),
  actorId: actorIdSchema,
  move: idSchema.nullable(),
});

/**
 * The INTERACT_KINDS sent to a target only when it is close to the actor:
 * its hitbox touching the actor's, or in the actor's `near` area. The
 * others go however far apart they are.
 */
export const INTERACT_CLOSE_KINDS = [
  'high-five',
  'tease',
  'gift',
] as const satisfies readonly InteractKind[];

/** Most actors one `stage.interact` names. */
export const INTERACT_TARGETS_MAX = 8;

/**
 * `stage.interact(actorId, { kind, targets })` (API 1.1, Story 4.11): one
 * of the pack's actors does `kind` to each of `targets` (any pack's
 * actors, in that order). The stage sends one `interact` event for each
 * target it does not skip: one not on stage or with no place on it yet,
 * `actorId` itself, one named twice (sent once), and for an
 * INTERACT_CLOSE_KINDS one not close. Nothing tells the pack which went.
 */
export const stageInteractCallSchema = z.strictObject({
  type: z.literal('stage.interact'),
  actorId: actorIdSchema,
  kind: z.enum(INTERACT_KINDS),
  targets: z.array(actorIdSchema).min(1).max(INTERACT_TARGETS_MAX),
});

export const STAGE_CALL_TYPES = [
  'stage.log',
  'stage.fire',
  'stage.hold',
  'stage.face',
  'stage.move',
  'stage.interact',
] as const;

/** Any `stage.*` call, told apart by `type`. */
export const stageCallSchema = z.discriminatedUnion('type', [
  stageLogCallSchema,
  stageFireCallSchema,
  stageHoldCallSchema,
  stageFaceCallSchema,
  stageMoveCallSchema,
  stageInteractCallSchema,
]);

export type StageCall = z.infer<typeof stageCallSchema>;

export type StageCallType = StageCall['type'];

/** The call of one type. */
export type StageCallOf<T extends StageCallType> = Extract<
  StageCall,
  { type: T }
>;
