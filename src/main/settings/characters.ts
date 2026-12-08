/**
 * main/settings' characters (Story 3.6, AD-23): works out each character's
 * effective parameters and fixed parameters and offers them to StageView
 * as its `characters` section (get() and onChange(), as main/packs offers
 * `packs`). The one place they are worked out; the rules themselves are
 * src/shared/params' pure functions, and renderers only read the section.
 *
 * - Which characters: every character of every installed pack that fits
 *   this stage's API, whether its pack is 上場 and whether it joins the
 *   pool or not (Story 3.6's `spawn` and Story 5.1's character editing
 *   page need them all), keyed `<packId>/<characterId>`, keys sorted.
 * - The manifests: main/packs reads each installed version's own
 *   `manifest.json` (handed in as `readManifest`; this module does not
 *   import main/packs), again on every change of the installed packs: a
 *   pack can be installed again over the same version, so its id and
 *   version say nothing about what its manifest holds. A pack whose
 *   manifest cannot be read, is not JSON, fails the schema or is not that
 *   pack's (src/shared/packs' INSTALLED_MANIFEST_FAILURES), or that does
 *   not fit this stage's API, is left out with one line naming its id;
 *   the other packs are not affected.
 * - Parameters: settings' `paramOverrides` (Story 5.2) where the value
 *   still fits the declaration as it is now, else the declared `default`
 *   (effectiveParams, AD-11's rule), with the declarations themselves in
 *   the manifest's order (`paramDecls`), where each value comes from
 *   (paramSources), and a thumbnail of each option of the character's
 *   `asset` parameters (`assetThumbnails`), all for the character editing
 *   page. An `image` asset is shown whole, by its `pack://` URL; a
 *   `spritesheet` by its first frame (the whole image when that frame is
 *   stored rotated), its JSON read through `readSpritesheets` (main/packs,
 *   handed in) once per manifest read and only for a pack that offers a
 *   sheet; a sheet it cannot read gets no thumbnail and one line naming
 *   the pack.
 * - isValidParam: whether a value fits a character's declaration in the
 *   manifests as they are now, for main/settings' `settings:patch` handler
 *   (the store has no manifest).
 * - Fixed parameters: settings' `fixedOverrides` (`scale`, `inPool`,
 *   `badges`, and `wander` field by field) ?? the manifest character's
 *   `defaults` ?? the stage defaults (effectiveFixed), with where each of
 *   `scale`, `inPool`, `badges` and the `wander` fields comes from
 *   (fixedSources) and what 還原預設 brings `scale` and each `wander`
 *   field back to (scaleDefault, wanderDefault), all for the character
 *   editing page.
 * - Worked out again only when the settings values or the installed packs
 *   change; listeners hear only a result that differs.
 * - previewOf (Story 5.3): one character's fixed parameters and parameters
 *   as saving the character editing page's draft would make them, for
 *   main/pool's demo mode (StageView `demo.preview`): the draft's ops
 *   applied to a copy of the settings values (main/settings' store's
 *   applySettingsOps), then the same rules as above. In the preview, a
 *   value that does not fit the declaration as it is now gives the
 *   declared default; the panel never sends such a draft (settings:patch
 *   refuses it whole). Nothing is saved and the section does not change.
 * - It follows settings and packs through watch(), which main.ts calls
 *   right after createStageView, as main/pool's assigner does with
 *   watchPool(): StageView hears a packs change first, so a new character
 *   never reaches a renderer ahead of the `packs` delta that lists its
 *   pack. Until then the section is what they were at creation; watch()
 *   catches up with what changed in between.
 *
 * Log lines carry pack ids, codes and counts, never a character's values.
 */
import type { DemoDraftOp, DemoPreviewValues } from '../../shared/demo';
import {
  isValidParamValue,
  type PackCharacter,
  type PackManifest,
  type ParamDecl,
} from '../../shared/pack-api';
import {
  characterKey,
  packFileUrl,
  type InstalledManifestResult,
  type PackSpritesheetEntry,
  type StagePack,
} from '../../shared/packs';
import {
  effectiveFixed,
  effectiveParams,
  fixedSources,
  paramSources,
  scaleDefault,
  wanderDefault,
} from '../../shared/params';
import type { SettingsState, SettingsValues } from '../../shared/settings';
import type {
  StageAssetThumbnail,
  StageAssetThumbnails,
  StageCharacter,
  StageCharacters,
  StageViewCharactersSections,
  StageViewPacksSections,
} from '../../shared/stage-view';
import { errorCode, logEvent, type ConsoleLevel } from '../log/run-log';
import { applySettingsOps } from './store';

export type CharactersListener = (
  sections: StageViewCharactersSections,
) => void;

export interface CharactersOptions {
  /** main/settings: the fixed and pack parameter overrides. */
  readonly settings: {
    get(): SettingsState;
    onChange(listener: (state: SettingsState) => void): () => void;
  };
  /** main/packs' store: the installed packs and whether each fits. */
  readonly packs: {
    get(): StageViewPacksSections;
    onChange(listener: (sections: StageViewPacksSections) => void): () => void;
  };
  /**
   * Reads the manifest of an installed pack's version (main/packs'
   * readInstalledManifest): the manifest, checked, or why not.
   */
  readonly readManifest: (
    packId: string,
    version: string,
  ) => InstalledManifestResult;
  /**
   * Reads the spritesheet assets of an installed pack's version (Story
   * 5.2; main.ts hands in main/packs' readPackManifest's `spritesheets`):
   * each sheet's image path and JSON, checked, by asset key, or `{}` when
   * they cannot be read. Left out, no spritesheet gets a thumbnail.
   */
  readonly readSpritesheets?: (
    packId: string,
    version: string,
  ) => Readonly<Record<string, PackSpritesheetEntry>>;
}

export interface CharactersSource {
  /** The `characters` section. */
  get(): StageViewCharactersSections;
  /** Hears the section after each change of it. Returns an unsubscribe. */
  onChange(listener: CharactersListener): () => void;
  /**
   * Starts following settings and the installed packs, first catching up
   * with any change made since creation (the manifests are read again only
   * when the installed packs changed). main.ts calls it right after
   * createStageView, so StageView hears each such change first. Only the
   * first call does anything.
   */
  watch(): void;
  /**
   * Whether `value` is a valid value of parameter `key` of character
   * `characterKey` (Story 5.2), by the manifests as they are now: the
   * character is installed, fits this stage and declares `key`, and
   * isValidParamValue takes `value`. main/settings' `settings:patch`
   * handler asks it before a `setParam` reaches the store.
   */
  isValidParam(characterKey: string, key: string, value: unknown): boolean;
  /**
   * Character `characterKey`'s fixed parameters and parameters as saving
   * `ops` would make them (Story 5.3): `ops` applied to a copy of the
   * current settings values, then effectiveFixed and effectiveParams by its
   * manifest as it is now; null when it is not installed or its pack does
   * not fit this stage. A value that does not fit the declaration gives the
   * declared default here, where settings:patch would refuse it whole (the
   * panel never sends such a draft). Ops for other characters change
   * nothing here. Nothing is saved, and the section does not change.
   */
  previewOf(
    characterKey: string,
    ops: readonly DemoDraftOp[],
  ): DemoPreviewValues | null;
}

function log(message: string, level: ConsoleLevel = 'info'): void {
  logEvent('settings', message, level);
}

function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** What the characters keep of an installed pack read for them. */
interface ReadPack {
  readonly manifest: PackManifest;
  /**
   * The thumbnail of each asset some `asset` parameter of the pack offers,
   * by asset key; one that could not be made is left out.
   */
  readonly thumbnails: ReadonlyMap<string, StageAssetThumbnail>;
}

/**
 * `decls` frozen in place, each declaration and its options too, so a
 * reader of the section in main cannot change a manifest's declarations.
 */
function freezeDecls(decls: readonly ParamDecl[]): readonly ParamDecl[] {
  for (const decl of decls) {
    if (decl.type === 'choice') {
      for (const option of decl.options) {
        Object.freeze(option);
      }
    }
    if (decl.type === 'choice' || decl.type === 'asset') {
      Object.freeze(decl.options);
    }
    Object.freeze(decl);
  }
  return Object.freeze(decls);
}

/**
 * The thumbnails of the assets `manifest`'s `asset` parameters offer (pack
 * `pack`): an `image` whole, a `spritesheet` by its first frame (whole when
 * that frame is stored rotated or the sheet has none). The sheets are read
 * only when some parameter offers one, and a sheet that cannot be read
 * (`readSpritesheets` answers without it or throws) gets none, with one
 * line for the pack.
 */
function thumbnailsOf(
  pack: StagePack,
  manifest: PackManifest,
  readSpritesheets: CharactersOptions['readSpritesheets'],
): ReadonlyMap<string, StageAssetThumbnail> {
  const offered = new Set<string>();
  for (const character of manifest.characters) {
    for (const decl of character.params) {
      if (decl.type === 'asset') {
        for (const key of decl.options) {
          offered.add(key);
        }
      }
    }
  }
  const thumbnails = new Map<string, StageAssetThumbnail>();
  let sheets: Readonly<Record<string, PackSpritesheetEntry>> | undefined;
  let missing = 0;
  for (const key of offered) {
    const asset = Object.hasOwn(manifest.assets, key)
      ? manifest.assets[key]
      : undefined;
    if (asset === undefined) {
      continue; // manifestSchema checks that every option is an asset
    }
    if (asset.kind === 'image') {
      thumbnails.set(
        key,
        Object.freeze({
          url: packFileUrl(pack.id, pack.version, asset.path),
          frame: null,
        }),
      );
      continue;
    }
    sheets ??= spritesheetsOf(pack, readSpritesheets);
    const entry = Object.hasOwn(sheets, key) ? sheets[key] : undefined;
    if (entry === undefined) {
      missing += 1;
      continue;
    }
    const first = Object.values(entry.data.frames)[0];
    thumbnails.set(
      key,
      Object.freeze({
        url: packFileUrl(pack.id, pack.version, entry.image),
        frame:
          first === undefined || first.rotated === true
            ? null
            : Object.freeze({
                x: first.frame.x,
                y: first.frame.y,
                w: first.frame.w,
                h: first.frame.h,
              }),
      }),
    );
  }
  if (missing > 0) {
    log(
      `pack ${pack.id}: ${plural(missing, 'asset option has', 'asset options have')} no thumbnail (spritesheet not readable)`,
      'warn',
    );
  }
  return thumbnails;
}

/**
 * `readSpritesheets`' answer for `pack`, or `{}` when it throws (one line)
 * or is left out.
 */
function spritesheetsOf(
  pack: StagePack,
  readSpritesheets: CharactersOptions['readSpritesheets'],
): Readonly<Record<string, PackSpritesheetEntry>> {
  if (readSpritesheets === undefined) {
    return {};
  }
  try {
    return readSpritesheets(pack.id, pack.version);
  } catch (error) {
    log(
      `pack ${pack.id}: spritesheets read failed (${errorCode(error)})`,
      'error',
    );
    return {};
  }
}

/**
 * Each pack of `installed` that fits this stage and whose manifest could
 * be read, by pack id; one line for each one left out.
 */
function manifestsOf(
  installed: readonly StagePack[],
  readManifest: CharactersOptions['readManifest'],
  readSpritesheets: CharactersOptions['readSpritesheets'],
): ReadonlyMap<string, ReadPack> {
  const manifests = new Map<string, ReadPack>();
  for (const pack of installed) {
    if (!pack.compatibility.compatible) {
      log(
        `pack ${pack.id}: left out of characters (api-incompatible: ${pack.compatibility.reason}, needs API ${pack.compatibility.required})`,
        'warn',
      );
      continue;
    }
    let read: InstalledManifestResult;
    try {
      read = readManifest(pack.id, pack.version);
    } catch (error) {
      log(
        `pack ${pack.id}: left out of characters (manifest read failed: ${errorCode(error)})`,
        'error',
      );
      continue;
    }
    if (!read.ok) {
      const detail = read.detail === undefined ? '' : `: ${read.detail}`;
      log(
        `pack ${pack.id}: left out of characters (manifest ${read.code}${detail})`,
        'error',
      );
      continue;
    }
    for (const character of read.manifest.characters) {
      freezeDecls(character.params);
    }
    manifests.set(pack.id, {
      manifest: read.manifest,
      thumbnails: thumbnailsOf(pack, read.manifest, readSpritesheets),
    });
  }
  return manifests;
}

/**
 * The thumbnails of `character`'s `asset` parameters' options, from its
 * pack's `thumbnails`, in declaration and option order; frozen.
 */
function assetThumbnailsOf(
  character: PackCharacter,
  thumbnails: ReadonlyMap<string, StageAssetThumbnail>,
): StageAssetThumbnails {
  const own: Record<string, StageAssetThumbnail> = {};
  for (const decl of character.params) {
    if (decl.type !== 'asset') {
      continue;
    }
    for (const key of decl.options) {
      const thumbnail = thumbnails.get(key);
      if (thumbnail !== undefined) {
        own[key] = thumbnail;
      }
    }
  }
  return Object.freeze(own);
}

/** `record[key]` when it is an own key, else undefined. */
function ownEntry<T>(
  record: Readonly<Record<string, T>>,
  key: string,
): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

/** Every character of `manifests` with its effective values, keys sorted. */
function charactersOf(
  manifests: ReadonlyMap<string, ReadPack>,
  values: Pick<SettingsValues, 'fixedOverrides' | 'paramOverrides'>,
): StageCharacters {
  const entries: [string, StageCharacter][] = [];
  for (const [packId, { manifest, thumbnails }] of manifests) {
    for (const character of manifest.characters) {
      const key = characterKey(packId, character.id);
      const override = ownEntry(values.fixedOverrides, key);
      const params = ownEntry(values.paramOverrides, key);
      entries.push([
        key,
        Object.freeze({
          params: effectiveParams(character.params, params),
          fixed: effectiveFixed(character.defaults, override),
          fixedSources: fixedSources(character.defaults, override),
          scaleDefault: scaleDefault(character.defaults),
          wanderDefault: wanderDefault(character.defaults),
          paramDecls: character.params,
          paramSources: paramSources(character.params, params),
          assetThumbnails: assetThumbnailsOf(character, thumbnails),
        }),
      ]);
    }
  }
  entries.sort(([a], [b]) => compareKeys(a, b));
  return Object.freeze(Object.fromEntries(entries)) as StageCharacters;
}

/** The manifest character at `key` in `manifests`, or undefined. */
function characterAt(
  manifests: ReadonlyMap<string, ReadPack>,
  key: string,
): PackCharacter | undefined {
  for (const [packId, { manifest }] of manifests) {
    const found = manifest.characters.find(
      (character) => characterKey(packId, character.id) === key,
    );
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

/** Each character of `manifests`' declarations, by character key. */
function declsOf(
  manifests: ReadonlyMap<string, ReadPack>,
): ReadonlyMap<string, readonly ParamDecl[]> {
  const decls = new Map<string, readonly ParamDecl[]>();
  for (const [packId, { manifest }] of manifests) {
    for (const character of manifest.characters) {
      decls.set(characterKey(packId, character.id), character.params);
    }
  }
  return decls;
}

export function createCharacters({
  settings,
  packs,
  readManifest,
  readSpritesheets,
}: CharactersOptions): CharactersSource {
  let values = settings.get().values;
  /** The installed packs the manifests were read for. */
  let readFor = packs.get().packs.installed;
  let manifests = manifestsOf(readFor, readManifest, readSpritesheets);
  let decls = declsOf(manifests);
  let section: StageViewCharactersSections = {
    characters: charactersOf(manifests, values),
  };
  let compared = JSON.stringify(section.characters);
  const listeners = new Set<CharactersListener>();
  let watching = false;

  function describe(): string {
    return `${plural(Object.keys(section.characters).length, 'character', 'characters')} of ${plural(manifests.size, 'pack', 'packs')}`;
  }

  log(`characters: ${describe()}`);

  /** Works the section out again; tells the listeners when it changed. */
  function refresh(): void {
    const characters = charactersOf(manifests, values);
    const text = JSON.stringify(characters);
    if (text === compared) {
      return;
    }
    compared = text;
    section = { characters };
    log(`characters changed: ${describe()}`);
    const current = section;
    for (const listener of listeners) {
      try {
        listener(current);
      } catch (error) {
        log(`a change listener failed (${errorCode(error)})`, 'error');
      }
    }
  }

  return {
    get: () => section,

    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    watch() {
      if (watching) {
        return;
      }
      watching = true;
      settings.onChange((state) => {
        values = state.values;
        refresh();
      });
      packs.onChange((next) => {
        readFor = next.packs.installed;
        manifests = manifestsOf(readFor, readManifest, readSpritesheets);
        decls = declsOf(manifests);
        refresh();
      });
      // What changed between creation and now.
      values = settings.get().values;
      const installed = packs.get().packs.installed;
      if (installed !== readFor) {
        readFor = installed;
        manifests = manifestsOf(readFor, readManifest, readSpritesheets);
        decls = declsOf(manifests);
      }
      refresh();
    },

    isValidParam(character, key, value) {
      const decl = decls.get(character)?.find((each) => each.key === key);
      return decl !== undefined && isValidParamValue(decl, value);
    },

    previewOf(key, ops) {
      const character = characterAt(manifests, key);
      if (character === undefined) {
        return null;
      }
      const next = applySettingsOps(settings.get().values, ops);
      return {
        fixed: effectiveFixed(
          character.defaults,
          ownEntry(next.fixedOverrides, key),
        ),
        params: effectiveParams(
          character.params,
          ownEntry(next.paramOverrides, key),
        ),
      };
    },
  };
}
