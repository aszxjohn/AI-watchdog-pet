/**
 * main/settings' characters (Story 3.6, AD-23): each installed character's
 * effective parameters and fixed parameters, as StageView's `characters`
 * section. First on fake settings, packs and manifest reader; then wired
 * as main.ts wires it, with the contract test pack really installed,
 * replaced and removed in a temp folder.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inspectPack } from '../../src/main/packs/inspect';
import { installPack } from '../../src/main/packs/install';
import { readInstalledManifest } from '../../src/main/packs/manifest';
import { readPackManifest } from '../../src/main/packs/overlay-manifest';
import { removePack } from '../../src/main/packs/remove';
import { loadPacks, type PacksStore } from '../../src/main/packs/store';
import {
  type CharactersOptions,
  createCharacters,
} from '../../src/main/settings/characters';
import { applySettingsOps, loadSettings } from '../../src/main/settings/store';
import { createStageView } from '../../src/main/stage-view/stage-view';
import { createWindowsStageSource } from '../../src/main/windows/stage-sources';
import type { DemoDraftOp } from '../../src/shared/demo';
import {
  manifestSchema,
  type PackManifest,
  spritesheetSchema,
} from '../../src/shared/pack-api';
import type {
  InstalledManifestResult,
  PackSpritesheetEntry,
  StagePack,
} from '../../src/shared/packs';
import {
  SETTINGS_DEFAULTS,
  type SettingsState,
  type SettingsValues,
} from '../../src/shared/settings';
import {
  stageCharactersSchema,
  stageViewDeltaSchema,
  type StageViewDelta,
  type StageViewPacksSections,
} from '../../src/shared/stage-view';
import {
  CONTRACT_PACK_ID,
  contractManifest,
  contractPackFiles,
  itemsOf,
  manifestBytes,
  zipBuffer,
} from '../helpers/awpet';
import * as fake from '../helpers/fake-electron';

vi.mock('electron', () => import('../helpers/fake-electron'));

const ONE = `${CONTRACT_PACK_ID}/probe-one`;
const TWO = `${CONTRACT_PACK_ID}/probe-two`;

/** The stage's fixed parameter defaults, as plain values. */
const STAGE_FIXED = {
  scale: 1,
  inPool: true,
  badges: true,
  wander: {
    enabled: true,
    areas: [6, 7, 8],
    activity: 'medium',
    speed: 'medium',
  },
};

/** Every wander field from the stage default (Story 5.1's second half). */
const STAGE_WANDER_SOURCES = {
  enabled: 'stage',
  areas: 'stage',
  activity: 'stage',
  speed: 'stage',
};

/** Every fixed parameter from the stage default (Story 5.1). */
const STAGE_SOURCES = {
  scale: 'stage',
  inPool: 'stage',
  badges: 'stage',
  wander: STAGE_WANDER_SOURCES,
};

/** 還原預設 of a character whose manifest suggests no scale (Story 5.1). */
const STAGE_SCALE_DEFAULT = { value: 1, source: 'stage' };

/**
 * 還原預設 of each wander field of a character whose manifest suggests no
 * wander (Story 5.1's second half).
 */
const STAGE_WANDER_DEFAULT = {
  enabled: { value: true, source: 'stage' },
  areas: { value: [6, 7, 8], source: 'stage' },
  activity: { value: 'medium', source: 'stage' },
  speed: { value: 'medium', source: 'stage' },
};

/** probe-one's parameter declarations, in its manifest's order (Story 5.2). */
const ONE_DECLS = [
  { key: 'glow', label: '發光', type: 'bool', default: true },
  {
    key: 'bob',
    label: '上下擺動',
    type: 'number',
    min: 0,
    max: 8,
    step: 0.5,
    default: 2,
  },
  {
    key: 'skin',
    label: '外觀',
    type: 'asset',
    options: ['probe-one-plain', 'probe-one-dots'],
    default: 'probe-one-plain',
  },
];

/** probe-two's parameter declarations, in its manifest's order (Story 5.2). */
const TWO_DECLS = [
  {
    key: 'blink-every',
    label: '眨眼間隔（秒）',
    type: 'int',
    min: 1,
    max: 9,
    step: 2,
    default: 3,
  },
  {
    key: 'mood',
    label: '心情',
    type: 'choice',
    options: [
      { value: 'calm', label: '平靜' },
      { value: 'busy', label: '忙碌' },
    ],
    default: 'calm',
  },
];

/** The `pack://` URL of `file` in the contract pack's version 1.0.0. */
function contractUrl(file: string): string {
  return `pack://${CONTRACT_PACK_ID}/1.0.0/${file}`;
}

/**
 * probe-one's `skin` options' thumbnails (Story 5.2): two `image` assets,
 * each shown whole.
 */
const ONE_THUMBNAILS = {
  'probe-one-plain': {
    url: contractUrl('img/probe-one-plain.png'),
    frame: null,
  },
  'probe-one-dots': { url: contractUrl('img/probe-one-dots.png'), frame: null },
};

/**
 * The contract pack's two characters, with nothing overridden: probe-two's
 * manifest suggests scale 0.9.
 */
const CONTRACT_CHARACTERS = {
  [ONE]: {
    params: { glow: true, bob: 2, skin: 'probe-one-plain' },
    fixed: STAGE_FIXED,
    fixedSources: STAGE_SOURCES,
    scaleDefault: STAGE_SCALE_DEFAULT,
    wanderDefault: STAGE_WANDER_DEFAULT,
    paramDecls: ONE_DECLS,
    paramSources: { glow: 'pack', bob: 'pack', skin: 'pack' },
    assetThumbnails: ONE_THUMBNAILS,
  },
  [TWO]: {
    params: { 'blink-every': 3, mood: 'calm' },
    fixed: {
      ...STAGE_FIXED,
      scale: 0.9,
      wander: { ...STAGE_FIXED.wander, speed: 'slow' },
    },
    fixedSources: {
      ...STAGE_SOURCES,
      scale: 'pack',
      wander: { ...STAGE_WANDER_SOURCES, speed: 'pack' },
    },
    scaleDefault: { value: 0.9, source: 'pack' },
    wanderDefault: {
      ...STAGE_WANDER_DEFAULT,
      speed: { value: 'slow', source: 'pack' },
    },
    paramDecls: TWO_DECLS,
    paramSources: { 'blink-every': 'pack', mood: 'pack' },
    assetThumbnails: {},
  },
};

type RawManifest = Record<string, unknown> & {
  characters: Record<string, unknown>[];
};

/** The contract manifest, changed by `change`, checked. */
function manifestWith(change: (raw: RawManifest) => void = () => {}) {
  const raw = contractManifest() as RawManifest;
  change(raw);
  return manifestSchema.parse(raw);
}

/** A pack as main/packs' store lists it, for `manifest`. */
function stagePackOf(
  manifest: PackManifest,
  compatibility: StagePack['compatibility'] = { compatible: true },
): StagePack {
  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    apiVersion: manifest.apiVersion,
    characters: manifest.characters.map(({ id, name, height }) => ({
      id,
      name,
      height,
    })),
    compatibility,
  };
}

/** main/settings with only what the characters read; set() notifies. */
function fakeSettings(initial: Partial<SettingsValues> = {}) {
  let state: SettingsState = {
    rev: 0,
    values: { ...SETTINGS_DEFAULTS, ...initial },
  };
  const listeners = new Set<(next: SettingsState) => void>();
  return {
    get: () => state,
    onChange(listener: (next: SettingsState) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set(changed: Partial<SettingsValues>) {
      state = { rev: state.rev + 1, values: { ...state.values, ...changed } };
      for (const listener of listeners) {
        listener(state);
      }
    },
  };
}

/** main/packs' store: the installed packs, sorted by id. */
function fakePacks(initial: readonly StagePack[]) {
  const sorted = (list: readonly StagePack[]) =>
    [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let sections: StageViewPacksSections = {
    packs: { installed: sorted(initial) },
  };
  const listeners = new Set<(next: StageViewPacksSections) => void>();
  return {
    get: () => sections,
    onChange(listener: (next: StageViewPacksSections) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(installed: readonly StagePack[]) {
      sections = { packs: { installed: sorted(installed) } };
      for (const listener of listeners) {
        listener(sections);
      }
    },
  };
}

/**
 * main/packs' manifest reader over `manifests` (by `<id>@<version>`; a
 * missing one is unreadable). `calls` records each read; set() changes
 * what a version reads as (the same version installed again).
 */
function fakeReader(manifests: readonly PackManifest[]) {
  const table = new Map<string, InstalledManifestResult>(
    manifests.map((manifest) => [
      `${manifest.id}@${manifest.version}`,
      { ok: true, manifest },
    ]),
  );
  const calls: string[] = [];
  return {
    calls,
    set(packId: string, version: string, result: InstalledManifestResult) {
      table.set(`${packId}@${version}`, result);
    },
    read(packId: string, version: string): InstalledManifestResult {
      calls.push(`${packId}@${version}`);
      return (
        table.get(`${packId}@${version}`) ?? {
          ok: false,
          code: 'unreadable',
          detail: 'ENOENT',
        }
      );
    },
  };
}

let info: ReturnType<typeof vi.spyOn>;
let warn: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  info = vi.spyOn(console, 'info').mockImplementation(() => {});
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

function lines(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((call: unknown[]) => String(call[0]))
    .filter((line: string) => line.startsWith('[settings] '));
}

/** The characters source on fakes, watching, with what it told. */
function wire({
  installed = [manifestWith()],
  readable = installed,
  settings: initial = {},
  watch = true,
  readSpritesheets,
}: {
  installed?: readonly PackManifest[];
  readable?: readonly PackManifest[];
  settings?: Partial<SettingsValues>;
  watch?: boolean;
  readSpritesheets?: CharactersOptions['readSpritesheets'];
} = {}) {
  const settings = fakeSettings(initial);
  const packs = fakePacks(installed.map((manifest) => stagePackOf(manifest)));
  const reader = fakeReader(readable);
  const characters = createCharacters({
    settings,
    packs,
    readManifest: (packId, version) => reader.read(packId, version),
    ...(readSpritesheets === undefined ? {} : { readSpritesheets }),
  });
  const heard: unknown[] = [];
  characters.onChange((sections) => {
    heard.push(sections.characters);
  });
  if (watch) {
    characters.watch();
  }
  return { settings, packs, reader, characters, heard };
}

describe('the characters source', () => {
  it('starts with every character of every installed pack that fits, keys sorted, whether or not it is 上場 or in the pool', () => {
    const another = manifestWith((raw) => {
      raw.id = 'another-pack';
    });
    const { characters } = wire({
      installed: [manifestWith(), another],
      settings: {
        packEnabled: { [CONTRACT_PACK_ID]: false },
        fixedOverrides: { [ONE]: { inPool: false } },
      },
    });

    const section = characters.get().characters;
    expect(Object.keys(section)).toStrictEqual([
      'another-pack/probe-one',
      'another-pack/probe-two',
      ONE,
      TWO,
    ]);
    expect(stageCharactersSchema.safeParse(section).success).toBe(true);
    expect(section[ONE]?.fixed.inPool).toBe(false);
  });

  it('is empty with no pack installed', () => {
    const { characters } = wire({ installed: [] });
    expect(characters.get()).toStrictEqual({ characters: {} });
  });

  it('hands out frozen values', () => {
    const { characters } = wire();
    const section = characters.get().characters;
    const one = section[ONE];

    expect(Object.isFrozen(section)).toBe(true);
    expect(Object.isFrozen(one)).toBe(true);
    expect(Object.isFrozen(one?.params)).toBe(true);
    expect(Object.isFrozen(one?.fixed.wander.areas)).toBe(true);
    // Story 5.2: the declarations (each one and its options), the sources
    // and the thumbnails.
    expect(Object.isFrozen(one?.paramDecls)).toBe(true);
    const skin = one?.paramDecls?.find((decl) => decl.key === 'skin');
    expect(Object.isFrozen(skin)).toBe(true);
    expect(skin?.type === 'asset' && Object.isFrozen(skin.options)).toBe(true);
    const mood = section[TWO]?.paramDecls?.find((decl) => decl.key === 'mood');
    expect(
      mood?.type === 'choice' &&
        Object.isFrozen(mood.options) &&
        mood.options.every((option) => Object.isFrozen(option)),
    ).toBe(true);
    expect(Object.isFrozen(one?.paramSources)).toBe(true);
    expect(Object.isFrozen(one?.assetThumbnails)).toBe(true);
    expect(Object.isFrozen(one?.assetThumbnails?.['probe-one-dots'])).toBe(
      true,
    );
  });

  it('reads the manifests once at start, and again on every packs change, not on a settings change', () => {
    const { settings, packs, reader } = wire();
    expect(reader.calls).toStrictEqual([`${CONTRACT_PACK_ID}@1.0.0`]);

    settings.set({ fixedOverrides: { [TWO]: { inPool: false } } });
    expect(reader.calls).toHaveLength(1);

    packs.update(packs.get().packs.installed);
    expect(reader.calls).toStrictEqual([
      `${CONTRACT_PACK_ID}@1.0.0`,
      `${CONTRACT_PACK_ID}@1.0.0`,
    ]);
  });

  it('tells nothing when a change leaves the section as it was: a setting it does not read, or the packs listed again', () => {
    const { settings, packs, heard } = wire();

    settings.set({ canvasDisplayId: 5, doneMs: 2000 });
    settings.set({ packEnabled: { [CONTRACT_PACK_ID]: false } });
    packs.update(packs.get().packs.installed);

    expect(heard).toStrictEqual([]);
    expect(
      lines(info).filter((line) => line.includes('changed')),
    ).toStrictEqual([]);
  });

  it('follows nothing until watch(); watch() first catches up with what changed since creation, then follows settings and packs; a second watch() changes nothing', () => {
    const { settings, packs, reader, characters, heard } = wire({
      watch: false,
    });

    settings.set({ fixedOverrides: { [ONE]: { inPool: false } } });
    packs.update([]);
    expect(heard).toStrictEqual([]);
    expect(characters.get()).toStrictEqual({ characters: CONTRACT_CHARACTERS });

    characters.watch();
    expect(heard).toStrictEqual([{}]);
    expect(characters.get()).toStrictEqual({ characters: {} });

    characters.watch();
    packs.update([stagePackOf(manifestWith())]);

    // Heard once more (one subscription), with the values caught up.
    expect(heard).toHaveLength(2);
    expect(characters.get().characters[ONE]?.fixed.inPool).toBe(false);
    expect(characters.get().characters[TWO]?.fixed.inPool).toBe(true);
    expect(reader.calls).toStrictEqual([
      `${CONTRACT_PACK_ID}@1.0.0`,
      `${CONTRACT_PACK_ID}@1.0.0`,
    ]);
  });

  it('watch() reads no manifest again when the installed packs did not change since creation', () => {
    const { reader, characters, heard } = wire({ watch: false });

    characters.watch();

    expect(reader.calls).toStrictEqual([`${CONTRACT_PACK_ID}@1.0.0`]);
    expect(heard).toStrictEqual([]);
  });

  it('sorts the keys even when a manifest lists its characters out of id order; the schema takes the section', () => {
    const { characters } = wire({
      installed: [
        manifestWith((raw) => {
          raw.characters.reverse();
        }),
      ],
    });

    const section = characters.get().characters;
    expect(Object.keys(section)).toStrictEqual([ONE, TWO]);
    expect(stageCharactersSchema.safeParse(section).success).toBe(true);
  });

  it('sorts the keys by the whole key: pack mech-two comes before pack mech (`-` sorts before `/`)', () => {
    const mech = manifestWith((raw) => {
      raw.id = 'mech';
    });
    const mechTwo = manifestWith((raw) => {
      raw.id = 'mech-two';
    });
    const { characters } = wire({ installed: [mech, mechTwo] });

    const section = characters.get().characters;
    expect(Object.keys(section)).toStrictEqual([
      'mech-two/probe-one',
      'mech-two/probe-two',
      'mech/probe-one',
      'mech/probe-two',
    ]);
    expect(stageCharactersSchema.safeParse(section).success).toBe(true);
  });

  it('leaves out, with one line, a pack whose manifest read throws; the others stay', () => {
    const another = manifestWith((raw) => {
      raw.id = 'another-pack';
    });
    const settings = fakeSettings();
    const packs = fakePacks([
      stagePackOf(manifestWith()),
      stagePackOf(another),
    ]);
    const characters = createCharacters({
      settings,
      packs,
      readManifest: (packId) => {
        if (packId === 'another-pack') {
          throw Object.assign(new Error('boom'), { code: 'EIO' });
        }
        return { ok: true, manifest: manifestWith() };
      },
    });

    expect(Object.keys(characters.get().characters)).toStrictEqual([ONE, TWO]);
    expect(lines(error)).toStrictEqual([
      '[settings] pack another-pack: left out of characters (manifest read failed: EIO)',
    ]);
  });

  it('survives a listener that throws; the others still hear', () => {
    const { settings, characters } = wire();
    const later = vi.fn();
    characters.onChange(() => {
      throw new Error('listener bug');
    });
    characters.onChange(later);

    settings.set({ fixedOverrides: { [ONE]: { inPool: false } } });

    expect(later).toHaveBeenCalledOnce();
    expect(lines(error)).toContain(
      '[settings] a change listener failed (Error)',
    );
  });

  it('stops telling a listener once unsubscribed', () => {
    const { settings, characters } = wire();
    const listener = vi.fn();
    const stop = characters.onChange(listener);
    stop();

    settings.set({ fixedOverrides: { [ONE]: { inPool: false } } });

    expect(listener).not.toHaveBeenCalled();
  });

  it('logs counts and pack ids only, never a character or a value', () => {
    const { settings } = wire();
    settings.set({ fixedOverrides: { [ONE]: { inPool: false } } });

    expect(lines(info)).toStrictEqual([
      '[settings] characters: 2 characters of 1 pack',
      '[settings] characters changed: 2 characters of 1 pack',
    ]);
    expect(lines(info).join('\n')).not.toMatch(/probe|glow|calm|inPool/);
  });
});

describe('I/O matrix', () => {
  it('包預設: an installed pack that fits, with no override: each character has exactly its declared keys, each with its default', () => {
    const { characters } = wire();
    const section = characters.get().characters;

    expect(section[ONE]?.params).toStrictEqual({
      glow: true,
      bob: 2,
      skin: 'probe-one-plain',
    });
    expect(section[TWO]?.params).toStrictEqual({
      'blink-every': 3,
      mood: 'calm',
    });
    expect(characters.get()).toStrictEqual({ characters: CONTRACT_CHARACTERS });
  });

  it('固定參數預設: a character with no defaults: scale 1, inPool on, badges on, the stage wander', () => {
    const { characters } = wire();
    expect(characters.get().characters[ONE]?.fixed).toStrictEqual(STAGE_FIXED);
  });

  it('manifest 預設: defaults.scale 1.5 and a wander giving only areas: scale 1.5, areas from the manifest, the other wander fields from the stage', () => {
    const { characters } = wire({
      installed: [
        manifestWith((raw) => {
          raw.characters[0]!.defaults = {
            scale: 1.5,
            wander: { areas: [0, 1] },
          };
        }),
      ],
    });

    expect(characters.get().characters[ONE]?.fixed).toStrictEqual({
      ...STAGE_FIXED,
      scale: 1.5,
      wander: { ...STAGE_FIXED.wander, areas: [0, 1] },
    });
  });

  it('加入池子覆蓋: inPool false in fixedOverrides turns that character’s inPool off; its other fixed parameters, and the other character, stay', () => {
    const { settings, characters, heard } = wire();

    settings.set({ fixedOverrides: { [TWO]: { inPool: false } } });

    expect(heard).toStrictEqual([
      {
        ...CONTRACT_CHARACTERS,
        [TWO]: {
          ...CONTRACT_CHARACTERS[TWO],
          fixed: { ...CONTRACT_CHARACTERS[TWO].fixed, inPool: false },
          fixedSources: {
            ...CONTRACT_CHARACTERS[TWO].fixedSources,
            inPool: 'user',
          },
        },
      },
    ]);
    expect(characters.get().characters[ONE]).toStrictEqual(
      CONTRACT_CHARACTERS[ONE],
    );
  });

  it('參數與固定分開: a declared parameter keyed scale stays among the parameters; the fixed scale follows its own rule', () => {
    const { characters } = wire({
      installed: [
        manifestWith((raw) => {
          raw.characters[0]!.params = [
            {
              key: 'scale',
              label: '縮放',
              type: 'int',
              min: 1,
              max: 9,
              default: 4,
            },
          ];
        }),
      ],
    });

    expect(characters.get().characters[ONE]).toStrictEqual({
      params: { scale: 4 },
      fixed: STAGE_FIXED,
      fixedSources: STAGE_SOURCES,
      scaleDefault: STAGE_SCALE_DEFAULT,
      wanderDefault: STAGE_WANDER_DEFAULT,
      paramDecls: [
        {
          key: 'scale',
          label: '縮放',
          type: 'int',
          min: 1,
          max: 9,
          default: 4,
        },
      ],
      paramSources: { scale: 'pack' },
      assetThumbnails: {},
    });
  });

  // Story 5.1: what the character editing page saves, and where each value
  // comes from.
  it('改大小後儲存: scale 1.2 in fixedOverrides makes that character’s scale 1.2, from the user; the other character stays', () => {
    const { settings, characters, heard } = wire();

    settings.set({ fixedOverrides: { [ONE]: { scale: 1.2 } } });

    expect(heard).toHaveLength(1);
    expect(characters.get().characters[ONE]).toStrictEqual({
      ...CONTRACT_CHARACTERS[ONE],
      fixed: { ...STAGE_FIXED, scale: 1.2 },
      fixedSources: { ...STAGE_SOURCES, scale: 'user' },
    });
    expect(characters.get().characters[TWO]).toStrictEqual(
      CONTRACT_CHARACTERS[TWO],
    );
  });

  it('還原預設: once the override is gone, scale goes back to the pack’s suggestion (pack), or else the stage default (stage)', () => {
    const { settings, characters } = wire({
      settings: {
        fixedOverrides: { [ONE]: { scale: 1.2 }, [TWO]: { scale: 1.5 } },
      },
    });
    expect(characters.get().characters[TWO]?.fixed.scale).toBe(1.5);
    expect(characters.get().characters[TWO]?.fixedSources?.scale).toBe('user');
    // What 還原預設 will bring back is published while the override holds.
    expect(characters.get().characters[TWO]?.scaleDefault).toStrictEqual({
      value: 0.9,
      source: 'pack',
    });
    expect(characters.get().characters[ONE]?.scaleDefault).toStrictEqual(
      STAGE_SCALE_DEFAULT,
    );

    settings.set({ fixedOverrides: {} });

    expect(characters.get()).toStrictEqual({ characters: CONTRACT_CHARACTERS });
  });

  it('大小設成任一合法值: an override equal to the pack’s suggestion still counts as the user’s, and listeners hear the change of source', () => {
    const { settings, characters, heard } = wire();

    settings.set({ fixedOverrides: { [TWO]: { scale: 0.9 } } });

    expect(characters.get().characters[TWO]?.fixed).toStrictEqual(
      CONTRACT_CHARACTERS[TWO].fixed,
    );
    expect(characters.get().characters[TWO]?.fixedSources).toStrictEqual({
      ...CONTRACT_CHARACTERS[TWO].fixedSources,
      scale: 'user',
    });
    expect(heard).toHaveLength(1);
  });

  it('加入池子／名牌設回舞台預設: badges off in fixedOverrides turns that character’s badges off, from the user; with no entry they are on, from the stage', () => {
    const { settings, characters } = wire({
      settings: { fixedOverrides: { [ONE]: { badges: false } } },
    });
    expect(characters.get().characters[ONE]?.fixed.badges).toBe(false);
    expect(characters.get().characters[ONE]?.fixedSources).toStrictEqual({
      ...STAGE_SOURCES,
      badges: 'user',
    });

    settings.set({ fixedOverrides: {} });

    expect(characters.get().characters[ONE]).toStrictEqual(
      CONTRACT_CHARACTERS[ONE],
    );
  });

  // Story 5.1's second half: the wander fields, each with its own source
  // and 還原預設.
  it('逐欄來源: a manifest wander giving only speed: speed is 角色包建議 (pack), the other three wander fields 舞台預設 (stage), each with what 還原預設 brings back', () => {
    const { characters } = wire();
    const two = characters.get().characters[TWO];

    expect(two?.fixed.wander).toStrictEqual({
      ...STAGE_FIXED.wander,
      speed: 'slow',
    });
    expect(two?.fixedSources?.wander).toStrictEqual({
      ...STAGE_WANDER_SOURCES,
      speed: 'pack',
    });
    expect(two?.wanderDefault).toStrictEqual({
      ...STAGE_WANDER_DEFAULT,
      speed: { value: 'slow', source: 'pack' },
    });
  });

  it('改遊走後儲存: a wander override in fixedOverrides makes that character’s wander the new values, each from the user; 還原預設 values and the parameters stay', () => {
    const { settings, characters, heard } = wire();
    const wander = {
      enabled: false,
      areas: [0, 6, 7, 8],
      activity: 'high' as const,
      speed: 'fast' as const,
    };

    settings.set({ fixedOverrides: { [TWO]: { wander } } });

    expect(heard).toHaveLength(1);
    expect(characters.get().characters[TWO]).toStrictEqual({
      ...CONTRACT_CHARACTERS[TWO],
      fixed: { ...CONTRACT_CHARACTERS[TWO].fixed, wander },
      fixedSources: {
        ...CONTRACT_CHARACTERS[TWO].fixedSources,
        wander: {
          enabled: 'user',
          areas: 'user',
          activity: 'user',
          speed: 'user',
        },
      },
    });
    expect(characters.get().characters[ONE]).toStrictEqual(
      CONTRACT_CHARACTERS[ONE],
    );
  });

  it('換版本: another version that declares other parameters: the characters follow its manifest', () => {
    const { packs, reader, characters, heard } = wire();
    const next = manifestWith((raw) => {
      raw.version = '1.1.0';
      raw.characters[1]!.params = [
        { key: 'shy', label: '害羞', type: 'bool', default: false },
      ];
      delete raw.characters[1]!.defaults;
    });
    reader.set(CONTRACT_PACK_ID, '1.1.0', { ok: true, manifest: next });

    packs.update([stagePackOf(next)]);

    expect(reader.calls.at(-1)).toBe(`${CONTRACT_PACK_ID}@1.1.0`);
    expect(characters.get().characters[TWO]).toStrictEqual({
      params: { shy: false },
      fixed: STAGE_FIXED,
      fixedSources: STAGE_SOURCES,
      scaleDefault: STAGE_SCALE_DEFAULT,
      wanderDefault: STAGE_WANDER_DEFAULT,
      paramDecls: [{ key: 'shy', label: '害羞', type: 'bool', default: false }],
      paramSources: { shy: 'pack' },
      assetThumbnails: {},
    });
    expect(heard).toHaveLength(1);
  });

  it('換版本: the same version installed again over a changed manifest: read again and worked out again', () => {
    const { packs, reader, characters } = wire();
    reader.set(CONTRACT_PACK_ID, '1.0.0', {
      ok: true,
      manifest: manifestWith((raw) => {
        raw.characters = [raw.characters[0]!];
      }),
    });

    packs.update(packs.get().packs.installed);

    expect(Object.keys(characters.get().characters)).toStrictEqual([ONE]);
  });

  it('移除: a removed pack’s characters leave the section', () => {
    const another = manifestWith((raw) => {
      raw.id = 'another-pack';
    });
    const { packs, characters, heard } = wire({
      installed: [manifestWith(), another],
    });

    packs.update([stagePackOf(another)]);

    expect(Object.keys(characters.get().characters)).toStrictEqual([
      'another-pack/probe-one',
      'another-pack/probe-two',
    ]);
    expect(heard).toHaveLength(1);
  });

  it.each<[string, InstalledManifestResult, string]>([
    [
      'cannot be read',
      { ok: false, code: 'unreadable', detail: 'ENOENT' },
      'manifest unreadable: ENOENT',
    ],
    ['is not JSON', { ok: false, code: 'not-json' }, 'manifest not-json'],
    [
      'fails the schema',
      { ok: false, code: 'invalid-manifest' },
      'manifest invalid-manifest',
    ],
    [
      'is not that pack’s (another id or version)',
      { ok: false, code: 'mismatch' },
      'manifest mismatch',
    ],
  ])(
    '讀不到: a pack whose installed manifest %s is left out with one line naming it; the other pack stays',
    (_label, result, said) => {
      const another = manifestWith((raw) => {
        raw.id = 'another-pack';
      });
      const settings = fakeSettings();
      const packs = fakePacks([
        stagePackOf(manifestWith()),
        stagePackOf(another),
      ]);
      const reader = fakeReader([manifestWith()]);
      reader.set('another-pack', '1.0.0', result);

      const characters = createCharacters({
        settings,
        packs,
        readManifest: (packId, version) => reader.read(packId, version),
      });

      expect(characters.get()).toStrictEqual({
        characters: CONTRACT_CHARACTERS,
      });
      expect(lines(error)).toStrictEqual([
        `[settings] pack another-pack: left out of characters (${said})`,
      ]);
    },
  );

  it('讀不到: a pack that does not fit this stage’s API is left out, unread, with one line naming it; the other pack stays', () => {
    const another = manifestWith((raw) => {
      raw.id = 'another-pack';
    });
    const settings = fakeSettings();
    const packs = fakePacks([
      stagePackOf(manifestWith()),
      stagePackOf(another, {
        compatible: false,
        reason: 'pack-newer',
        required: '1.4',
      }),
    ]);
    const reader = fakeReader([manifestWith(), another]);

    const characters = createCharacters({
      settings,
      packs,
      readManifest: (packId, version) => reader.read(packId, version),
    });

    expect(characters.get()).toStrictEqual({ characters: CONTRACT_CHARACTERS });
    expect(reader.calls).toStrictEqual([`${CONTRACT_PACK_ID}@1.0.0`]);
    expect(lines(warn)).toStrictEqual([
      '[settings] pack another-pack: left out of characters (api-incompatible: pack-newer, needs API 1.4)',
    ]);
  });
  // Story 5.2: the pack parameters the user changed, where each value comes
  // from, and the asset options' thumbnails.
  it('改包參數後儲存: paramOverrides of probe-one (發光 off, 上下擺動 4, 外觀 probe-one-dots) become its params, each from the user; the other character stays', () => {
    const { settings, characters, heard } = wire();

    settings.set({
      paramOverrides: {
        [ONE]: { glow: false, bob: 4, skin: 'probe-one-dots' },
      },
    });

    expect(heard).toHaveLength(1);
    expect(characters.get().characters[ONE]).toStrictEqual({
      ...CONTRACT_CHARACTERS[ONE],
      params: { glow: false, bob: 4, skin: 'probe-one-dots' },
      paramSources: { glow: 'user', bob: 'user', skin: 'user' },
    });
    expect(characters.get().characters[TWO]).toStrictEqual(
      CONTRACT_CHARACTERS[TWO],
    );
  });

  it('還原: once the override is gone, the parameter is its declared default again, from the pack', () => {
    const { settings, characters } = wire({
      settings: {
        paramOverrides: { [ONE]: { bob: 4 }, [TWO]: { mood: 'busy' } },
      },
    });
    expect(characters.get().characters[ONE]?.params.bob).toBe(4);
    expect(characters.get().characters[ONE]?.paramSources?.bob).toBe('user');
    expect(characters.get().characters[TWO]?.params.mood).toBe('busy');

    settings.set({ paramOverrides: {} });

    expect(characters.get()).toStrictEqual({ characters: CONTRACT_CHARACTERS });
  });

  it('包更新後宣告改變: an override out of the new range, for an option gone or a key no longer declared gives the declared default, from the pack, while one that still fits applies; settings keep them all', () => {
    const overrides = Object.freeze({
      [ONE]: Object.freeze({
        glow: false,
        bob: 6,
        skin: 'probe-one-dots',
        tail: 'long',
      }),
    });
    const { settings, packs, reader, characters } = wire({
      settings: { paramOverrides: overrides },
    });
    expect(characters.get().characters[ONE]?.params).toStrictEqual({
      glow: false,
      bob: 6,
      skin: 'probe-one-dots',
    });
    expect(characters.isValidParam(ONE, 'bob', 6)).toBe(true);
    const next = manifestWith((raw) => {
      raw.version = '1.1.0';
      raw.characters[0]!.params = [
        { key: 'glow', label: '發光', type: 'bool', default: true },
        {
          key: 'bob',
          label: '上下擺動',
          type: 'number',
          min: 0,
          max: 4,
          step: 0.5,
          default: 2,
        },
        {
          key: 'skin',
          label: '外觀',
          type: 'asset',
          options: ['probe-one-plain'],
          default: 'probe-one-plain',
        },
      ];
    });
    reader.set(CONTRACT_PACK_ID, '1.1.0', { ok: true, manifest: next });

    packs.update([stagePackOf(next)]);

    const one = characters.get().characters[ONE];
    expect(one?.params).toStrictEqual({
      glow: false,
      bob: 2,
      skin: 'probe-one-plain',
    });
    expect(one?.paramSources).toStrictEqual({
      glow: 'user',
      bob: 'pack',
      skin: 'pack',
    });
    expect(one?.assetThumbnails).toStrictEqual({
      'probe-one-plain': {
        url: `pack://${CONTRACT_PACK_ID}/1.1.0/img/probe-one-plain.png`,
        frame: null,
      },
    });
    expect(settings.get().values.paramOverrides).toBe(overrides);
    expect(characters.isValidParam(ONE, 'bob', 6)).toBe(false);
    expect(characters.isValidParam(ONE, 'bob', 4)).toBe(true);
  });

  it('沒有參數: a character that declares no parameter has no params, declarations, sources or thumbnails', () => {
    const { characters } = wire({
      installed: [
        manifestWith((raw) => {
          raw.characters[1]!.params = [];
        }),
      ],
    });
    const two = characters.get().characters[TWO];

    expect(two?.params).toStrictEqual({});
    expect(two?.paramDecls).toStrictEqual([]);
    expect(two?.paramSources).toStrictEqual({});
    expect(two?.assetThumbnails).toStrictEqual({});
  });

  it('main 驗證: isValidParam takes a valid value of a key an installed character declares, by its manifest; it refuses an undeclared key, the wrong type, a value out of range, off the step or not an option, and a character not installed or of a pack that does not fit', () => {
    const another = manifestWith((raw) => {
      raw.id = 'another-pack';
    });
    const settings = fakeSettings();
    const packs = fakePacks([
      stagePackOf(manifestWith()),
      stagePackOf(another, {
        compatible: false,
        reason: 'pack-newer',
        required: '1.4',
      }),
    ]);
    const reader = fakeReader([manifestWith(), another]);
    const characters = createCharacters({
      settings,
      packs,
      readManifest: (packId, version) => reader.read(packId, version),
    });

    expect(characters.isValidParam(ONE, 'glow', false)).toBe(true);
    expect(characters.isValidParam(ONE, 'bob', 4)).toBe(true);
    expect(characters.isValidParam(ONE, 'bob', 0.5)).toBe(true);
    expect(characters.isValidParam(ONE, 'skin', 'probe-one-dots')).toBe(true);
    expect(characters.isValidParam(TWO, 'blink-every', 9)).toBe(true);
    expect(characters.isValidParam(TWO, 'mood', 'busy')).toBe(true);

    expect(characters.isValidParam(ONE, 'tail', true)).toBe(false);
    expect(characters.isValidParam(ONE, 'mood', 'busy')).toBe(false);
    expect(characters.isValidParam(ONE, 'glow', 1)).toBe(false);
    expect(characters.isValidParam(ONE, 'bob', '4')).toBe(false);
    expect(characters.isValidParam(ONE, 'bob', 8.5)).toBe(false);
    expect(characters.isValidParam(ONE, 'bob', 1.25)).toBe(false);
    expect(characters.isValidParam(TWO, 'blink-every', 4)).toBe(false);
    expect(characters.isValidParam(ONE, 'skin', 'spark')).toBe(false);
    expect(characters.isValidParam(TWO, 'mood', 'sleepy')).toBe(false);
    expect(
      characters.isValidParam(`${CONTRACT_PACK_ID}/probe-three`, 'glow', true),
    ).toBe(false);
    expect(
      characters.isValidParam('another-pack/probe-one', 'glow', false),
    ).toBe(false);
  });
});

/**
 * The contract manifest with probe-one's 外觀 also offering the pack's
 * spritesheet asset, `probe-two-sheet` (Story 5.2's thumbnails).
 */
function withSheetOption(raw: RawManifest): void {
  const skin = (raw.characters[0]!.params as Record<string, unknown>[])[2]!;
  skin.options = ['probe-one-plain', 'probe-two-sheet', 'probe-one-dots'];
}

// Story 5.3: the character editing page's draft as the demo character
// plays it (previewOf), never saved.
describe('I/O matrix', () => {
  const DRAFT: DemoDraftOp[] = [
    { op: 'setFixed', characterKey: ONE, param: 'scale', value: 1.2 },
    { op: 'setParam', characterKey: ONE, key: 'bob', value: 4 },
  ];

  it('即時反映: previewOf lays the draft over the saved values, exactly what saving it would make the character; the section and settings stay as they are', () => {
    const { settings, characters, heard } = wire({
      settings: {
        fixedOverrides: { [ONE]: { badges: false } },
        paramOverrides: { [ONE]: { glow: false } },
      },
    });
    const savedState = settings.get();
    const section = characters.get();

    const preview = characters.previewOf(ONE, DRAFT);

    expect(preview).toStrictEqual({
      fixed: { ...STAGE_FIXED, scale: 1.2, badges: false },
      params: { glow: false, bob: 4, skin: 'probe-one-plain' },
    });
    expect(characters.get()).toBe(section);
    expect(settings.get()).toBe(savedState);
    expect(heard).toStrictEqual([]);

    // Saving the same ops gives the same values.
    settings.set(applySettingsOps(savedState.values, DRAFT));
    const saved = characters.get().characters[ONE];
    expect(preview).toStrictEqual({
      fixed: saved?.fixed,
      params: saved?.params,
    });
  });

  it('草稿值不合宣告: in the preview, a draft value that does not fit the declaration as it is now (上下擺動 9, over its max) gives the declared default and a key not declared is ignored; the panel never sends such a draft (settings:patch refuses it whole)', () => {
    const { characters } = wire({
      settings: { paramOverrides: { [ONE]: { bob: 4 } } },
    });

    expect(
      characters.previewOf(ONE, [
        { op: 'setParam', characterKey: ONE, key: 'bob', value: 9 },
        { op: 'setParam', characterKey: ONE, key: 'tail', value: 'long' },
      ])?.params,
    ).toStrictEqual({ glow: true, bob: 2, skin: 'probe-one-plain' });
  });

  it('還原: a reset in the draft brings back the pack’s suggestion (probe-two’s scale 0.9); an op for another character changes nothing', () => {
    const { characters } = wire({
      settings: { fixedOverrides: { [TWO]: { scale: 1.5 } } },
    });

    expect(
      characters.previewOf(TWO, [
        { op: 'setFixed', characterKey: TWO, param: 'scale', value: null },
      ])?.fixed.scale,
    ).toBe(0.9);
    expect(
      characters.previewOf(TWO, [
        { op: 'setFixed', characterKey: ONE, param: 'scale', value: 2 },
      ])?.fixed.scale,
    ).toBe(1.5);
  });

  it('a character not installed, or of a pack left out (not readable), has no preview', () => {
    const { characters } = wire({ readable: [] });

    expect(characters.previewOf(ONE, DRAFT)).toBeNull();
    expect(
      wire().characters.previewOf(`${CONTRACT_PACK_ID}/gone`, DRAFT),
    ).toBeNull();
  });
});

/** The contract pack's sheet as main/packs hands it over, frames `frames`. */
function sheetEntry(
  frames: Record<string, Record<string, unknown>>,
): Record<string, PackSpritesheetEntry> {
  return {
    'probe-two-sheet': {
      image: 'img/probe-two-sheet.png',
      data: spritesheetSchema.parse({
        frames,
        meta: { image: 'probe-two-sheet.png' },
      }),
    },
  };
}

describe('I/O matrix', () => {
  it('縮圖: a spritesheet option is shown by its sheet’s image and first frame; the image options whole', () => {
    const readSpritesheets = vi.fn(() =>
      sheetEntry({
        'eyes-open': { frame: { x: 2, y: 0, w: 2, h: 2 } },
        'eyes-shut': { frame: { x: 0, y: 0, w: 2, h: 2 } },
      }),
    );
    const { characters } = wire({
      installed: [manifestWith(withSheetOption)],
      readSpritesheets,
    });

    const thumbnails = characters.get().characters[ONE]?.assetThumbnails;
    expect(thumbnails).toStrictEqual({
      ...ONE_THUMBNAILS,
      'probe-two-sheet': {
        url: contractUrl('img/probe-two-sheet.png'),
        frame: { x: 2, y: 0, w: 2, h: 2 },
      },
    });
    expect(Object.keys(thumbnails ?? {})).toStrictEqual([
      'probe-one-plain',
      'probe-two-sheet',
      'probe-one-dots',
    ]);
    expect(characters.get().characters[TWO]?.assetThumbnails).toStrictEqual({});
    expect(readSpritesheets).toHaveBeenCalledExactlyOnceWith(
      CONTRACT_PACK_ID,
      '1.0.0',
    );
    expect(
      stageCharactersSchema.safeParse(characters.get().characters).success,
    ).toBe(true);
  });

  it('縮圖: a sheet whose first frame is stored rotated, or that has no frame, is shown whole', () => {
    const sheets: Record<string, Record<string, unknown>>[] = [
      { turned: { frame: { x: 0, y: 0, w: 2, h: 4 }, rotated: true } },
      {},
    ];
    for (const frames of sheets) {
      const { characters } = wire({
        installed: [manifestWith(withSheetOption)],
        readSpritesheets: () => sheetEntry(frames),
      });

      expect(
        characters.get().characters[ONE]?.assetThumbnails?.['probe-two-sheet'],
      ).toStrictEqual({
        url: contractUrl('img/probe-two-sheet.png'),
        frame: null,
      });
    }
  });

  it('縮圖: the sheets are read only for a pack that offers one, once per manifest read, not on a settings change', () => {
    const plain = vi.fn(() => ({}));
    wire({ readSpritesheets: plain });
    expect(plain).not.toHaveBeenCalled();

    const readSpritesheets = vi.fn(() =>
      sheetEntry({ 'eyes-open': { frame: { x: 0, y: 0, w: 2, h: 2 } } }),
    );
    const { settings, packs } = wire({
      installed: [manifestWith(withSheetOption)],
      readSpritesheets,
    });
    settings.set({ paramOverrides: { [ONE]: { bob: 4 } } });
    expect(readSpritesheets).toHaveBeenCalledOnce();

    packs.update(packs.get().packs.installed);
    expect(readSpritesheets).toHaveBeenCalledTimes(2);
  });

  it.each<[string, CharactersOptions['readSpritesheets'], string, string]>([
    [
      'answers without it',
      () => ({}),
      'warn',
      '[settings] pack contract-pack: 1 asset option has no thumbnail (spritesheet not readable)',
    ],
    [
      'throws',
      () => {
        throw Object.assign(new Error('boom'), { code: 'EIO' });
      },
      'error',
      '[settings] pack contract-pack: spritesheets read failed (EIO)',
    ],
  ])(
    '縮圖讀不到: when reading the sheet %s, that option has no thumbnail and one line names the pack; the other options and fields are not affected',
    (_label, readSpritesheets, level, said) => {
      const { characters } = wire({
        installed: [manifestWith(withSheetOption)],
        readSpritesheets,
      });

      const one = characters.get().characters[ONE];
      expect(one?.assetThumbnails).toStrictEqual(ONE_THUMBNAILS);
      expect(one?.params).toStrictEqual(CONTRACT_CHARACTERS[ONE].params);
      expect(one?.paramDecls?.map((decl) => decl.key)).toStrictEqual([
        'glow',
        'bob',
        'skin',
      ]);
      expect(lines(level === 'warn' ? warn : error)).toContain(said);
    },
  );
});

// ---------------------------------------------------------------------------
// Wired as main.ts wires it.

describe('with main/packs and StageView, as main.ts wires them', () => {
  let dir: string;

  beforeEach(() => {
    fake.resetFakeElectron();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'awp-characters-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /** Installs the contract pack, its manifest changed by `change`. */
  async function install(
    packs: PacksStore,
    change: (raw: RawManifest) => void = () => {},
  ): Promise<void> {
    const raw = contractManifest() as RawManifest;
    change(raw);
    const files = contractPackFiles();
    files.set('manifest.json', manifestBytes(raw));
    const awpet = path.join(dir, `contract-${Math.random()}.awpet`);
    fs.writeFileSync(awpet, await zipBuffer(itemsOf(files)));
    const inspection = await inspectPack(awpet, packs);
    if (!inspection.ok) {
      throw new Error(JSON.stringify(inspection.rejection));
    }
    const installed = installPack(packs, inspection.plan);
    if (!installed.ok) {
      throw new Error(JSON.stringify(installed));
    }
  }

  /**
   * Real settings, packs store, manifest and spritesheet readers and
   * StageView, in main.ts's order: the characters watch right after
   * createStageView.
   */
  function wireStage() {
    const settings = loadSettings({ file: path.join(dir, 'settings.json') });
    const packs = loadPacks({ dir: path.join(dir, 'packs') });
    const characters = createCharacters({
      settings,
      packs,
      readManifest: (packId, version) =>
        readInstalledManifest(packs.dir, packId, version),
      readSpritesheets: (packId, version) => {
        const read = readPackManifest(packs, packId, version);
        return read.ok ? read.spritesheets : {};
      },
    });
    const hub = createStageView({
      settings,
      windows: createWindowsStageSource(),
      assigner: {
        get: () => ({
          sessions: [],
          adapters: [],
          pool: { released: [], locked: [], lockOn: false },
          actors: [],
        }),
        onChange: () => () => {},
      },
      packs,
      packImport: {
        get: () => ({ packImport: { phase: 'idle' } }),
        onChange: () => () => {},
      },
      packExport: {
        get: () => ({ packExport: { phase: 'idle' } }),
        onChange: () => () => {},
      },
      characters,
    });
    characters.watch();
    const subscriber = fake.createFakeWebContents(
      1,
      'app://panels/index.html',
      false,
    );
    hub.subscribe(subscriber);
    const deltas = () =>
      subscriber.sent.map(({ args }) => args[0] as StageViewDelta);
    return { settings, packs, hub, deltas };
  }

  /** The rev of the first delta in `deltas` that carries `section`. */
  function revOf(
    deltas: readonly StageViewDelta[],
    section: 'packs' | 'characters',
  ): number | undefined {
    return deltas.find((delta) => delta.sections[section] !== undefined)?.rev;
  }

  describe('I/O matrix', () => {
    it('安裝順序: a new pack’s characters come in a delta after the packs delta that lists it, never before', async () => {
      const { settings, packs, hub, deltas } = wireStage();
      expect(hub.snapshot().view.characters).toStrictEqual({});

      await install(packs);

      const packsRev = revOf(deltas(), 'packs');
      const charactersRev = revOf(deltas(), 'characters');
      expect(packsRev).toBeDefined();
      expect(charactersRev).toBeDefined();
      expect(packsRev as number).toBeLessThan(charactersRev as number);
      expect(hub.snapshot().view.characters).toStrictEqual(CONTRACT_CHARACTERS);
      for (const delta of deltas()) {
        expect(stageViewDeltaSchema.safeParse(delta).success).toBe(true);
      }
      settings.flushSync();
    });

    it('換版本: installing another version, then the same version again over a changed manifest: the characters follow each manifest', async () => {
      const { settings, packs, hub } = wireStage();
      await install(packs);

      await install(packs, (raw) => {
        raw.version = '1.1.0';
        (raw.characters[0]!.params as Record<string, unknown>[])[0]!.default =
          false;
      });
      expect(hub.snapshot().view.characters[ONE]?.params.glow).toBe(false);

      await install(packs, (raw) => {
        raw.version = '1.1.0';
        raw.characters[1]!.defaults = { scale: 1.8 };
      });
      expect(hub.snapshot().view.characters[ONE]?.params.glow).toBe(true);
      expect(hub.snapshot().view.characters[TWO]?.fixed).toStrictEqual({
        ...STAGE_FIXED,
        scale: 1.8,
      });
      settings.flushSync();
    });

    it('縮圖: a spritesheet option of an installed pack is shown by its sheet’s first frame, the sheet read from the pack’s folder as main.ts reads it (Story 5.2)', async () => {
      const { settings, packs, hub } = wireStage();

      await install(packs, withSheetOption);

      const one = hub.snapshot().view.characters[ONE];
      expect(one?.assetThumbnails).toStrictEqual({
        ...ONE_THUMBNAILS,
        'probe-two-sheet': {
          url: contractUrl('img/probe-two-sheet.png'),
          frame: { x: 0, y: 0, w: 2, h: 2 },
        },
      });
      settings.flushSync();
    });

    it('改大小後儲存: a settings patch with setFixed scale 1.2 and badges off reaches StageView as that character’s values and sources; value null puts the pack’s suggestion back', async () => {
      const { settings, packs, hub, deltas } = wireStage();
      await install(packs);

      settings.patch({
        baseRev: 0,
        ops: [
          {
            op: 'setFixed',
            characterKey: TWO,
            param: 'scale',
            value: 1.2,
          },
          {
            op: 'setFixed',
            characterKey: TWO,
            param: 'badges',
            value: false,
          },
        ],
      });

      expect(hub.snapshot().view.characters[TWO]).toStrictEqual({
        ...CONTRACT_CHARACTERS[TWO],
        fixed: { ...CONTRACT_CHARACTERS[TWO].fixed, scale: 1.2, badges: false },
        fixedSources: {
          ...CONTRACT_CHARACTERS[TWO].fixedSources,
          scale: 'user',
          badges: 'user',
        },
      });
      expect(hub.snapshot().view.characters[ONE]).toStrictEqual(
        CONTRACT_CHARACTERS[ONE],
      );

      settings.patch({
        baseRev: 1,
        ops: [
          { op: 'setFixed', characterKey: TWO, param: 'scale', value: null },
          { op: 'setFixed', characterKey: TWO, param: 'badges', value: null },
        ],
      });

      expect(hub.snapshot().view.characters).toStrictEqual(CONTRACT_CHARACTERS);
      for (const delta of deltas()) {
        expect(stageViewDeltaSchema.safeParse(delta).success).toBe(true);
      }
      settings.flushSync();
    });

    it('改遊走後儲存: a settings patch with the four wander setFixed reaches StageView as that character’s fixed.wander, from the user; resetting them puts the pack’s and the stage’s back', async () => {
      const { settings, packs, hub, deltas } = wireStage();
      await install(packs);

      settings.patch({
        baseRev: 0,
        ops: [
          {
            op: 'setFixed',
            characterKey: TWO,
            param: 'wanderEnabled',
            value: false,
          },
          {
            op: 'setFixed',
            characterKey: TWO,
            param: 'wanderAreas',
            value: [0, 6, 7, 8],
          },
          {
            op: 'setFixed',
            characterKey: TWO,
            param: 'wanderActivity',
            value: 'high',
          },
          {
            op: 'setFixed',
            characterKey: TWO,
            param: 'wanderSpeed',
            value: 'fast',
          },
        ],
      });

      const two = hub.snapshot().view.characters[TWO];
      expect(two?.fixed.wander).toStrictEqual({
        enabled: false,
        areas: [0, 6, 7, 8],
        activity: 'high',
        speed: 'fast',
      });
      expect(two?.fixedSources?.wander).toStrictEqual({
        enabled: 'user',
        areas: 'user',
        activity: 'user',
        speed: 'user',
      });
      // The pack's parameters are untouched: fixed parameters never reach it.
      expect(two?.params).toStrictEqual(CONTRACT_CHARACTERS[TWO].params);

      settings.patch({
        baseRev: 1,
        ops: (
          [
            'wanderEnabled',
            'wanderAreas',
            'wanderActivity',
            'wanderSpeed',
          ] as const
        ).map((param) => ({
          op: 'setFixed' as const,
          characterKey: TWO,
          param,
          value: null,
        })),
      });

      expect(hub.snapshot().view.characters).toStrictEqual(CONTRACT_CHARACTERS);
      for (const delta of deltas()) {
        expect(stageViewDeltaSchema.safeParse(delta).success).toBe(true);
      }
      settings.flushSync();
    });

    it('移除: removing the pack takes its characters out of StageView', async () => {
      const { settings, packs, hub, deltas } = wireStage();
      await install(packs);
      const before = deltas().length;

      expect(removePack(packs, CONTRACT_PACK_ID)).toStrictEqual({ ok: true });

      const after = deltas().slice(before);
      expect(after.map((delta) => Object.keys(delta.sections))).toStrictEqual([
        ['packs'],
        ['characters'],
      ]);
      expect(hub.snapshot().view.characters).toStrictEqual({});
      settings.flushSync();
    });
  });
});
