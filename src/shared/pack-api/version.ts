import { z } from '../zod-setup';

/**
 * The character pack API's version and the compatibility rule (Epic 3).
 * Adding a message, a draw command or a field raises the minor; removing one
 * or changing what it means raises the major. The stage sends a pack only
 * the messages and fields of the minor the pack declares, and a pack must
 * ignore anything it does not recognize.
 */

/** A version split into its two numbers. */
export interface ApiVersionParts {
  readonly major: number;
  readonly minor: number;
}

/**
 * The API version this stage implements: 1.1.
 *
 * In 1.0 a `frame` carries only the `enter` and `leave` events and no actor
 * `motion`; the stage mirrors a 1.0 pack's actor that faces right. 1.1 adds
 * a `frame` actor's `motion` (Story 4.1), and the pack draws the facing
 * itself, the `grab` event with `motion.held` (Story 4.4), the
 * `proximity` event (Story 4.5: coming close, touching), the `hit` event,
 * `stage.fire`'s `from` and `angle` and a manifest projectile's `speed` and
 * `range` (Story 4.6), the `state-broadcast` event (Story 4.10: an
 * actor's state changing, any pack's, its own included), moves (Story
 * 4.9: a character's `moves` in the manifest, `stage.move`, and
 * `motion.move`, `motion.step` and `motion.progress`), a move run over
 * and over in a state with going back to where an actor stood (Story
 * 4.12: a character's `stateMoves` and `motion.returning`), and the
 * `interact` event (Story 4.11: what `stage.interact` sends, which a 1.0
 * pack may call too), all without raising the minor again.
 */
export const PACK_API_VERSION: ApiVersionParts = Object.freeze({
  major: 1,
  minor: 1,
});

/** `<major>.<minor>`, each 1 to 3 digits. */
export const API_VERSION_PATTERN = /^([0-9]{1,3})\.([0-9]{1,3})$/;

/** A manifest's `apiVersion`: the API version the pack is written for. */
export const apiVersionSchema = z.string().regex(API_VERSION_PATTERN);

export type ApiVersion = z.infer<typeof apiVersionSchema>;

/**
 * Takes only `apiVersion` from a manifest and drops every other field, so the
 * version can be checked before the full manifest schema: a manifest for a
 * newer minor may have fields this stage's schema rejects, and the user
 * should be told which API version it needs rather than see a schema error.
 */
export const manifestApiVersionSchema = z.object({
  apiVersion: apiVersionSchema,
});

/**
 * The two numbers of a version that passed apiVersionSchema. Throws a
 * TypeError on anything else.
 */
export function parseApiVersion(version: ApiVersion): ApiVersionParts {
  const match = API_VERSION_PATTERN.exec(version);
  if (match === null) {
    throw new TypeError(`not an API version: ${JSON.stringify(version)}`);
  }
  return { major: Number(match[1]), minor: Number(match[2]) };
}

/** `<major>.<minor>` without leading zeros. */
export function formatApiVersion(parts: ApiVersionParts): ApiVersion {
  return `${parts.major}.${parts.minor}`;
}

/**
 * The API version a `frame` actor's `motion` came in (Story 4.1). A pack
 * declaring an older minor gets no `motion`, and the stage mirrors its
 * actor while it faces right (such a pack is taken to draw it facing left).
 */
export const MOTION_API_VERSION: ApiVersionParts = Object.freeze({
  major: 1,
  minor: 1,
});

/**
 * The API version the `grab` event came in (Story 4.4). A pack declaring an
 * older minor is not sent `grab` (its actor is picked up all the same).
 */
export const GRAB_API_VERSION: ApiVersionParts = Object.freeze({
  major: 1,
  minor: 1,
});

/**
 * The API version the `proximity` event came in (Story 4.5). A pack
 * declaring an older minor is not sent `proximity` (its actors come close
 * and touch all the same, and its characters' `near` counts for the
 * others' packs).
 */
export const PROXIMITY_API_VERSION: ApiVersionParts = Object.freeze({
  major: 1,
  minor: 1,
});

/**
 * The API version the `hit` event came in (Story 4.6). A pack declaring an
 * older minor is not sent `hit` (its actors are hit all the same, and it
 * may fire).
 */
export const HIT_API_VERSION: ApiVersionParts = Object.freeze({
  major: 1,
  minor: 1,
});

/**
 * The API version the `state-broadcast` event came in (Story 4.10). A pack
 * declaring an older minor is not sent `state-broadcast` (its actors'
 * changes of state are sent to the others' packs all the same).
 */
export const STATE_BROADCAST_API_VERSION: ApiVersionParts = Object.freeze({
  major: 1,
  minor: 1,
});

/**
 * The API version the `interact` event came in (Story 4.11). A pack
 * declaring an older minor is not sent `interact` (it may still call
 * `stage.interact`, and its actors be targets).
 */
export const INTERACT_API_VERSION: ApiVersionParts = Object.freeze({
  major: 1,
  minor: 1,
});

/**
 * Whether a pack declaring `packApiVersion` (one that passed
 * apiVersionSchema; parseApiVersion throws otherwise) is written for
 * `since` or a later minor of the same major: the stage sends it what
 * `since` added.
 */
export function declaresAtLeast(
  packApiVersion: ApiVersion,
  since: ApiVersionParts,
): boolean {
  const pack = parseApiVersion(packApiVersion);
  return pack.major === since.major && pack.minor >= since.minor;
}

/**
 * Why a pack cannot run on this stage: its major equals the stage's but its
 * minor is higher (`pack-newer`: the stage needs updating), or its major is
 * another one, older or newer (`major-mismatch`).
 */
export const API_INCOMPATIBILITY_REASONS = [
  'pack-newer',
  'major-mismatch',
] as const;

export type ApiIncompatibilityReason =
  (typeof API_INCOMPATIBILITY_REASONS)[number];

/**
 * Whether a pack can run on this stage; when not, why, and the API version
 * the pack declares (as `<major>.<minor>`), for the message the import
 * shows (3.2).
 */
export type ApiCompatibility =
  | { readonly compatible: true }
  | {
      readonly compatible: false;
      readonly reason: ApiIncompatibilityReason;
      readonly required: ApiVersion;
    };

/**
 * A pack is compatible when its major equals the stage's and its minor is
 * at most the stage's. `packApiVersion` must have passed apiVersionSchema
 * (parseApiVersion throws otherwise). Checked at install and at load.
 */
export function checkApiCompatibility(
  packApiVersion: ApiVersion,
  stageApiVersion: ApiVersionParts = PACK_API_VERSION,
): ApiCompatibility {
  const pack = parseApiVersion(packApiVersion);
  if (pack.major !== stageApiVersion.major) {
    return {
      compatible: false,
      reason: 'major-mismatch',
      required: formatApiVersion(pack),
    };
  }
  if (pack.minor > stageApiVersion.minor) {
    return {
      compatible: false,
      reason: 'pack-newer',
      required: formatApiVersion(pack),
    };
  }
  return { compatible: true };
}
