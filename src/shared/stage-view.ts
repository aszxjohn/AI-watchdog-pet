import {
  confidenceSchema,
  sessionDisplayNameSchema,
  sessionKeySchema,
} from './detection-events';
import {
  fixedParamsSchema,
  idSchema,
  paramDeclSchema,
  paramValuesSchema,
  scaleSchema,
  spritesheetFrameSchema,
  wanderActivitySchema,
  wanderAreasSchema,
  wanderSchema,
  wanderSpeedSchema,
} from './pack-api';
import { withoutProtoKey } from './pack-api/common';
import {
  characterKeySchema,
  stagePackExportSchema,
  stagePackImportSchema,
  stagePacksSchema,
} from './packs';
import { stageActorsSchema, stagePoolSchema } from './pool';
import { settingsStateSchema } from './settings';
import { adapterHealthSchema, sourceCodeSchema } from './sources';
import { stateCodeSchema } from './states';
import { z } from './zod-setup';

/**
 * StageView (AD-20): the single state main publishes to renderers.
 * main/stage-view composes it; renderers subscribe and receive a snapshot,
 * then deltas. Sections and their owners:
 *
 * - `settings`: main/settings;
 * - `displays`, `canvas`, `power`: main/windows (Story 1.6);
 * - `sessions`, `adapters`: main/detection (Story 2.3), passed on by
 *   main/pool's assigner (Story 3.4);
 * - `pool`: main/pool (Story 2.8), the released session keys, and the
 *   locked keys and whether 鎖定展示 is on (session bulk-lock). A panel
 *   matches them to `sessions` by key. Any one snapshot is a consistent
 *   view at a single `rev`; a session and its release may still arrive in
 *   different deltas (each delta is rev + 1);
 * - `actors`: main/pool's assigner (Story 3.4), the character each shown
 *   session plays. A change of a session and the change of `actors` it
 *   causes (a new actor, its state, its end), and a change of `pool` and
 *   the actors it adds or takes away, come in one delta;
 * - `demo`: main/pool's demo mode (Story 5.3), whether it is on, its state
 *   and character, and the character editing page's draft as that
 *   character plays it (optional: left out reads as off). A switch of demo
 *   mode and the change of `actors` it causes come in one delta;
 * - `packs`: main/packs (Story 3.2), the installed character packs;
 * - `packImport`: main/packs (Story 3.2), where the one import at a time
 *   is (reading, waiting for the user to confirm a replace, or its result);
 * - `packExport`: main/packs (Story 3.3), where the one export at a time
 *   is (saving, or its result);
 * - `characters`: main/settings (Story 3.6), each character's effective
 *   parameters and fixed parameters (AD-23), for every character of every
 *   installed pack that fits this stage, 上場 or not, in the pool or not.
 *
 * main/stage-view may publish what one change did to several sections as
 * one delta (its batch(); a `settings:patch` runs in one), so a renderer
 * never sees, say, new settings with the canvas they moved still in its
 * old place.
 */

/**
 * Revision of the whole StageView. Each run starts at 0 and adds 1 per delta;
 * it is separate from the settings rev.
 */
export const stageViewRevSchema = z.int().nonnegative();

/**
 * Electron `Display.id`. Same rule as the `canvasDisplayId` setting, so any
 * listed display can be chosen there.
 */
export const displayIdSchema = z.int().nonnegative();

/** A rectangle in DIP (Electron `Rectangle`); x and y may be negative. */
export const displayBoundsSchema = z.strictObject({
  x: z.int(),
  y: z.int(),
  width: z.int().positive(),
  height: z.int().positive(),
});

export type DisplayBounds = z.infer<typeof displayBoundsSchema>;

/** Longest display label kept; main cuts longer platform names. */
export const DISPLAY_LABEL_MAX_LENGTH = 200;

/** One connected display. */
export const stageDisplaySchema = z.strictObject({
  id: displayIdSchema,
  /** The platform's name for it; may be empty (some Linux setups). */
  label: z.string().max(DISPLAY_LABEL_MAX_LENGTH),
  bounds: displayBoundsSchema,
  /**
   * The part of `bounds` the menu bar, Dock and taskbar leave free
   * (Electron `Display.workArea`, Story 4.1), in the same screen DIP as
   * `bounds`, rounded. Left out when the platform reports none.
   */
  workArea: displayBoundsSchema.exactOptional(),
  scaleFactor: z.number().positive(),
  /** Whether it is the system's primary display right now. */
  primary: z.boolean(),
});

export type StageDisplay = z.infer<typeof stageDisplaySchema>;

/** `displays`: every connected display, ids unique, at most one primary. */
export const stageDisplaysSchema = z
  .array(stageDisplaySchema)
  .refine(
    (displays) => new Set(displays.map((d) => d.id)).size === displays.length,
    { message: 'display ids are unique' },
  )
  .refine((displays) => displays.filter((d) => d.primary).length <= 1, {
    message: 'at most one display is primary',
  });

/**
 * `canvas`: where the canvas actually is. The world is `bounds.width` x
 * `bounds.height` with its origin (0, 0) at the top left; `bounds.x` and
 * `bounds.y` only place the window. `fallback` is true when the chosen
 * display is not connected and the canvas is on the primary display for now.
 * `workArea` is that display's (see stageDisplaySchema), in screen DIP like
 * `bounds`, not in world coordinates (subtract `bounds.x` and `bounds.y`):
 * characters wander within it, or within the whole canvas when it is left
 * out (Story 4.1). Null until main has placed the canvas.
 */
export const stageCanvasSchema = z
  .strictObject({
    displayId: displayIdSchema,
    bounds: displayBoundsSchema,
    workArea: displayBoundsSchema.exactOptional(),
    scaleFactor: z.number().positive(),
    fallback: z.boolean(),
  })
  .nullable();

export type StageCanvas = z.infer<typeof stageCanvasSchema>;

/**
 * `power`: whether the system is asleep and whether the screen is locked;
 * and `paused`, true while the 暫停 item of the character menu or the tray
 * has every character hidden and the beat stopped (Story 4.3). Left out
 * means not paused; it is never saved, so every start shows them.
 */
export const stagePowerSchema = z.strictObject({
  suspended: z.boolean(),
  locked: z.boolean(),
  paused: z.boolean().exactOptional(),
});

export type StagePower = z.infer<typeof stagePowerSchema>;

/**
 * One detected session, as main/detection/sessions publishes it: its key,
 * source, display name (null until the source names it; the panel then
 * shows the native id), state, and whether that state is inferred. The key
 * starts with `<source>:`.
 */
export const stageSessionSchema = z
  .strictObject({
    sessionKey: sessionKeySchema,
    source: sourceCodeSchema,
    displayName: sessionDisplayNameSchema,
    state: stateCodeSchema,
    confidence: confidenceSchema,
  })
  .refine((session) => session.sessionKey.startsWith(`${session.source}:`), {
    message: 'sessionKey starts with the session source',
    path: ['sessionKey'],
  });

export type StageSession = z.infer<typeof stageSessionSchema>;

/**
 * `sessions`: every published session, keys unique, in the order
 * main/detection first saw them. A change of name or state does not move
 * a session; one that ends and comes back with the same key goes last.
 */
export const stageSessionsSchema = z
  .array(stageSessionSchema)
  .refine(
    (sessions) =>
      new Set(sessions.map((s) => s.sessionKey)).size === sessions.length,
    { message: 'session keys are unique' },
  );

/** One running adapter and its health. */
export const stageAdapterSchema = z.strictObject({
  source: sourceCodeSchema,
  health: adapterHealthSchema,
});

export type StageAdapter = z.infer<typeof stageAdapterSchema>;

/** `adapters`: one entry per running adapter, sources unique. */
export const stageAdaptersSchema = z
  .array(stageAdapterSchema)
  .refine(
    (adapters) =>
      new Set(adapters.map((a) => a.source)).size === adapters.length,
    { message: 'adapter sources are unique' },
  );

/**
 * A character's fixed parameters as StageView carries them: FixedParams,
 * its `areas` list read-only (main/settings hands out frozen values).
 */
export const stageFixedParamsSchema = fixedParamsSchema.extend({
  wander: wanderSchema.extend({ areas: wanderAreasSchema.readonly() }),
});

export type StageFixedParams = z.infer<typeof stageFixedParamsSchema>;

/**
 * Where a fixed parameter's effective value comes from (Story 5.1): the
 * user's override (`user`), the manifest character's `defaults` (`pack`),
 * or the stage default (`stage`). English codes; the panel words them.
 */
export const FIXED_SOURCE_CODES = ['user', 'pack', 'stage'] as const;

export const fixedSourceSchema = z.enum(FIXED_SOURCE_CODES);

export type FixedSource = z.infer<typeof fixedSourceSchema>;

/**
 * A source of `inPool` or `badges`: never `pack`, since a manifest's
 * `defaults` give neither.
 */
const unpackedSourceSchema = fixedSourceSchema.exclude(['pack']);

/**
 * Where each field of `fixed`'s `wander` comes from (Story 5.1's second
 * half): any of the three, since a manifest's `defaults` may give any
 * `wander` field.
 */
export const stageWanderSourcesSchema = z.strictObject({
  enabled: fixedSourceSchema,
  areas: fixedSourceSchema,
  activity: fixedSourceSchema,
  speed: fixedSourceSchema,
});

export type StageWanderSources = z.infer<typeof stageWanderSourcesSchema>;

/**
 * Where `fixed`'s `scale`, `inPool` and `badges` come from (Story 5.1, the
 * character editing page), and each field of its `wander` (Story 5.1's
 * second half), as src/shared/params' fixedSources works them out.
 * main/settings always sends `wander`; it is optional only so sources
 * written without it (a test fixture) still parse.
 */
export const stageFixedSourcesSchema = z.strictObject({
  scale: fixedSourceSchema,
  inPool: unpackedSourceSchema,
  badges: unpackedSourceSchema,
  wander: stageWanderSourcesSchema.exactOptional(),
});

export type StageFixedSources = z.infer<typeof stageFixedSourcesSchema>;

/** Where a value 還原預設 brings back comes from: never `user`. */
const resetSourceSchema = fixedSourceSchema.exclude(['user']);

/**
 * What 還原預設 brings `fixed`'s `scale` back to (Story 5.1): its value
 * without the user's override, and where that comes from, the manifest
 * character's `defaults` (`pack`) or the stage default (`stage`), never
 * `user` (src/shared/params' scaleDefault). The character editing page
 * shows it before the reset is saved. `inPool` and `badges` need none: a
 * manifest gives neither, so theirs is always FIXED_PARAM_DEFAULTS, from
 * `stage`.
 */
export const stageScaleDefaultSchema = z.strictObject({
  value: scaleSchema,
  source: resetSourceSchema,
});

export type StageScaleDefault = z.infer<typeof stageScaleDefaultSchema>;

/**
 * What 還原預設 brings each field of `fixed`'s `wander` back to (Story
 * 5.1's second half), as StageScaleDefault does for `scale`: the field's
 * value without the user's override, and where that comes from, the
 * manifest character's `defaults` (`pack`) or the stage default (`stage`)
 * (src/shared/params' wanderDefault).
 */
export const stageWanderDefaultSchema = z.strictObject({
  enabled: z.strictObject({ value: z.boolean(), source: resetSourceSchema }),
  areas: z.strictObject({
    value: wanderAreasSchema.readonly(),
    source: resetSourceSchema,
  }),
  activity: z.strictObject({
    value: wanderActivitySchema,
    source: resetSourceSchema,
  }),
  speed: z.strictObject({
    value: wanderSpeedSchema,
    source: resetSourceSchema,
  }),
});

export type StageWanderDefault = z.infer<typeof stageWanderDefaultSchema>;

/**
 * Where a pack parameter's effective value comes from (Story 5.2): the
 * user's override (`user`) or the declaration's `default` (`pack`); never
 * `stage`, since the stage gives a pack parameter no default. 還原預設
 * brings it back to the declaration's `default`, from `pack`.
 */
export const paramSourceSchema = fixedSourceSchema.exclude(['stage']);

export type ParamSource = z.infer<typeof paramSourceSchema>;

/**
 * Where each of `params`' values comes from (Story 5.2), by parameter key,
 * in the order the manifest declares them (src/shared/params'
 * paramSources).
 */
export const stageParamSourcesSchema = withoutProtoKey(
  z.record(idSchema, paramSourceSchema),
);

export type StageParamSources = z.infer<typeof stageParamSourcesSchema>;

/**
 * What the character editing page shows an `asset` parameter's option with
 * (Story 5.2): `url`, the `pack://` URL of its image (packFileUrl), and
 * `frame`, the rectangle of that image to show, in whole pixels (a
 * spritesheet's first frame), or null for the whole image (an `image`
 * asset, or a sheet whose first frame is stored rotated).
 */
export const stageAssetThumbnailSchema = z.strictObject({
  url: z.string(),
  frame: spritesheetFrameSchema.shape.frame.nullable(),
});

export type StageAssetThumbnail = z.infer<typeof stageAssetThumbnailSchema>;

/**
 * The thumbnails of a character's `asset` parameters' options (Story 5.2),
 * by asset key: only keys some `asset` parameter of that character offers,
 * and only those main could make one for (a spritesheet that cannot be
 * read has none; the page shows its key alone).
 */
export const stageAssetThumbnailsSchema = withoutProtoKey(
  z.record(idSchema, stageAssetThumbnailSchema),
);

export type StageAssetThumbnails = z.infer<typeof stageAssetThumbnailsSchema>;

/**
 * One character's effective values (AD-23): `params`, what the pack gets
 * (each declared key once), and `fixed`, what the stage applies (never
 * handed to the pack). A declared parameter named like a fixed one stays in
 * `params`. `fixedSources` (Story 5.1) says where `fixed`'s values come
 * from, and `scaleDefault` (Story 5.1) and `wanderDefault` (Story 5.1's
 * second half) what 還原預設 brings `scale` and each `wander` field back
 * to. For the character editing page's pack parameters (Story 5.2):
 * `paramDecls`, the manifest's declarations of `params`, in its order (a
 * parameter's 還原預設 is its declaration's `default`); `paramSources`,
 * where each of `params`' values comes from; `assetThumbnails`, what each
 * option of its `asset` parameters is shown with. main/settings always
 * sends all six, and they are optional only so a character written without
 * them (a test fixture) still parses. Like `fixed`, none is ever handed to
 * the pack.
 */
export const stageCharacterSchema = z.strictObject({
  params: paramValuesSchema,
  fixed: stageFixedParamsSchema,
  fixedSources: stageFixedSourcesSchema.exactOptional(),
  scaleDefault: stageScaleDefaultSchema.exactOptional(),
  wanderDefault: stageWanderDefaultSchema.exactOptional(),
  paramDecls: z.array(paramDeclSchema).readonly().exactOptional(),
  paramSources: stageParamSourcesSchema.exactOptional(),
  assetThumbnails: stageAssetThumbnailsSchema.exactOptional(),
});

export type StageCharacter = z.infer<typeof stageCharacterSchema>;

/**
 * `characters`: character key → its effective values, keys sorted (in
 * code-unit order). An own `__proto__` key is refused: zod would drop it
 * from a record's output without an issue.
 */
export const stageCharactersSchema = z
  .unknown()
  .refine(
    (record) =>
      typeof record !== 'object' ||
      record === null ||
      !Object.hasOwn(record, '__proto__'),
    { message: '__proto__ is not a key' },
  )
  .pipe(z.record(characterKeySchema, stageCharacterSchema))
  .refine(
    (characters) =>
      Object.keys(characters).every(
        (key, i, keys) => i === 0 || (keys[i - 1] as string) < key,
      ),
    { message: 'character keys are sorted' },
  );

export type StageCharacters = z.infer<typeof stageCharactersSchema>;

/**
 * The character editing page's draft as the demo character plays it (Story
 * 5.3): `characterKey`'s fixed parameters and parameters as saving the
 * draft now would make them (the draft's ops applied to a copy of the
 * settings, then effectiveFixed and effectiveParams). In the preview, a
 * value that does not fit the declaration as it is now gives the declared
 * default; the panel never sends such a draft (settings:patch refuses it
 * whole). Never saved, never in `characters`.
 */
export const stageDemoPreviewSchema = z.strictObject({
  characterKey: characterKeySchema,
  fixed: stageFixedParamsSchema,
  params: paramValuesSchema,
});

export type StageDemoPreview = z.infer<typeof stageDemoPreviewSchema>;

/**
 * `demo` (Story 5.3): demo mode as main/pool's demo mode runs it. `on`;
 * `state`, the state the demo session shows (null while off); `character`,
 * the character it plays (null while off, or on with no character
 * installed); `preview`, the editing page's draft for that character, or
 * null: off, no draft, or a draft of another character. Unlike the tray
 * menu, it does not name the remembered character while off.
 */
export const stageDemoSchema = z
  .strictObject({
    on: z.boolean(),
    state: stateCodeSchema.nullable(),
    character: characterKeySchema.nullable(),
    preview: stageDemoPreviewSchema.nullable(),
  })
  .refine(
    (demo) =>
      demo.on
        ? demo.state !== null
        : demo.state === null &&
          demo.character === null &&
          demo.preview === null,
    {
      message:
        'demo mode on has a state; off, it has no state, character or preview',
    },
  )
  .refine(
    (demo) =>
      demo.preview === null || demo.preview.characterKey === demo.character,
    { message: 'the preview is of the character in use', path: ['preview'] },
  );

export type StageDemo = z.infer<typeof stageDemoSchema>;

/**
 * `demo` is optional (Story 5.3): a view without it (a renderer's test
 * fixture, a source left out) reads as demo mode off.
 */
export const stageViewSchema = z.strictObject({
  settings: settingsStateSchema,
  displays: stageDisplaysSchema,
  canvas: stageCanvasSchema,
  power: stagePowerSchema,
  sessions: stageSessionsSchema,
  adapters: stageAdaptersSchema,
  pool: stagePoolSchema,
  actors: stageActorsSchema,
  demo: stageDemoSchema.exactOptional(),
  packs: stagePacksSchema,
  packImport: stagePackImportSchema,
  packExport: stagePackExportSchema,
  characters: stageCharactersSchema,
});

export type StageView = z.infer<typeof stageViewSchema>;

export type StageViewSectionName = keyof StageView;

/** The sections main/windows owns. */
export type StageViewWindowsSections = Pick<
  StageView,
  'displays' | 'canvas' | 'power'
>;

/** The sections main/detection owns. */
export type StageViewDetectionSections = Pick<
  StageView,
  'sessions' | 'adapters'
>;

/**
 * The section main/pool's store owns: the released and locked keys and
 * 鎖定展示.
 */
export type StageViewPoolSections = Pick<StageView, 'pool'>;

/**
 * What main/pool's assigner publishes (Story 3.4): main/detection's
 * `sessions` and `adapters`, passed on, with main/pool's `pool` and
 * `actors`, so a change of a session and what it does to `actors` are
 * one change.
 */
export type StageViewAssignerSections = Pick<
  StageView,
  'sessions' | 'adapters' | 'pool' | 'actors'
>;

/** The section main/packs' store owns. */
export type StageViewPacksSections = Pick<StageView, 'packs'>;

/** The section main/packs' importer owns. */
export type StageViewPackImportSections = Pick<StageView, 'packImport'>;

/** The section main/packs' exporter owns. */
export type StageViewPackExportSections = Pick<StageView, 'packExport'>;

/** The section main/settings' characters source owns (Story 3.6). */
export type StageViewCharactersSections = Pick<StageView, 'characters'>;

/** The section main/pool's demo mode owns (Story 5.3); it always sends it. */
export type StageViewDemoSections = Required<Pick<StageView, 'demo'>>;

/** The answer to `stage-view:subscribe`: the whole view at `rev`. */
export const stageViewSnapshotSchema = z.strictObject({
  rev: stageViewRevSchema,
  view: stageViewSchema,
});

export type StageViewSnapshot = z.infer<typeof stageViewSnapshotSchema>;

/**
 * The sections a delta replaces, whole. Lists every section of
 * stageViewSchema; a key that is present must hold a section (`undefined`
 * is rejected; `canvas` may be null), and at least one key must be present.
 */
export const stageViewSectionsSchema = z
  .strictObject({
    settings: settingsStateSchema.exactOptional(),
    displays: stageDisplaysSchema.exactOptional(),
    canvas: stageCanvasSchema.exactOptional(),
    power: stagePowerSchema.exactOptional(),
    sessions: stageSessionsSchema.exactOptional(),
    adapters: stageAdaptersSchema.exactOptional(),
    pool: stagePoolSchema.exactOptional(),
    actors: stageActorsSchema.exactOptional(),
    demo: stageDemoSchema.exactOptional(),
    packs: stagePacksSchema.exactOptional(),
    packImport: stagePackImportSchema.exactOptional(),
    packExport: stagePackExportSchema.exactOptional(),
    characters: stageCharactersSchema.exactOptional(),
  })
  .refine((sections) => Object.keys(sections).length > 0, {
    message: 'a delta carries at least one section',
  });

export type StageViewSections = z.infer<typeof stageViewSectionsSchema>;

/**
 * Pushed on `stage-view:delta`. `rev` is always the previous rev + 1; a
 * renderer that sees any other rev re-fetches the snapshot.
 */
export const stageViewDeltaSchema = z.strictObject({
  rev: stageViewRevSchema.min(1),
  sections: stageViewSectionsSchema,
});

export type StageViewDelta = z.infer<typeof stageViewDeltaSchema>;

/** The view after a delta: each section in `sections` replaces the old one. */
export function applyStageViewDelta(
  view: StageView,
  sections: StageViewSections,
): StageView {
  return { ...view, ...sections };
}
