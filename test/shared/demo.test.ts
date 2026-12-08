/**
 * The character editing page's preview (Story 5.3), its shared half: the
 * draft (`demo:set-draft`), StageView's `demo` section, the demo channels,
 * and withDemoPreview, which the overlay draws the view through.
 */
import { describe, expect, it } from 'vitest';
import {
  type DemoDraft,
  demoDraftSchema,
  withDemoPreview,
} from '../../src/shared/demo';
import {
  demoPickCharacter,
  demoPickState,
  demoSetDraft,
  demoStop,
  isIpcChannelName,
} from '../../src/shared/ipc';
import {
  SETTINGS_DEFAULTS,
  SETTINGS_PATCH_MAX_OPS,
} from '../../src/shared/settings';
import {
  type StageDemo,
  stageDemoSchema,
  stageViewDeltaSchema,
  stageViewSchema,
  type StageView,
} from '../../src/shared/stage-view';
import { expectRejected, expectRoundTrip } from './schema-helpers';

const K = 'sample-pack/probe-a';
const J = 'sample-pack/probe-b';

/** The stage's fixed parameter defaults. */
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

/** K and J as saved: K has two parameters, J one. */
const CHARACTERS = {
  [K]: {
    params: { glow: true, bob: 2 },
    fixed: FIXED,
    fixedSources: {
      scale: 'stage',
      inPool: 'stage',
      badges: 'stage',
    },
  },
  [J]: { params: { mood: 'calm' }, fixed: FIXED },
} as const;

const VIEW: StageView = {
  settings: { rev: 0, values: SETTINGS_DEFAULTS },
  displays: [],
  canvas: null,
  power: { suspended: false, locked: false },
  sessions: [],
  adapters: [],
  pool: { released: [], locked: [], lockOn: false },
  actors: [],
  packs: { installed: [] },
  packImport: { phase: 'idle' },
  packExport: { phase: 'idle' },
  characters: CHARACTERS,
};

const OFF: StageDemo = {
  on: false,
  state: null,
  character: null,
  preview: null,
};

/** K's draft: scale 120% and bob 4 (the Design Notes example). */
const DRAFT: DemoDraft = {
  characterKey: K,
  ops: [
    { op: 'setFixed', characterKey: K, param: 'scale', value: 1.2 },
    { op: 'setParam', characterKey: K, key: 'bob', value: 4 },
  ],
};

/** What saving DRAFT would make K. */
const PREVIEW = {
  characterKey: K,
  fixed: { ...FIXED, scale: 1.2 },
  params: { glow: true, bob: 4 },
} as const;

/** Demo mode on, playing K from 休息中, with DRAFT as its preview. */
const PREVIEWING: StageDemo = {
  on: true,
  state: 'idle',
  character: K,
  preview: PREVIEW,
};

describe('demoDraftSchema', () => {
  it('takes a draft of fixed and pack parameter ops, resets included, all for its character', () => {
    expectRoundTrip(demoDraftSchema, DRAFT);
    expectRoundTrip(demoDraftSchema, {
      characterKey: K,
      ops: [
        { op: 'setFixed', characterKey: K, param: 'scale', value: null },
        {
          op: 'setFixed',
          characterKey: K,
          param: 'wanderAreas',
          value: [0, 1],
        },
        { op: 'setParam', characterKey: K, key: 'glow', value: null },
      ],
    });
  });

  it('takes SETTINGS_PATCH_MAX_OPS ops, and refuses one more', () => {
    const op = { op: 'setParam', characterKey: K, key: 'bob', value: 4 };
    expectRoundTrip(demoDraftSchema, {
      characterKey: K,
      ops: Array.from({ length: SETTINGS_PATCH_MAX_OPS }, () => op),
    });
    expectRejected(demoDraftSchema, {
      characterKey: K,
      ops: Array.from({ length: SETTINGS_PATCH_MAX_OPS + 1 }, () => op),
    });
  });

  it.each([
    ['no ops (a page with no change sends null)', { characterKey: K, ops: [] }],
    [
      'an op for another character',
      {
        characterKey: K,
        ops: [{ op: 'setParam', characterKey: J, key: 'mood', value: 'busy' }],
      },
    ],
    [
      'an op that is not a fixed or pack parameter',
      {
        characterKey: K,
        ops: [{ op: 'set', field: 'demoCharacter', value: K }],
      },
    ],
    [
      'a scale off its grid',
      {
        characterKey: K,
        ops: [{ op: 'setFixed', characterKey: K, param: 'scale', value: 1.25 }],
      },
    ],
    ['a bad character key', { characterKey: 'probe-a', ops: DRAFT.ops }],
    ['an extra key', { ...DRAFT, saved: true }],
  ])('refuses %s', (_label, value) => {
    expectRejected(demoDraftSchema, value);
  });
});

describe('stageDemoSchema', () => {
  it.each([
    ['off', OFF],
    ['on, from 休息中, no draft', { ...PREVIEWING, preview: null }],
    ['on with no character installed', { ...OFF, on: true, state: 'working' }],
    ['previewing a draft', PREVIEWING],
  ])('takes %s', (_label, value) => {
    expectRoundTrip(stageDemoSchema, value);
  });

  it.each([
    ['off, naming a character', { ...OFF, character: K }],
    ['off with a state', { ...OFF, state: 'idle' }],
    ['off with a preview', { ...OFF, preview: PREVIEW }],
    ['on with no state', { ...PREVIEWING, state: null }],
    ['a preview of another character', { ...PREVIEWING, character: J }],
    [
      'a preview with a bad scale',
      { ...PREVIEWING, preview: { ...PREVIEW, fixed: { ...FIXED, scale: 3 } } },
    ],
    ['an extra key', { ...OFF, draft: null }],
  ])('refuses %s', (_label, value) => {
    expectRejected(stageDemoSchema, value);
  });

  it('is optional in the view and in a delta: a view without it still parses', () => {
    expectRoundTrip(stageViewSchema, VIEW);
    expectRoundTrip(stageViewSchema, { ...VIEW, demo: PREVIEWING });
    expectRoundTrip(stageViewDeltaSchema, {
      rev: 1,
      sections: { demo: PREVIEWING },
    });
    expectRejected(stageViewDeltaSchema, {
      rev: 1,
      sections: { demo: undefined },
    });
  });
});

describe('the demo channels', () => {
  it('are named <domain>:<action>, each answering null', () => {
    expect(
      [demoPickCharacter, demoPickState, demoStop, demoSetDraft].map(
        ({ channel }) => channel,
      ),
    ).toStrictEqual([
      'demo:pick-character',
      'demo:pick-state',
      'demo:stop',
      'demo:set-draft',
    ]);
    for (const contract of [
      demoPickCharacter,
      demoPickState,
      demoStop,
      demoSetDraft,
    ]) {
      expect(isIpcChannelName(contract.channel)).toBe(true);
      expectRoundTrip(contract.output, null);
      expectRejected(contract.output, undefined);
    }
  });

  it('take a character key, a state, nothing, and a draft or null', () => {
    expectRoundTrip(demoPickCharacter.input, [K]);
    expectRejected(demoPickCharacter.input, ['probe-a']);
    expectRejected(demoPickCharacter.input, [K, 'idle']);
    expectRoundTrip(demoPickState.input, ['working']);
    expectRejected(demoPickState.input, ['sleeping']);
    expectRoundTrip(demoStop.input, []);
    expectRejected(demoStop.input, [true]);
    expectRoundTrip(demoSetDraft.input, [DRAFT]);
    expectRoundTrip(demoSetDraft.input, [null]);
    expectRejected(demoSetDraft.input, []);
    expectRejected(demoSetDraft.input, [{ characterKey: K, ops: [] }]);
  });
});

describe('I/O matrix', () => {
  it('即時反映: the preview takes the place of the demo character’s fixed and params; its other fields, the other characters and the view handed in stay', () => {
    const view: StageView = { ...VIEW, demo: PREVIEWING };
    const before = structuredClone(view);

    const drawn = withDemoPreview(view);

    expect(drawn.characters).toStrictEqual({
      [K]: { ...CHARACTERS[K], fixed: PREVIEW.fixed, params: PREVIEW.params },
      [J]: CHARACTERS[J],
    });
    expect(Object.keys(drawn.characters)).toStrictEqual([K, J]);
    expect(drawn.characters[J]).toBe(view.characters[J]);
    expect({ ...drawn, characters: view.characters }).toStrictEqual(view);
    expect(view).toStrictEqual(before);
  });

  it.each([
    ['no demo section', VIEW],
    ['demo mode off', { ...VIEW, demo: OFF }],
    [
      '回到已存值 (no draft)',
      { ...VIEW, demo: { ...PREVIEWING, preview: null } },
    ],
    [
      'a preview of a character not in characters',
      {
        ...VIEW,
        characters: { [J]: CHARACTERS[J] },
        demo: PREVIEWING,
      },
    ],
  ])(
    '草稿不屬於演出角色 / 回到已存值: with %s the view is drawn as it is',
    (_label, view) => {
      expect(withDemoPreview(view as StageView)).toBe(view);
    },
  );
});
