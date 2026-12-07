import { describe, expect, it } from 'vitest';
import {
  SETTINGS_DEFAULTS,
  settingsFieldSchemas,
} from '../../src/shared/settings';
import {
  DETECTION_ID_MAX_LENGTH,
  type SessionKey,
} from '../../src/shared/detection-events';
import { ADAPTER_HEALTH_CODES, SOURCE_CODES } from '../../src/shared/sources';
import {
  applyStageViewDelta,
  DISPLAY_LABEL_MAX_LENGTH,
  FIXED_SOURCE_CODES,
  displayIdSchema,
  stageAdapterSchema,
  stageAdaptersSchema,
  stageCanvasSchema,
  stageCharactersSchema,
  stageDisplaySchema,
  stageDisplaysSchema,
  stagePowerSchema,
  stageSessionSchema,
  stageSessionsSchema,
  stageViewDeltaSchema,
  stageViewSchema,
  stageViewSectionsSchema,
  stageViewSnapshotSchema,
  type StageView,
} from '../../src/shared/stage-view';
import { STATE_CODES } from '../../src/shared/states';
import { expectRejected, expectRoundTrip } from './schema-helpers';

/** The Design Notes example. */
const DISPLAY = {
  id: 1,
  label: 'Built-in Retina Display',
  bounds: { x: 0, y: 0, width: 1512, height: 982 },
  scaleFactor: 2,
  primary: true,
};
const SECOND = {
  id: 69733632,
  label: 'DELL U2720Q',
  bounds: { x: -2560, y: -300, width: 2560, height: 1440 },
  scaleFactor: 1.5,
  primary: false,
};
const CANVAS = {
  displayId: 1,
  bounds: { x: 0, y: 0, width: 1512, height: 982 },
  scaleFactor: 2,
  fallback: false,
};
const POWER = { suspended: false, locked: false };
const SESSION = {
  sessionKey: 'demo:1',
  source: 'demo',
  displayName: '示範',
  state: 'approval',
  confidence: 'exact',
} as const;
const CODEX_SESSION = {
  sessionKey: 'codex:0199a3c2-7f1e',
  source: 'codex',
  displayName: null,
  state: 'approval',
  confidence: 'inferred',
} as const;
const ADAPTER = { source: 'demo', health: 'ok' } as const;
const PACK = {
  id: 'sample-pack',
  name: '範例包',
  version: '1.2.0',
  apiVersion: '1.0',
  compatibility: { compatible: true } as const,
  characters: [
    { id: 'probe-a', name: '探針甲', height: 110 },
    { id: 'probe-b', name: '探針乙', height: 96.5 },
  ],
};

/** The `pool` section with `released`, nothing locked. */
function poolOf(released: SessionKey[]) {
  return { released, locked: [], lockOn: false };
}

const VIEW: StageView = {
  settings: { rev: 0, values: { ...SETTINGS_DEFAULTS, canvasDisplayId: null } },
  displays: [DISPLAY],
  canvas: CANVAS,
  power: POWER,
  sessions: [SESSION],
  adapters: [ADAPTER],
  pool: poolOf(['demo:1']),
  actors: [],
  packs: { installed: [PACK] },
  packImport: { phase: 'idle' },
  packExport: { phase: 'idle' },
  characters: {},
};
/** An actor of CODEX_SESSION, playing PACK's first character. */
const ACTOR = {
  actorId: '6f1d2c0e-0000-4000-8000-000000000001',
  sessionKey: CODEX_SESSION.sessionKey,
  characterKey: 'sample-pack/probe-a',
  state: CODEX_SESSION.state,
  confidence: CODEX_SESSION.confidence,
  displayName: CODEX_SESSION.displayName,
} as const;
const NEXT_SETTINGS = {
  rev: 4,
  values: { ...SETTINGS_DEFAULTS, canvasDisplayId: 69733632 },
};
/** The stage's fixed parameter defaults, as plain values. */
const FIXED = {
  scale: 1,
  inPool: true,
  badges: true,
  wander: {
    enabled: true,
    areas: [6, 7, 8],
    activity: 'medium',
    speed: 'medium',
  },
} as const;
/** PACK's two characters with their effective values (Story 3.6). */
const CHARACTERS = {
  'sample-pack/probe-a': {
    params: { glow: true, 'blink-every': 3, mood: 'calm' },
    fixed: FIXED,
  },
  'sample-pack/probe-b': {
    params: {},
    fixed: { ...FIXED, scale: 0.9, wander: { ...FIXED.wander, speed: 'slow' } },
  },
};
/** probe-b with where its fixed parameters come from (Story 5.1). */
const WITH_SOURCES = {
  ...CHARACTERS['sample-pack/probe-b'],
  fixedSources: { scale: 'pack', inPool: 'stage', badges: 'stage' },
};
/** probe-b also with what 還原預設 brings its scale back to (Story 5.1). */
const WITH_DEFAULT = {
  ...WITH_SOURCES,
  scaleDefault: { value: 0.9, source: 'pack' },
};
/**
 * probe-b with where each wander field comes from and what 還原預設 brings
 * each back to, as main/settings sends it (Story 5.1's second half).
 */
const WITH_WANDER = {
  ...WITH_DEFAULT,
  fixedSources: {
    ...WITH_SOURCES.fixedSources,
    wander: {
      enabled: 'user',
      areas: 'stage',
      activity: 'stage',
      speed: 'pack',
    },
  },
  wanderDefault: {
    enabled: { value: true, source: 'stage' },
    areas: { value: [6, 7, 8], source: 'stage' },
    activity: { value: 'medium', source: 'stage' },
    speed: { value: 'slow', source: 'pack' },
  },
};

describe('displayIdSchema', () => {
  it('accepts exactly what the canvasDisplayId setting accepts', () => {
    for (const id of [0, 1, 69733632, 2 ** 32 + 5, -1, 1.5, 2 ** 53, NaN]) {
      expect(displayIdSchema.safeParse(id).success, String(id)).toBe(
        settingsFieldSchemas.canvasDisplayId.safeParse(id).success,
      );
    }
  });
});

describe('stageDisplaySchema', () => {
  it.each([
    ['the design-notes display', DISPLAY],
    ['a display left of and above the primary', SECOND],
    ['an unnamed display', { ...DISPLAY, label: '' }],
    ['a fractional scale factor', { ...DISPLAY, scaleFactor: 1.25 }],
    [
      'a display with a work area (Story 4.1)',
      { ...DISPLAY, workArea: { x: 0, y: 25, width: 1512, height: 957 } },
    ],
  ])('round-trips %s', (_label, value) => {
    expectRoundTrip(stageDisplaySchema, value);
  });

  it.each([
    ['a negative id', { ...DISPLAY, id: -1 }],
    ['a fractional id', { ...DISPLAY, id: 1.5 }],
    ['an id past the safe integers', { ...DISPLAY, id: 2 ** 53 }],
    ['no label', { ...DISPLAY, label: undefined }],
    [
      'a label that is too long',
      { ...DISPLAY, label: 'x'.repeat(DISPLAY_LABEL_MAX_LENGTH + 1) },
    ],
    ['zero width', { ...DISPLAY, bounds: { ...DISPLAY.bounds, width: 0 } }],
    [
      'negative height',
      { ...DISPLAY, bounds: { ...DISPLAY.bounds, height: -1 } },
    ],
    ['fractional x', { ...DISPLAY, bounds: { ...DISPLAY.bounds, x: 0.5 } }],
    [
      'bounds with an extra key',
      { ...DISPLAY, bounds: { ...DISPLAY.bounds, z: 0 } },
    ],
    ['a zero scale factor', { ...DISPLAY, scaleFactor: 0 }],
    ['an infinite scale factor', { ...DISPLAY, scaleFactor: Infinity }],
    ['primary as a string', { ...DISPLAY, primary: 'yes' }],
    [
      'a fractional work area',
      { ...DISPLAY, workArea: { ...DISPLAY.bounds, y: 24.5 } },
    ],
    ['an undefined work area', { ...DISPLAY, workArea: undefined }],
    ['an extra key', { ...DISPLAY, rotation: 0 }],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageDisplaySchema, value);
  });
});

describe('stageDisplaysSchema', () => {
  it.each([
    ['no display', []],
    ['one display', [DISPLAY]],
    ['two displays', [DISPLAY, SECOND]],
    ['no primary display', [{ ...DISPLAY, primary: false }]],
  ])('round-trips %s', (_label, value) => {
    expectRoundTrip(stageDisplaysSchema, value);
  });

  it.each([
    ['two displays with one id', [DISPLAY, { ...SECOND, id: DISPLAY.id }]],
    ['two primary displays', [DISPLAY, { ...SECOND, primary: true }]],
    ['not a list', DISPLAY],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageDisplaysSchema, value);
  });
});

describe('stageCanvasSchema', () => {
  it.each([
    ['the design-notes canvas', CANVAS],
    ['a fallback canvas', { ...CANVAS, fallback: true }],
    [
      'a canvas with a work area (Story 4.1)',
      { ...CANVAS, workArea: { ...CANVAS.bounds, height: 957 } },
    ],
    ['null (not placed yet)', null],
  ])('round-trips %s', (_label, value) => {
    expectRoundTrip(stageCanvasSchema, value);
  });

  it.each([
    ['undefined', undefined],
    ['no fallback', { ...CANVAS, fallback: undefined }],
    ['a negative display id', { ...CANVAS, displayId: -1 }],
    ['zero width', { ...CANVAS, bounds: { ...CANVAS.bounds, width: 0 } }],
    [
      'a work area of zero height',
      { ...CANVAS, workArea: { ...CANVAS.bounds, height: 0 } },
    ],
    ['a negative scale factor', { ...CANVAS, scaleFactor: -2 }],
    ['an extra key', { ...CANVAS, primary: true }],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageCanvasSchema, value);
  });
});

describe('stagePowerSchema', () => {
  it.each([
    [POWER],
    [{ suspended: true, locked: false }],
    [{ suspended: false, locked: true }],
    [{ suspended: true, locked: true }],
  ])('round-trips %j', (value) => {
    expectRoundTrip(stagePowerSchema, value);
  });

  it.each([
    ['no locked', { suspended: false }],
    ['a number', { suspended: 0, locked: false }],
    ['an extra key', { ...POWER, idle: false }],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expectRejected(stagePowerSchema, value);
  });
});

describe('stageSessionSchema', () => {
  it.each([
    ['the demo session', SESSION],
    ['an inferred session with no display name yet', CODEX_SESSION],
    [
      'a display name at the longest',
      { ...SESSION, displayName: 'x'.repeat(DETECTION_ID_MAX_LENGTH) },
    ],
    ['a native id with a colon', { ...SESSION, sessionKey: 'demo:a:b' }],
  ])('round-trips %s', (_label, value) => {
    expectRoundTrip(stageSessionSchema, value);
  });

  it.each(STATE_CODES)('round-trips the state %s', (state) => {
    expectRoundTrip(stageSessionSchema, { ...SESSION, state });
  });

  it.each(SOURCE_CODES)('round-trips a session of %s', (source) => {
    expectRoundTrip(stageSessionSchema, {
      ...SESSION,
      source,
      sessionKey: `${source}:s1`,
    });
  });

  it.each([
    ['a key of another source', { ...SESSION, sessionKey: 'codex:1' }],
    ['a key with no native id', { ...SESSION, sessionKey: 'demo:' }],
    ['a key with no source', { ...SESSION, sessionKey: '1' }],
    [
      'an unknown source',
      { ...SESSION, source: 'claude', sessionKey: 'claude:1' },
    ],
    ['an unknown state', { ...SESSION, state: 'sleeping' }],
    ['a Chinese state name', { ...SESSION, state: '要你批准' }],
    ['an unknown confidence', { ...SESSION, confidence: 'maybe' }],
    ['an empty display name', { ...SESSION, displayName: '' }],
    [
      'a display name that is too long',
      { ...SESSION, displayName: 'x'.repeat(DETECTION_ID_MAX_LENGTH + 1) },
    ],
    ['no display name key', { ...SESSION, displayName: undefined }],
    ['no confidence', { ...SESSION, confidence: undefined }],
    ['an extra key', { ...SESSION, actorId: 'a1' }],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageSessionSchema, value);
  });
});

describe('stageSessionsSchema', () => {
  it.each([
    ['no session', []],
    ['one session', [SESSION]],
    ['two sessions', [SESSION, CODEX_SESSION]],
  ])('round-trips %s', (_label, value) => {
    expectRoundTrip(stageSessionsSchema, value);
  });

  it.each([
    ['two sessions with one key', [SESSION, { ...SESSION, state: 'done' }]],
    ['a bad session', [{ ...SESSION, state: 'sleeping' }]],
    ['not a list', SESSION],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageSessionsSchema, value);
  });
});

describe('stageAdapterSchema', () => {
  it.each(ADAPTER_HEALTH_CODES)('round-trips the health %s', (health) => {
    expectRoundTrip(stageAdapterSchema, { source: 'codex', health });
  });

  it.each([
    ['an unknown health', { ...ADAPTER, health: 'broken' }],
    ['a Chinese health name', { ...ADAPTER, health: '正常' }],
    ['an unknown source', { ...ADAPTER, source: 'claude' }],
    ['no health', { source: 'demo' }],
    ['an extra key', { ...ADAPTER, detail: 'x' }],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageAdapterSchema, value);
  });
});

describe('stageAdaptersSchema', () => {
  it.each([
    ['no adapter', []],
    ['one adapter', [ADAPTER]],
    ['two adapters', [ADAPTER, { source: 'codex', health: 'degraded' }]],
  ])('round-trips %s', (_label, value) => {
    expectRoundTrip(stageAdaptersSchema, value);
  });

  it.each([
    [
      'two adapters of one source',
      [ADAPTER, { ...ADAPTER, health: 'missing' }],
    ],
    ['not a list', ADAPTER],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageAdaptersSchema, value);
  });
});

describe('stageCharactersSchema (Story 3.6)', () => {
  it.each([
    ['two characters', CHARACTERS],
    ['no character', {}],
    [
      'a declared parameter keyed like a fixed one',
      {
        'sample-pack/probe-a': {
          params: { scale: 7, inpool: 'x' },
          fixed: FIXED,
        },
      },
    ],
    [
      'characters of two packs, sorted by key',
      {
        'another-pack/probe-z': CHARACTERS['sample-pack/probe-b'],
        ...CHARACTERS,
      },
    ],
    [
      'a character with where its fixed parameters come from (Story 5.1)',
      { 'sample-pack/probe-b': WITH_SOURCES },
    ],
    [
      'every source of scale, and both of inPool and badges',
      {
        'sample-pack/probe-a': {
          ...WITH_SOURCES,
          fixedSources: { scale: 'stage', inPool: 'user', badges: 'stage' },
        },
        'sample-pack/probe-b': {
          ...WITH_SOURCES,
          fixedSources: { scale: 'user', inPool: 'stage', badges: 'user' },
        },
      },
    ],
  ])('round-trips %s', (_label, value) => {
    expectRoundTrip(stageCharactersSchema, value);
  });

  it.each([
    ['inPool from the pack', { ...WITH_SOURCES.fixedSources, inPool: 'pack' }],
    ['badges from the pack', { ...WITH_SOURCES.fixedSources, badges: 'pack' }],
    ['an unknown source', { ...WITH_SOURCES.fixedSources, scale: 'manifest' }],
    ['a source missing', { scale: 'pack', inPool: 'stage' }],
    [
      'one wander source for every field',
      { ...WITH_SOURCES.fixedSources, wander: 'stage' },
    ],
    [
      'a wander field’s source missing',
      {
        ...WITH_SOURCES.fixedSources,
        wander: { enabled: 'user', areas: 'stage', activity: 'stage' },
      },
    ],
    [
      'an unknown wander source',
      {
        ...WITH_WANDER.fixedSources,
        wander: { ...WITH_WANDER.fixedSources.wander, speed: 'manifest' },
      },
    ],
    ['undefined', undefined],
    ['null', null],
  ])('rejects fixedSources with %s', (_label, fixedSources) => {
    expectRejected(stageCharactersSchema, {
      'sample-pack/probe-b': { ...WITH_SOURCES, fixedSources },
    });
  });

  it.each([
    ['from the pack', WITH_DEFAULT.scaleDefault],
    ['from the stage', { value: 1, source: 'stage' }],
  ])('round-trips a scaleDefault %s', (_label, scaleDefault) => {
    expectRoundTrip(stageCharactersSchema, {
      'sample-pack/probe-b': { ...WITH_DEFAULT, scaleDefault },
    });
  });

  it.each([
    ['from the user', { value: 0.9, source: 'user' }],
    ['off the grid', { value: 1.25, source: 'pack' }],
    ['a value missing', { source: 'stage' }],
    ['null', null],
  ])('rejects a scaleDefault %s', (_label, scaleDefault) => {
    expectRejected(stageCharactersSchema, {
      'sample-pack/probe-b': { ...WITH_DEFAULT, scaleDefault },
    });
  });

  it('round-trips a character with where each wander field comes from and what 還原預設 brings it back to (Story 5.1’s second half)', () => {
    expectRoundTrip(stageCharactersSchema, {
      'sample-pack/probe-b': WITH_WANDER,
    });
  });

  it.each([
    [
      'a field from the user',
      {
        ...WITH_WANDER.wanderDefault,
        speed: { value: 'slow', source: 'user' },
      },
    ],
    [
      'empty areas',
      { ...WITH_WANDER.wanderDefault, areas: { value: [], source: 'stage' } },
    ],
    [
      'a speed for activity',
      {
        ...WITH_WANDER.wanderDefault,
        activity: { value: 'fast', source: 'pack' },
      },
    ],
    [
      'a field missing',
      {
        enabled: WITH_WANDER.wanderDefault.enabled,
        areas: WITH_WANDER.wanderDefault.areas,
        activity: WITH_WANDER.wanderDefault.activity,
      },
    ],
    ['null', null],
  ])('rejects a wanderDefault with %s', (_label, wanderDefault) => {
    expectRejected(stageCharactersSchema, {
      'sample-pack/probe-b': { ...WITH_WANDER, wanderDefault },
    });
  });

  it('uses English codes for the sources', () => {
    expect(FIXED_SOURCE_CODES).toStrictEqual(['user', 'pack', 'stage']);
  });

  /**
   * probe-a with its pack parameters' declarations, sources and option
   * thumbnails, as main/settings sends them (Story 5.2).
   */
  const WITH_PARAMS = {
    params: { glow: true, skin: 'skin-sheet' },
    fixed: FIXED,
    paramDecls: [
      { key: 'glow', label: '發光', type: 'bool', default: true },
      {
        key: 'skin',
        label: '外觀',
        type: 'asset',
        options: ['skin-plain', 'skin-sheet'],
        default: 'skin-plain',
      },
    ],
    paramSources: { glow: 'pack', skin: 'user' },
    assetThumbnails: {
      'skin-plain': {
        url: 'pack://sample-pack/1.0.0/img/plain.png',
        frame: null,
      },
      'skin-sheet': {
        url: 'pack://sample-pack/1.0.0/img/sheet.png',
        frame: { x: 0, y: 32, w: 32, h: 32 },
      },
    },
  };

  it('round-trips a character with its parameters’ declarations, sources and option thumbnails (Story 5.2)', () => {
    expectRoundTrip(stageCharactersSchema, {
      'sample-pack/probe-a': WITH_PARAMS,
    });
    expectRoundTrip(stageCharactersSchema, {
      'sample-pack/probe-a': {
        ...WITH_PARAMS,
        params: {},
        paramDecls: [],
        paramSources: {},
        assetThumbnails: {},
      },
    });
  });

  it.each([
    ['a source from the stage', { paramSources: { glow: 'stage' } }],
    ['an unknown source', { paramSources: { glow: 'manifest' } }],
    [
      'an own __proto__ source key',
      { paramSources: JSON.parse('{"__proto__": "pack"}') as unknown },
    ],
    [
      'a declaration whose default is not an option',
      {
        paramDecls: [
          {
            key: 'skin',
            label: '外觀',
            type: 'asset',
            options: ['skin-plain'],
            default: 'skin-dots',
          },
        ],
      },
    ],
    [
      'a thumbnail with no url',
      { assetThumbnails: { 'skin-plain': { frame: null } } },
    ],
    [
      'a thumbnail frame off whole pixels',
      {
        assetThumbnails: {
          'skin-sheet': {
            url: 'pack://sample-pack/1.0.0/img/sheet.png',
            frame: { x: 0, y: 0, w: 31.5, h: 32 },
          },
        },
      },
    ],
    [
      'a thumbnail with an extra field',
      {
        assetThumbnails: {
          'skin-plain': {
            url: 'pack://sample-pack/1.0.0/img/plain.png',
            frame: null,
            rotated: true,
          },
        },
      },
    ],
  ])('rejects %s', (_label, change) => {
    expectRejected(stageCharactersSchema, {
      'sample-pack/probe-a': { ...WITH_PARAMS, ...change },
    });
  });

  it.each([
    [
      'keys out of order',
      {
        'sample-pack/probe-b': CHARACTERS['sample-pack/probe-b'],
        'sample-pack/probe-a': CHARACTERS['sample-pack/probe-a'],
      },
    ],
    [
      'a key that is not <packId>/<characterId>',
      { 'sample-pack': CHARACTERS['sample-pack/probe-a'] },
    ],
    [
      'an own __proto__ key',
      JSON.parse('{"__proto__": {"params": {}, "fixed": {}}}') as unknown,
    ],
    ['no fixed parameters', { 'sample-pack/probe-a': { params: {} } }],
    [
      'a fixed parameter missing',
      {
        'sample-pack/probe-a': {
          params: {},
          fixed: { scale: 1, inPool: true, wander: FIXED.wander },
        },
      },
    ],
    [
      'a scale off its grid',
      {
        'sample-pack/probe-a': { params: {}, fixed: { ...FIXED, scale: 1.05 } },
      },
    ],
    [
      'a wander missing a field',
      {
        'sample-pack/probe-a': {
          params: {},
          fixed: { ...FIXED, wander: { enabled: true, areas: [6] } },
        },
      },
    ],
    [
      'an extra field',
      { 'sample-pack/probe-a': { ...CHARACTERS['sample-pack/probe-a'], x: 1 } },
    ],
    [
      'a parameter key that is not an id',
      { 'sample-pack/probe-a': { params: { Glow: true }, fixed: FIXED } },
    ],
    [
      'a parameter value that is not a bool, number or string',
      { 'sample-pack/probe-a': { params: { glow: null }, fixed: FIXED } },
    ],
    ['a list', []],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageCharactersSchema, value);
  });
});

describe('stageViewSchema', () => {
  it('round-trips a view', () => {
    expectRoundTrip(stageViewSchema, VIEW);
  });

  it("round-trips a view with its characters' effective values (Story 3.6)", () => {
    expectRoundTrip(stageViewSchema, { ...VIEW, characters: CHARACTERS });
  });

  it('round-trips the view before ready: no displays, no canvas, no session, no adapter, nothing released', () => {
    expectRoundTrip(stageViewSchema, {
      ...VIEW,
      displays: [],
      canvas: null,
      sessions: [],
      adapters: [],
      pool: poolOf([]),
      packs: { installed: [] },
    });
  });

  it('round-trips a view with an actor (Story 3.4)', () => {
    expectRoundTrip(stageViewSchema, {
      ...VIEW,
      sessions: [SESSION, CODEX_SESSION],
      actors: [ACTOR],
    });
  });

  it('round-trips a released key with no session: one saved from an earlier run, before the sweep', () => {
    expectRoundTrip(stageViewSchema, {
      ...VIEW,
      sessions: [],
      pool: poolOf(['claude-code:a', 'demo:1']),
    });
  });

  it.each([
    ['no settings section', { ...VIEW, settings: undefined }],
    ['no displays section', { ...VIEW, displays: undefined }],
    ['no canvas section', { ...VIEW, canvas: undefined }],
    ['no power section', { ...VIEW, power: undefined }],
    ['no sessions section', { ...VIEW, sessions: undefined }],
    ['no adapters section', { ...VIEW, adapters: undefined }],
    ['no pool section', { ...VIEW, pool: undefined }],
    ['no packs section', { ...VIEW, packs: undefined }],
    ['no packImport section', { ...VIEW, packImport: undefined }],
    ['an unknown import phase', { ...VIEW, packImport: { phase: 'done' } }],
    ['no packExport section', { ...VIEW, packExport: undefined }],
    ['an unknown export phase', { ...VIEW, packExport: { phase: 'done' } }],
    [
      'installed packs out of order',
      {
        ...VIEW,
        packs: { installed: [PACK, { ...PACK, id: 'another-pack' }] },
      },
    ],
    ['a pack installed twice', { ...VIEW, packs: { installed: [PACK, PACK] } }],
    [
      'released keys out of order',
      { ...VIEW, pool: poolOf(['demo:1', 'claude-code:a']) },
    ],
    ['a key released twice', { ...VIEW, pool: poolOf(['demo:1', 'demo:1']) }],
    [
      'two sessions with one key',
      { ...VIEW, sessions: [SESSION, { ...SESSION, state: 'done' }] },
    ],
    [
      'an adapter with an unknown health',
      { ...VIEW, adapters: [{ ...ADAPTER, health: 'x' }] },
    ],
    ['an unknown section', { ...VIEW, world: [] }],
    ['no actors section', { ...VIEW, actors: undefined }],
    ['no characters section', { ...VIEW, characters: undefined }],
    [
      'an actor of a bad character key',
      { ...VIEW, actors: [{ ...ACTOR, characterKey: 'sample-pack' }] },
    ],
    [
      'bad settings',
      {
        ...VIEW,
        settings: {
          rev: 0,
          values: { ...SETTINGS_DEFAULTS, canvasDisplayId: -1 },
        },
      },
    ],
    ['bad displays', { ...VIEW, displays: [{ ...DISPLAY, id: -1 }] }],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageViewSchema, value);
  });
});

describe('stageViewSnapshotSchema', () => {
  it('round-trips a snapshot', () => {
    expectRoundTrip(stageViewSnapshotSchema, { rev: 0, view: VIEW });
  });

  it.each([
    ['no rev', { view: VIEW }],
    ['a negative rev', { rev: -1, view: VIEW }],
    ['no view', { rev: 0 }],
    ['an extra key', { rev: 0, view: VIEW, sections: {} }],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageViewSnapshotSchema, value);
  });
});

describe('stageViewSectionsSchema', () => {
  it('lists every section of the view', () => {
    expect(Object.keys(stageViewSectionsSchema.shape)).toStrictEqual(
      Object.keys(stageViewSchema.shape),
    );
  });
});

describe('stageViewDeltaSchema', () => {
  it.each([
    ['settings', { settings: NEXT_SETTINGS }],
    ['displays', { displays: [DISPLAY, SECOND] }],
    ['canvas', { canvas: { ...CANVAS, fallback: true } }],
    ['a canvas back to null', { canvas: null }],
    ['power', { power: { suspended: true, locked: false } }],
    [
      'displays and canvas together',
      { displays: [SECOND], canvas: { ...CANVAS, displayId: SECOND.id } },
    ],
    ['sessions', { sessions: [SESSION, CODEX_SESSION] }],
    ['no sessions any more', { sessions: [] }],
    ['adapters', { adapters: [ADAPTER] }],
    ['sessions and adapters together', { sessions: [], adapters: [] }],
    ['pool', { pool: poolOf(['codex:0199a3c2-7f1e', 'demo:1']) }],
    ['nothing released any more', { pool: poolOf([]) }],
    [
      'sessions and actors together (Story 3.4)',
      { sessions: [SESSION, CODEX_SESSION], actors: [ACTOR] },
    ],
    [
      'pool and actors together: a release takes the actor away',
      { pool: poolOf([ACTOR.sessionKey]), actors: [] },
    ],
    ['packs', { packs: { installed: [PACK] } }],
    ['no packs any more', { packs: { installed: [] } }],
    ['packImport', { packImport: { phase: 'reading' } }],
    [
      'packs and packImport together',
      {
        packs: { installed: [PACK] },
        packImport: {
          phase: 'result',
          outcome: 'installed',
          packId: PACK.id,
          name: PACK.name,
          version: PACK.version,
        },
      },
    ],
    ['packExport', { packExport: { phase: 'saving', packId: PACK.id } }],
    [
      'packs and packExport together',
      {
        packs: { installed: [] },
        packExport: {
          phase: 'result',
          outcome: 'failed',
          packId: PACK.id,
          code: 'not-installed',
        },
      },
    ],
    ['characters (Story 3.6)', { characters: CHARACTERS }],
    ['no characters any more', { characters: {} }],
    [
      'what one settings patch did, together (Story 3.6)',
      {
        settings: NEXT_SETTINGS,
        canvas: { ...CANVAS, displayId: SECOND.id },
        sessions: [CODEX_SESSION],
        actors: [ACTOR],
        characters: CHARACTERS,
      },
    ],
  ])('round-trips a delta with %s', (_label, sections) => {
    expectRoundTrip(stageViewDeltaSchema, { rev: 8, sections });
  });

  it.each([
    ['no sections', { rev: 1, sections: {} }],
    ['an undefined section', { rev: 1, sections: { settings: undefined } }],
    ['an undefined canvas', { rev: 1, sections: { canvas: undefined } }],
    ['an unknown section', { rev: 1, sections: { world: [] } }],
    ['undefined actors', { rev: 1, sections: { actors: undefined } }],
    ['undefined characters', { rev: 1, sections: { characters: undefined } }],
    [
      'characters out of order',
      {
        rev: 1,
        sections: {
          characters: {
            'sample-pack/probe-b': CHARACTERS['sample-pack/probe-b'],
            'sample-pack/probe-a': CHARACTERS['sample-pack/probe-a'],
          },
        },
      },
    ],
    [
      'two actors with one actor id',
      {
        rev: 1,
        sections: {
          actors: [ACTOR, { ...ACTOR, sessionKey: SESSION.sessionKey }],
        },
      },
    ],
    [
      'a bad section',
      { rev: 1, sections: { settings: { rev: 1, values: {} } } },
    ],
    ['bad power', { rev: 1, sections: { power: { suspended: true } } }],
    ['null displays', { rev: 1, sections: { displays: null } }],
    ['undefined sessions', { rev: 1, sections: { sessions: undefined } }],
    ['undefined pool', { rev: 1, sections: { pool: undefined } }],
    ['undefined packs', { rev: 1, sections: { packs: undefined } }],
    ['undefined packImport', { rev: 1, sections: { packImport: undefined } }],
    ['undefined packExport', { rev: 1, sections: { packExport: undefined } }],
    [
      'a packExport result with a path on the disk',
      {
        rev: 1,
        sections: {
          packExport: {
            phase: 'result',
            outcome: 'exported',
            packId: PACK.id,
            name: PACK.name,
            version: PACK.version,
            file: '/a.awpet',
          },
        },
      },
    ],
    [
      'a packImport result with a path on the disk',
      {
        rev: 1,
        sections: {
          packImport: { phase: 'result', outcome: 'cancelled', file: '/a' },
        },
      },
    ],
    [
      'a pack with served paths (they stay in main)',
      {
        rev: 1,
        sections: {
          packs: { installed: [{ ...PACK, servedPaths: ['entry.js'] }] },
        },
      },
    ],
    [
      'a pool with a bad key',
      {
        rev: 1,
        sections: { pool: { released: ['vim:1'], locked: [], lockOn: false } },
      },
    ],
    [
      'bad sessions',
      { rev: 1, sections: { sessions: [{ ...SESSION, state: 'x' }] } },
    ],
    [
      'good sessions with bad adapters',
      {
        rev: 1,
        sections: { sessions: [SESSION], adapters: [ADAPTER, ADAPTER] },
      },
    ],
    ['rev 0', { rev: 0, sections: { settings: NEXT_SETTINGS } }],
    ['a fractional rev', { rev: 1.5, sections: { settings: NEXT_SETTINGS } }],
    ['no rev', { sections: { settings: NEXT_SETTINGS } }],
    [
      'an extra key',
      { rev: 1, sections: { settings: NEXT_SETTINGS }, view: VIEW },
    ],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageViewDeltaSchema, value);
  });
});

describe('applyStageViewDelta', () => {
  it('replaces each section the delta carries, whole', () => {
    const next = applyStageViewDelta(VIEW, { settings: NEXT_SETTINGS });

    expect(next).toStrictEqual({ ...VIEW, settings: NEXT_SETTINGS });
    expect(VIEW.settings.values).toStrictEqual(SETTINGS_DEFAULTS);
  });

  it('replaces several sections at once and keeps the others', () => {
    const next = applyStageViewDelta(VIEW, {
      displays: [SECOND],
      canvas: null,
    });

    expect(next).toStrictEqual({
      settings: VIEW.settings,
      displays: [SECOND],
      canvas: null,
      power: POWER,
      sessions: [SESSION],
      adapters: [ADAPTER],
      pool: VIEW.pool,
      actors: VIEW.actors,
      packs: VIEW.packs,
      packImport: VIEW.packImport,
      packExport: VIEW.packExport,
      characters: VIEW.characters,
    });
  });
});
