import { stateCodeSchema } from '../states';
import { z } from '../zod-setup';
import { idSchema, repeatedIndexes, ruleIssue } from './common';
import { paramValuesSchema } from './params';

/**
 * Messages the stage sends a pack (API 1.0; 1.1 adds a `frame` actor's
 * `motion` and the `grab`, `proximity`, `hit`, `state-broadcast` and
 * `interact` events, see PACK_API_VERSION).
 * Stage and pack address actors only by `actorId`; `characterId` only
 * picks a character's look and parameters, and one character may have
 * several actors at once. A pack never sees session keys, sources,
 * confidence or another pack's identity. What a pack sends the stage is
 * `draw` (draw.ts) and the `stage.*` calls (stage.ts).
 */

/** Longest actor id, in UTF-16 units. */
export const ACTOR_ID_MAX_LENGTH = 64;

/**
 * An actor: one session paired with one character, for as long as that
 * pairing lasts. Opaque to the pack; main/pool makes it (3.4) and never
 * reuses one within a run. Never `__proto__`: a pack often builds its
 * `draw` as `actors[actorId] = …`, which would change the prototype.
 */
export const actorIdSchema = z
  .string()
  .min(1)
  .max(ACTOR_ID_MAX_LENGTH)
  .refine(
    (id) => id !== '__proto__',
    ruleIssue('reserved-key', '__proto__ is not an actor id'),
  );

export type ActorId = z.infer<typeof actorIdSchema>;

/** The session's display name, or null when it has none. */
export const displayNameSchema = z.string().nullable();

/**
 * One of this pack's actors: its character, that character's full
 * parameter values, its state (already mapped through `fallback`; one in
 * neither `states` nor `fallback` as it is, while the stage draws its
 * placeholder) and its display name.
 */
export const ownActorSchema = z.strictObject({
  own: z.literal(true),
  actorId: actorIdSchema,
  characterId: idSchema,
  params: paramValuesSchema,
  state: stateCodeSchema,
  displayName: displayNameSchema,
});

/**
 * Another pack's actor: only its id and its state. That state holds only as
 * of the `init`; a 1.1 pack gets its later changes as `state-broadcast`
 * events (stateBroadcastEventSchema), a 1.0 pack gets none.
 */
export const otherActorSchema = z.strictObject({
  own: z.literal(false),
  actorId: actorIdSchema,
  state: stateCodeSchema,
});

/** Whether no two of `actors` share an actor id. */
function hasUniqueActorIds(actors: readonly { actorId: string }[]): boolean {
  return repeatedIndexes(actors.map((actor) => actor.actorId)).length === 0;
}

const uniqueActorIds = ruleIssue(
  'duplicate-actor-id',
  'each actor is listed once',
);

/**
 * The first message after the sandbox is built or rebuilt: every actor on
 * stage now, each once. No history is replayed.
 */
export const initMessageSchema = z.strictObject({
  type: z.literal('init'),
  actors: z
    .array(z.discriminatedUnion('own', [ownActorSchema, otherActorSchema]))
    .refine(hasUniqueActorIds, uniqueActorIds),
});

/**
 * One of this pack's actors arrived. Its state is mapped through
 * `fallback`; one in neither `states` nor `fallback` comes as it is.
 */
export const spawnMessageSchema = z.strictObject({
  type: z.literal('spawn'),
  actorId: actorIdSchema,
  characterId: idSchema,
  params: paramValuesSchema,
  state: stateCodeSchema,
  displayName: displayNameSchema,
});

/** One of this pack's actors left. */
export const despawnMessageSchema = z.strictObject({
  type: z.literal('despawn'),
  actorId: actorIdSchema,
});

/**
 * A character's full parameter values changed; at most one per character
 * per tick.
 */
export const paramsMessageSchema = z.strictObject({
  type: z.literal('params'),
  characterId: idSchema,
  params: paramValuesSchema,
});

/** The display name of one of this pack's actors changed. */
export const metaMessageSchema = z.strictObject({
  type: z.literal('meta'),
  actorId: actorIdSchema,
  displayName: displayNameSchema,
});

/** An actor came on stage this tick (any pack's). */
export const enterEventSchema = z.strictObject({
  type: z.literal('enter'),
  actorId: actorIdSchema,
});

/** An actor left the stage this tick (any pack's). */
export const leaveEventSchema = z.strictObject({
  type: z.literal('leave'),
  actorId: actorIdSchema,
});

/** A `grab` event's phase: picked up, or put down (API 1.1). */
export const GRAB_PHASES = ['begin', 'end'] as const;

/**
 * The user picked an actor up with the mouse (`begin`) or put it down
 * (`end`) since the previous tick (API 1.1, Story 4.4; any pack's actor).
 * Every `begin` has its `end`, an actor leaving while held included. A
 * pack never gets the mouse events themselves.
 */
export const grabEventSchema = z.strictObject({
  type: z.literal('grab'),
  actorId: actorIdSchema,
  phase: z.enum(GRAB_PHASES),
});

/** A `proximity` event's phase: it began, or it ended (API 1.1). */
export const PROXIMITY_PHASES = ['begin', 'end'] as const;

/**
 * What a `proximity` event is about (API 1.1): the other actor's hitbox in
 * this actor's `near` area (`near`), or the two hitboxes overlapping
 * (`touch`).
 */
export const PROXIMITY_KINDS = ['near', 'touch'] as const;

/**
 * Two actors (any pack's) came close or touched (`begin`), or stopped
 * (`end`), since the previous tick (API 1.1, Story 4.5). Edge-triggered:
 * only the change is sent. `near`: `otherActorId`'s hitbox is in
 * `actorId`'s `near` area, by `actorId`'s character's `near` alone (the
 * other way round is its own event, by the other's `near`). `touch`: their
 * hitboxes overlap, one event each way. Every `begin` has its `end`, either
 * actor leaving the stage included, except one dropped because more than
 * FRAME_EVENTS_MAX events waited for the pack's `frame` (the oldest go
 * first). Never where they are, how far apart, or whose they are.
 */
export const proximityEventSchema = z.strictObject({
  type: z.literal('proximity'),
  actorId: actorIdSchema,
  otherActorId: actorIdSchema,
  phase: z.enum(PROXIMITY_PHASES),
  kind: z.enum(PROXIMITY_KINDS),
});

/**
 * What a `hit` was with (API 1.1): a generic object of the stage's, or an
 * image of the pack that fired it (`custom`; which one is not said).
 */
export const HIT_PROJECTILE_KINDS = ['generic', 'custom'] as const;

/**
 * Something `byActorId` fired (`stage.fire`) hit `actorId`'s hitbox since
 * the previous tick (API 1.1, Story 4.6; any pack's actors). `byActorId`
 * may have left the stage by then. Never where, nor whose they are, nor
 * the `projectiles` key.
 */
export const hitEventSchema = z.strictObject({
  type: z.literal('hit'),
  actorId: actorIdSchema,
  byActorId: actorIdSchema,
  projectile: z.enum(HIT_PROJECTILE_KINDS),
});

/**
 * An actor's state (any pack's) is another one than at the previous tick
 * (API 1.1, Story 4.10). `state` is its real state, as `init` gives
 * another pack's: never mapped through its character's `fallback`, so for
 * an own actor it may differ from the `frame`'s. Only the change is sent:
 * not the state an actor comes on stage with. Never whose it is.
 */
export const stateBroadcastEventSchema = z.strictObject({
  type: z.literal('state-broadcast'),
  actorId: actorIdSchema,
  state: stateCodeSchema,
});

/**
 * What `stage.interact` does (API 1.1, Story 4.11): a fixed list (AD-18),
 * which a pack cannot add to. Here rather than in stage.ts, which takes it
 * from here, as both the call and the `interact` event name it.
 */
export const INTERACT_KINDS = [
  'greet',
  'high-five',
  'cheer',
  'tease',
  'gift',
] as const;

export type InteractKind = (typeof INTERACT_KINDS)[number];

/**
 * Where an `interact` event's target is, seen from the actor that did it:
 * to its left or right on the screen (API 1.1).
 */
export const INTERACT_SIDES = ['left', 'right'] as const;

/**
 * `actorId` did `kind` to `targetId` (`stage.interact`) since the previous
 * tick (API 1.1, Story 4.11; any pack's actors, either may be the pack's
 * own). `side`: whether `targetId` was to `actorId`'s left or right when
 * it did. Never how far apart they are, where, nor whose they are.
 */
export const interactEventSchema = z.strictObject({
  type: z.literal('interact'),
  actorId: actorIdSchema,
  targetId: actorIdSchema,
  kind: z.enum(INTERACT_KINDS),
  side: z.enum(INTERACT_SIDES),
});

/**
 * A `frame` event. API 1.0 has only `enter` and `leave`; 1.1 adds `grab`
 * (GRAB_API_VERSION), `proximity` (PROXIMITY_API_VERSION), `hit`
 * (HIT_API_VERSION), `state-broadcast` (STATE_BROADCAST_API_VERSION) and
 * `interact` (INTERACT_API_VERSION), which a 1.0 pack is not sent.
 */
export const frameEventSchema = z.discriminatedUnion('type', [
  enterEventSchema,
  leaveEventSchema,
  grabEventSchema,
  proximityEventSchema,
  hitEventSchema,
  stateBroadcastEventSchema,
  interactEventSchema,
]);

export type FrameEvent = z.infer<typeof frameEventSchema>;

/** Which way an actor faces (API 1.1). Every actor starts facing left. */
export const FACING_CODES = ['left', 'right'] as const;

export const facingSchema = z.enum(FACING_CODES);

export type Facing = z.infer<typeof facingSchema>;

/**
 * How the stage is moving an actor this tick (API 1.1, Story 4.1), in step
 * with where the stage draws it: whether it is walking (`moving`) and which
 * way it faces (`facing`: `left` or `right` as it last walked, or as its
 * pack last turned it with `stage.face`, Story 4.8, or as its move goes,
 * Story 4.9; a vertical walk or a stop keeps the facing) and whether the
 * user holds it with the mouse (`held`, Story 4.4: then it is not
 * `moving`, and keeps its facing; its pack's `stage.hold` is not this,
 * only not `moving`). While it runs a move (Story 4.9, `stage.move`),
 * `move` is the move's key, `step` the index of the segment it is in and
 * `progress` how far through that segment it is, 0 to 1, by the same
 * stage time as where it is drawn; `moving` is true in a `line` segment
 * and false in a `hold` one. With no move these are null, 0 and 0; all
 * three are always there. A move also runs over and over while the actor
 * is in a state its character's `stateMoves` names (Story 4.12). An actor
 * that stays put (its wandering off, or its pack's `stage.hold`) walks
 * straight back to where it stood once a move ends or stops: meanwhile
 * `returning` is true, `moving` true and `move` null; else `returning` is
 * false, and always there. The stage alone moves actors; a pack picks its
 * frames by this and never times a move itself, nor learns where the
 * actor is.
 */
export const frameActorMotionSchema = z.strictObject({
  moving: z.boolean(),
  facing: facingSchema,
  held: z.boolean(),
  move: idSchema.nullable(),
  step: z.int().nonnegative(),
  progress: z.number().min(0).max(1),
  returning: z.boolean(),
});

export type FrameActorMotion = z.infer<typeof frameActorMotionSchema>;

/**
 * The fields of FrameActorMotion that tell how far a move is (Story 4.9)
 * and whether the actor walks back to where it stood (Story 4.12).
 */
type MoveProgressField = 'move' | 'step' | 'progress' | 'returning';

/**
 * FrameActorMotion as the stage passes it around inside itself (Stories
 * 4.9, 4.12): the move's fields and `returning` may be left out, which
 * means no move and not going back (null, 0, 0 and false). The stage
 * always sends all four in a `frame`.
 */
export type ActorMotion = Omit<FrameActorMotion, MoveProgressField> &
  Partial<Pick<FrameActorMotion, MoveProgressField>>;

/**
 * One of this pack's actors in a `frame`: its state, after `fallback` (one
 * in neither `states` nor `fallback` as it is: the stage draws its
 * placeholder then, and its `draw` is not used), and, for a pack that
 * declares API 1.1 or later, its `motion` (a 1.0 pack gets none).
 */
export const frameActorSchema = z.strictObject({
  actorId: actorIdSchema,
  state: stateCodeSchema,
  motion: frameActorMotionSchema.exactOptional(),
});

/**
 * One tick. The pack's `frame` handler answers it with the `draw` for the
 * same `seq`. `t` is the pack's only clock.
 */
export const frameMessageSchema = z.strictObject({
  type: z.literal('frame'),
  seq: z.int().nonnegative(),
  /** Stage time, milliseconds. */
  t: z.number().nonnegative(),
  /** Milliseconds since the previous frame. */
  dt: z.number().nonnegative(),
  /** Each of this pack's actors once. */
  actors: z.array(frameActorSchema).refine(hasUniqueActorIds, uniqueActorIds),
  events: z.array(frameEventSchema),
});

export const STAGE_MESSAGE_TYPES = [
  'init',
  'spawn',
  'despawn',
  'params',
  'meta',
  'frame',
] as const;

/** Any message the stage sends a pack, told apart by `type`. */
export const stageMessageSchema = z.discriminatedUnion('type', [
  initMessageSchema,
  spawnMessageSchema,
  despawnMessageSchema,
  paramsMessageSchema,
  metaMessageSchema,
  frameMessageSchema,
]);

export type StageMessage = z.infer<typeof stageMessageSchema>;

export type StageMessageType = StageMessage['type'];

/** The message of one type. */
export type StageMessageOf<T extends StageMessageType> = Extract<
  StageMessage,
  { type: T }
>;
