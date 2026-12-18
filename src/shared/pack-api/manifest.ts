import { stateCodeSchema } from '../states';
import { z } from '../zod-setup';
import {
  addRuleIssue,
  idSchema,
  labelSchema,
  type PackApiIssueRule,
  repeatedIndexes,
  ruleIssue,
  withoutProtoKey,
} from './common';
import { characterDefaultsSchema } from './fixed-params';
import { paramDeclSchema } from './params';
import { apiVersionSchema } from './version';

/**
 * A pack's `manifest.json` (Epic 3). Story 3.2 checks `apiVersion` with
 * manifestApiVersionSchema first, then the whole file with manifestSchema.
 * Coordinates are a character's local coordinates: origin at the centre of
 * its feet, in base pixels, y pointing down.
 */

/**
 * Windows device names (Microsoft's reserved list, COM0 and LPT0 included),
 * which cannot be a file or folder name there.
 */
const WINDOWS_DEVICE_NAMES = new Set([
  'con',
  'prn',
  'aux',
  'nul',
  ...Array.from({ length: 10 }, (_, i) => `com${i}`),
  ...Array.from({ length: 10 }, (_, i) => `lpt${i}`),
]);

/**
 * Whether Windows treats a file or folder called `name` as a device: the
 * part before its first `.`, in any case, is a device name (`con`,
 * `NUL.js`, `com0.png`).
 */
export function isWindowsDeviceName(name: string): boolean {
  const stem = name.split('.', 1)[0] ?? '';
  return WINDOWS_DEVICE_NAMES.has(stem.toLowerCase());
}

/**
 * A pack id: an id that also works as the host of `pack://<packId>/` and as
 * a folder name on every platform. Not all digits and not starting with
 * `0x` (Chromium turns such a host of a standard scheme into an IPv4
 * address), and not a Windows device name (`com0` and `lpt0` included).
 */
export const packIdSchema = idSchema.superRefine((id, ctx) => {
  if (/^[0-9]+$/.test(id)) {
    addRuleIssue(ctx, 'pack-id-all-digits', 'a pack id is not all digits', []);
  }
  if (id.startsWith('0x')) {
    addRuleIssue(
      ctx,
      'pack-id-hex-prefix',
      'a pack id does not start with 0x',
      [],
    );
  }
  if (WINDOWS_DEVICE_NAMES.has(id)) {
    addRuleIssue(
      ctx,
      'pack-id-device-name',
      'a pack id is not a Windows device name',
      [],
    );
  }
});

/** Longest pack version, in characters. */
export const PACK_VERSION_MAX_LENGTH = 32;

/**
 * `MAJOR.MINOR.PATCH`, digits only and no leading zeros (no prerelease or
 * build part), at most PACK_VERSION_MAX_LENGTH characters: it becomes a
 * folder name under `userData/packs/<packId>/`.
 */
export const packVersionSchema = z
  .string()
  .max(PACK_VERSION_MAX_LENGTH)
  .regex(/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/);

/**
 * One segment of a pack path: `A-Z a-z 0-9 . _ -`, not empty and not ending
 * in `.` (so not `.`, `..` or `...` either): Windows drops a name's trailing
 * dots, which would make `a.` and `a` the same file.
 */
const PACK_PATH_SEGMENT = /^[A-Za-z0-9._-]*[A-Za-z0-9_-]$/;

function isPackPath(path: string): boolean {
  return path.split('/').every((segment) => PACK_PATH_SEGMENT.test(segment));
}

/**
 * A file inside the pack, relative to its folder, written the one way its
 * `pack://` URL is: segments split by `/`, each a PACK_PATH_SEGMENT. So no
 * leading or doubled `/`, no `.` or `..` segment, no `\`, drive letter, `%`,
 * `#`, `?` or control character. No segment is a Windows device name before
 * its first `.` (`con.png`, `img/NUL.js`). The import (3.2) still checks
 * every path it unpacks.
 */
export const packPathSchema = z
  .string()
  .refine(isPackPath, ruleIssue('invalid-pack-path', 'not a pack path'))
  .refine(
    (path) => !path.split('/').some(isWindowsDeviceName),
    ruleIssue(
      'pack-path-device-name',
      'no segment of a pack path is a Windows device name',
    ),
  );

/** The pack's entry script: a pack path ending in `.js`. */
export const entryPathSchema = packPathSchema.refine(
  (path) => path.endsWith('.js'),
  ruleIssue('entry-not-js', 'the entry ends in .js'),
);

export const ASSET_KINDS = ['image', 'spritesheet'] as const;

/** One image, or a PixiJS spritesheet JSON. */
export const assetSchema = z.strictObject({
  kind: z.enum(ASSET_KINDS),
  path: packPathSchema,
});

export type PackAsset = z.infer<typeof assetSchema>;

/** A rectangle in local coordinates; width and height above 0. */
export const localBoxSchema = z.strictObject({
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
});

export type LocalBox = z.infer<typeof localBoxSchema>;

/** A point in local coordinates. */
export const localPointSchema = z.strictObject({
  x: z.number(),
  y: z.number(),
});

export type LocalPoint = z.infer<typeof localPointSchema>;

/** The tallest a character may declare itself, in base pixels. */
export const CHARACTER_HEIGHT_MAX = 1000;

/** Most characters one pack may have. */
export const MANIFEST_CHARACTERS_MAX = 64;

/** Most boxes one character's `near` may have (Story 4.5). */
export const NEAR_BOXES_MAX = 8;

/**
 * How fast a projectile may fly (Story 4.6): base pixels a second, times
 * the 大小 of the actor that fires it. The world holds the result to the
 * same range. PROJECTILE_SPEED_DEFAULT (constants.ts) when not given.
 */
export const PROJECTILE_SPEED_MIN = 50;

/** See PROJECTILE_SPEED_MIN. */
export const PROJECTILE_SPEED_MAX = 3000;

/**
 * How far a projectile may fly (Story 4.6): base pixels, times the 大小 of
 * the actor that fires it. The world holds the result to the same range.
 * PROJECTILE_RANGE_DEFAULT (constants.ts) when not given.
 */
export const PROJECTILE_RANGE_MIN = 50;

/** See PROJECTILE_RANGE_MIN. */
export const PROJECTILE_RANGE_MAX = 8000;

/**
 * One of a manifest's `projectiles` (Story 4.6): the key in `assets` it is
 * drawn with, alone or with how fast and how far it flies.
 */
export const projectileSchema = z.union([
  idSchema,
  z.strictObject({
    asset: idSchema,
    speed: z
      .number()
      .min(PROJECTILE_SPEED_MIN)
      .max(PROJECTILE_SPEED_MAX)
      .exactOptional(),
    range: z
      .number()
      .min(PROJECTILE_RANGE_MIN)
      .max(PROJECTILE_RANGE_MAX)
      .exactOptional(),
  }),
]);

/** A projectile in its long form. */
export type PackProjectile = Exclude<z.infer<typeof projectileSchema>, string>;

/** Most moves one character may declare (Story 4.9). */
export const MOVES_MAX = 16;

/** Most segments one move may have (Story 4.9); it has at least one. */
export const MOVE_SEGMENTS_MAX = 32;

/** The shortest a move's segment may last, in seconds (Story 4.9). */
export const MOVE_SEGMENT_SECONDS_MIN = 0.1;

/** The longest a move's segment may last, in seconds (Story 4.9). */
export const MOVE_SEGMENT_SECONDS_MAX = 30;

/**
 * How far one `line` segment may go (Story 4.9): the length of its `dx`
 * and `dy` together, in base pixels; the stage multiplies it by the
 * actor's 大小.
 */
export const MOVE_DISTANCE_MAX = 1500;

/**
 * How fast one `line` segment may go on average (Story 4.9): its distance
 * (see MOVE_DISTANCE_MAX) over its `duration`, base pixels a second.
 */
export const MOVE_SPEED_MAX = 2000;

/**
 * How a `line` segment speeds up and slows down over its time (Story
 * 4.9): evenly (the default), speeding up (`in`), slowing down (`out`) or
 * both (`in-out`), each a quadratic curve.
 */
export const MOVE_EASINGS = ['linear', 'in', 'out', 'in-out'] as const;

export type MoveEasing = (typeof MOVE_EASINGS)[number];

const moveSegmentDurationSchema = z
  .number()
  .min(MOVE_SEGMENT_SECONDS_MIN)
  .max(MOVE_SEGMENT_SECONDS_MAX);

/** A move's segment where the actor stays where it is for `duration`. */
export const moveHoldSegmentSchema = z.strictObject({
  type: z.literal('hold'),
  /** Seconds. */
  duration: moveSegmentDurationSchema,
});

/**
 * A move's segment where the actor goes in a straight line, `dx` the way
 * it faces (negative: backwards) and `dy` down (0 when not given), base
 * pixels times its 大小, over `duration` seconds. MOVE_DISTANCE_MAX and
 * MOVE_SPEED_MAX are checked with the whole manifest.
 */
export const moveLineSegmentSchema = z.strictObject({
  type: z.literal('line'),
  dx: z.number(),
  dy: z.number().exactOptional(),
  /** Seconds. */
  duration: moveSegmentDurationSchema,
  /** `linear` when not given. */
  easing: z.enum(MOVE_EASINGS).exactOptional(),
});

/** One segment of a move (Story 4.9), told apart by `type`. */
export const moveSegmentSchema = z.discriminatedUnion('type', [
  moveHoldSegmentSchema,
  moveLineSegmentSchema,
]);

export type MoveSegment = z.infer<typeof moveSegmentSchema>;

export type MoveHoldSegment = z.infer<typeof moveHoldSegmentSchema>;

export type MoveLineSegment = z.infer<typeof moveLineSegmentSchema>;

/** One move: its segments in order, 1 to MOVE_SEGMENTS_MAX. */
export const moveSchema = z
  .array(moveSegmentSchema)
  .min(1)
  .max(MOVE_SEGMENTS_MAX);

/**
 * One character. Its own fields only: unique parameter keys and states,
 * `fallback`, `stateMoves`, the hitbox inside the bounds and asset
 * references are checked by manifestSchema.
 */
const characterSchema = z.strictObject({
  /** Stable across pack versions; a renamed id is a character that left. */
  id: idSchema,
  name: labelSchema,
  /** Its height in base pixels (RECOMMENDED_CHARACTER_HEIGHT is 110). */
  height: z.number().min(1).max(CHARACTER_HEIGHT_MAX),
  params: z.array(paramDeclSchema),
  /** The states the pack draws itself, each once. */
  states: z.array(stateCodeSchema).min(1),
  /**
   * For a state not in `states`, the state in `states` the pack is sent
   * instead. A missing state with no entry here is drawn by the stage as a
   * placeholder.
   */
  fallback: withoutProtoKey(
    z.partialRecord(stateCodeSchema, stateCodeSchema),
  ).exactOptional(),
  /**
   * What the pointer hits, times the `scale` fixed parameter; wholly
   * inside `bounds` (edges may touch).
   */
  hitbox: localBoxSchema,
  /** Drawing outside it is clipped. */
  bounds: localBoxSchema,
  /**
   * Where the character notices another (Story 4.5): one to NEAR_BOXES_MAX
   * boxes, taken together as one area (several boxes follow an uneven
   * shape), times the `scale` fixed parameter, written facing left (the
   * stage mirrors them about the origin while the actor faces right,
   * whatever API the pack declares), not limited to `bounds`. Another
   * actor's hitbox coming into it or leaving it is a `proximity` event of
   * kind `near` (API 1.1). With none, no other actor is ever near it
   * (`touch` all the same).
   */
  near: z.array(localBoxSchema).min(1).max(NEAR_BOXES_MAX).exactOptional(),
  /** Where the stage draws the name tag and state badge. */
  anchor: localPointSchema,
  defaults: characterDefaultsSchema.exactOptional(),
  /** Whether the pack may send `bitmap` commands for it (checked in 3.6). */
  advancedBitmap: z.boolean().exactOptional(),
  /**
   * Its moves by key (Story 4.9, API 1.1): what `stage.move` may run, the
   * stage moving the actor segment by segment. At most MOVES_MAX, checked
   * with the whole manifest, as are each `line`'s distance and speed.
   */
  moves: withoutProtoKey(z.record(idSchema, moveSchema)).exactOptional(),
  /**
   * The move the stage runs over and over while the actor is in a state
   * (Story 4.12, API 1.1), by the state the pack is sent (after
   * `fallback`): each key a state in `states`, each value a key in `moves`,
   * checked with the whole manifest.
   */
  stateMoves: withoutProtoKey(
    z.partialRecord(stateCodeSchema, idSchema),
  ).exactOptional(),
});

export type PackCharacter = z.infer<typeof characterSchema>;

type ManifestFields = {
  readonly entry: string;
  readonly assets: Readonly<Record<string, { readonly path: string }>>;
  readonly characters: readonly PackCharacter[];
  readonly projectiles?: Readonly<Record<string, string | PackProjectile>>;
};

/** Whether `inner` lies wholly inside `outer`; edges may touch. */
function isInside(inner: LocalBox, outer: LocalBox): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/**
 * A character's `moves` (Story 4.9), at `at`: more than MOVES_MAX keys is
 * one issue at `moves` itself (no key is "the one too many": JavaScript
 * puts integer-like keys first), and each `line` segment goes at most
 * MOVE_DISTANCE_MAX, at most MOVE_SPEED_MAX on average, its issue at that
 * segment.
 */
function checkMoves(
  moves: Readonly<Record<string, readonly MoveSegment[]>>,
  at: PropertyKey[],
  issue: (rule: PackApiIssueRule, message: string, path: PropertyKey[]) => void,
): void {
  if (Object.keys(moves).length > MOVES_MAX) {
    issue('too-many-moves', `a character has at most ${MOVES_MAX} moves`, [
      ...at,
    ]);
  }
  Object.entries(moves).forEach(([key, segments]) => {
    segments.forEach((segment, s) => {
      if (segment.type !== 'line') {
        return;
      }
      const distance = Math.hypot(segment.dx, segment.dy ?? 0);
      if (distance > MOVE_DISTANCE_MAX) {
        issue(
          'move-too-far',
          `a line segment goes at most ${MOVE_DISTANCE_MAX}`,
          [...at, key, s],
        );
      }
      if (distance / segment.duration > MOVE_SPEED_MAX) {
        issue(
          'move-too-fast',
          `a line segment goes at most ${MOVE_SPEED_MAX} a second on average`,
          [...at, key, s],
        );
      }
    });
  });
}

/**
 * The cross-field rules: references, repeats, `fallback`, the hitbox,
 * `moves` (how many, how far, how fast), `stateMoves` and paths that differ
 * only in case.
 */
function checkManifest(manifest: ManifestFields, ctx: z.RefinementCtx): void {
  const hasAsset = (key: string) => Object.hasOwn(manifest.assets, key);
  const issue = (
    rule: PackApiIssueRule,
    message: string,
    path: PropertyKey[],
  ) => addRuleIssue(ctx, rule, message, path);

  // macOS and Windows file systems ignore case by default, so `img/A.png`
  // and `img/a.png` would be one file there and two elsewhere. The same
  // path written twice is one file and is allowed.
  const spellings = new Map<string, string>();
  const declared: [PropertyKey[], string][] = [
    [['entry'], manifest.entry],
    ...Object.entries(manifest.assets).map(
      ([key, asset]): [PropertyKey[], string] => [
        ['assets', key, 'path'],
        asset.path,
      ],
    ),
  ];
  for (const [at, path] of declared) {
    const folded = path.toLowerCase();
    const first = spellings.get(folded);
    if (first === undefined) {
      spellings.set(folded, path);
    } else if (first !== path) {
      issue(
        'pack-path-case-conflict',
        'two paths in a manifest do not differ only in case',
        at,
      );
    }
  }

  for (const i of repeatedIndexes(manifest.characters.map((c) => c.id))) {
    issue('duplicate-character-id', 'character ids are unique', [
      'characters',
      i,
      'id',
    ]);
  }

  manifest.characters.forEach((character, c) => {
    const at = ['characters', c];

    for (const p of repeatedIndexes(character.params.map((p) => p.key))) {
      issue(
        'duplicate-param-key',
        'parameter keys are unique within a character',
        [...at, 'params', p, 'key'],
      );
    }
    character.params.forEach((param, p) => {
      if (param.type !== 'asset') {
        return;
      }
      param.options.forEach((key, o) => {
        if (!hasAsset(key)) {
          issue('missing-asset-option', 'an asset option is a key in assets', [
            ...at,
            'params',
            p,
            'options',
            o,
          ]);
        }
      });
      if (!hasAsset(param.default)) {
        issue('missing-asset-default', 'an asset default is a key in assets', [
          ...at,
          'params',
          p,
          'default',
        ]);
      }
    });

    for (const s of repeatedIndexes(character.states)) {
      issue('duplicate-state', 'states are unique', [...at, 'states', s]);
    }
    for (const [missing, shown] of Object.entries(character.fallback ?? {})) {
      if ((character.states as readonly string[]).includes(missing)) {
        issue(
          'fallback-key-in-states',
          'a fallback key is a state not in states',
          [...at, 'fallback', missing],
        );
      }
      if (shown === undefined || !character.states.includes(shown)) {
        issue(
          'fallback-value-not-in-states',
          'a fallback value is a state in states',
          [...at, 'fallback', missing],
        );
      }
    }

    if (!isInside(character.hitbox, character.bounds)) {
      issue('hitbox-outside-bounds', 'the hitbox lies inside the bounds', [
        ...at,
        'hitbox',
      ]);
    }

    checkMoves(character.moves ?? {}, [...at, 'moves'], issue);

    for (const [state, key] of Object.entries(character.stateMoves ?? {})) {
      if (!(character.states as readonly string[]).includes(state)) {
        issue(
          'state-move-not-in-states',
          'a stateMoves key is a state in states',
          [...at, 'stateMoves', state],
        );
      }
      if (key === undefined || moveOf(character, key) === undefined) {
        issue('missing-state-move', 'a stateMoves value is a key in moves', [
          ...at,
          'stateMoves',
          state,
        ]);
      }
    }
  });

  for (const [id, value] of Object.entries(manifest.projectiles ?? {})) {
    const short = typeof value === 'string';
    if (!hasAsset(short ? value : value.asset)) {
      issue('missing-projectile-asset', 'a projectile is a key in assets', [
        'projectiles',
        id,
        ...(short ? [] : ['asset']),
      ]);
    }
  }
}

/** `manifest.json`. */
export const manifestSchema = z
  .strictObject({
    id: packIdSchema,
    name: labelSchema,
    version: packVersionSchema,
    apiVersion: apiVersionSchema,
    entry: entryPathSchema,
    /** Images and spritesheets by key; draw commands name them by key. */
    assets: withoutProtoKey(z.record(idSchema, assetSchema)),
    characters: z.array(characterSchema).min(1).max(MANIFEST_CHARACTERS_MAX),
    /** What `stage.fire` may name as its `object`, by id (Story 4.6). */
    projectiles: withoutProtoKey(
      z.record(idSchema, projectileSchema),
    ).exactOptional(),
  })
  .superRefine(checkManifest);

export type PackManifest = z.infer<typeof manifestSchema>;

/**
 * The projectile `key` names in `manifest`, in its long form whichever way
 * it is written; undefined when it is not one of its own keys (`key` may
 * be any string a pack sent: `constructor`, say).
 */
export function projectileOf(
  manifest: Pick<PackManifest, 'projectiles'>,
  key: string,
): PackProjectile | undefined {
  const { projectiles } = manifest;
  if (projectiles === undefined || !Object.hasOwn(projectiles, key)) {
    return undefined;
  }
  const value = projectiles[key];
  return typeof value === 'string' ? { asset: value } : value;
}

/**
 * The segments of the move `key` names in `character`'s `moves` (Story
 * 4.9); undefined when it is not one of its own keys (`key` may be any
 * string a pack sent: `constructor`, say).
 */
export function moveOf(
  character: Pick<PackCharacter, 'moves'>,
  key: string,
): readonly MoveSegment[] | undefined {
  const { moves } = character;
  return moves !== undefined && Object.hasOwn(moves, key)
    ? moves[key]
    : undefined;
}
