/**
 * main/pool's demo mode (FR21 as changed on 2026-11-24): the controller on
 * fakes (with Story 5.3's draft and StageView `demo` section, in its I/O
 * matrix), then wired as main.ts wires it (main/detection on a fake clock,
 * main/pool's assigner and store on a real assignments.json in a temp
 * folder, the tray's 示範模式 template clicked) through the case that
 * started it: a character on a real session, demo mode showing another.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdapterContext } from '../../src/main/detection/adapter';
import { createDetection } from '../../src/main/detection/detection';
import { createAssigner, type DemoStage } from '../../src/main/pool/assign';
import {
  createDemoMode,
  DEMO_START_STATE,
  demoCharactersOf,
  type DemoCharacter,
  type DemoModeOptions,
  type DemoModeView,
} from '../../src/main/pool/demo-mode';
import { loadPool } from '../../src/main/pool/store';
import {
  demoCharacterItemId,
  demoItemId,
  trayMenuTemplate,
} from '../../src/main/windows/menu';
import {
  confidenceFor,
  detectionEventSchema,
  type SessionKey,
} from '../../src/shared/detection-events';
import type { DemoDraft, DemoDraftOp } from '../../src/shared/demo';
import type { CharacterKey, StagePack } from '../../src/shared/packs';
import {
  SETTINGS_DEFAULTS,
  type SettingsPatch,
  type SettingsState,
} from '../../src/shared/settings';
import {
  stageDemoSchema,
  type StageViewDemoSections,
  type StageViewPacksSections,
} from '../../src/shared/stage-view';
import { STATE_CODES, type StateCode } from '../../src/shared/states';
import { fakeClock } from '../helpers/fake-clock';

vi.mock('electron', () => import('../helpers/fake-electron'));

const CONTRACT: StagePack = {
  id: 'contract-pack',
  name: '契約測試包',
  version: '1.0.0',
  apiVersion: '1.0',
  compatibility: { compatible: true },
  characters: [
    { id: 'probe-one', name: '探針一', height: 110 },
    { id: 'probe-two', name: '探針二', height: 96 },
  ],
};
const DYNAMES_PACK: StagePack = {
  id: 'dynames',
  name: '力天使',
  version: '1.0.0',
  apiVersion: '1.0',
  compatibility: { compatible: true },
  characters: [{ id: 'dynames', name: '力天使 GN-002', height: 110 }],
};
const PROBE_ONE: CharacterKey = 'contract-pack/probe-one';
const PROBE_TWO: CharacterKey = 'contract-pack/probe-two';
const DYNAMES: CharacterKey = 'dynames/dynames';

const LISTED = {
  probeOne: { key: PROBE_ONE, label: '探針一（契約測試包）' },
  probeTwo: { key: PROBE_TWO, label: '探針二（契約測試包）' },
  dynames: { key: DYNAMES, label: '力天使 GN-002（力天使）' },
} as const satisfies Record<string, DemoCharacter>;

beforeEach(() => {
  for (const level of ['info', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Every `[pool]` console line logged so far, all levels. */
function poolLines(): string[] {
  return (['info', 'warn', 'error'] as const)
    .flatMap((level) =>
      vi
        .mocked(console[level])
        .mock.calls.map((call: unknown[]) => String(call[0])),
    )
    .filter((line) => line.startsWith('[pool] '));
}

/** main/settings with `set` ops on any field, and a failure to inject. */
function fakeSettings(demoCharacter: CharacterKey | null = null) {
  let state: SettingsState = {
    rev: 0,
    values: { ...SETTINGS_DEFAULTS, demoCharacter },
  };
  const listeners = new Set<(next: SettingsState) => void>();
  const patches: SettingsPatch[] = [];
  let failNext = false;
  return {
    patches,
    failNextPatch() {
      failNext = true;
    },
    get: () => state,
    onChange(listener: (next: SettingsState) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    patch(patch: SettingsPatch) {
      if (failNext) {
        failNext = false;
        throw new Error('no write');
      }
      patches.push(patch);
      let values = state.values;
      for (const op of patch.ops) {
        if (op.op === 'set') {
          values = { ...values, [op.field]: op.value };
        }
      }
      state = { rev: state.rev + 1, values };
      for (const listener of listeners) {
        listener(state);
      }
      return { rev: state.rev, merged: false, saved: true };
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

interface FakeOptions {
  readonly installed?: readonly StagePack[];
  readonly remembered?: CharacterKey | null;
  readonly watch?: boolean;
  readonly preview?: DemoModeOptions['preview'];
}

/**
 * Demo mode on fakes: `calls` records, in order, the batches, the
 * assigner's and detection's setDemo and the remembered character; `asks`
 * the chooser's questions (answer one with `answer`); `heard` the views.
 */
function onFakes({
  installed = [CONTRACT, DYNAMES_PACK],
  remembered = null,
  watch = true,
  preview,
}: FakeOptions = {}) {
  const calls: string[] = [];
  const settings = fakeSettings(remembered);
  settings.onChange((state) => {
    calls.push(`remember ${String(state.values.demoCharacter)}`);
  });
  const packs = fakePacks(installed);
  const asks: {
    characters: readonly DemoCharacter[];
    pick: (key: CharacterKey) => void;
  }[] = [];
  const demo = createDemoMode({
    detection: {
      setDemo(state: StateCode | null) {
        calls.push(`detection ${String(state)}`);
      },
    },
    assigner: {
      setDemo(stage: DemoStage | null) {
        calls.push(
          `assigner ${stage === null ? 'off' : String(stage.characterKey)}`,
        );
      },
    },
    settings,
    packs,
    chooseCharacter(characters, pick) {
      calls.push('ask');
      asks.push({ characters, pick });
    },
    batch(run) {
      calls.push('batch begins');
      try {
        run();
      } finally {
        calls.push('batch ends');
      }
    },
    ...(preview === undefined ? {} : { preview }),
  });
  if (watch) {
    demo.watch();
  }
  const heard: DemoModeView[] = [];
  demo.onChange((view) => {
    heard.push(view);
  });
  return { demo, calls, settings, packs, asks, heard };
}

describe('demoCharactersOf', () => {
  it('lists every character of the installed packs that fit this stage, by pack id then manifest order, labelled 角色（包）', () => {
    expect(demoCharactersOf([DYNAMES_PACK, CONTRACT], null)).toStrictEqual([
      LISTED.probeOne,
      LISTED.probeTwo,
      LISTED.dynames,
    ]);
  });

  it('puts the remembered one first, the rest in order', () => {
    expect(demoCharactersOf([CONTRACT, DYNAMES_PACK], DYNAMES)).toStrictEqual([
      LISTED.dynames,
      LISTED.probeOne,
      LISTED.probeTwo,
    ]);
    expect(demoCharactersOf([CONTRACT, DYNAMES_PACK], PROBE_TWO)).toStrictEqual(
      [LISTED.probeTwo, LISTED.probeOne, LISTED.dynames],
    );
  });

  it('a remembered one not installed changes nothing; a pack that does not fit this stage is left out', () => {
    const newer: StagePack = {
      ...DYNAMES_PACK,
      apiVersion: '1.9',
      compatibility: {
        compatible: false,
        reason: 'pack-newer',
        required: '1.9',
      },
    };
    expect(demoCharactersOf([CONTRACT, newer], DYNAMES)).toStrictEqual([
      LISTED.probeOne,
      LISTED.probeTwo,
    ]);
    expect(demoCharactersOf([], DYNAMES)).toStrictEqual([]);
  });
});

describe('demo mode', () => {
  it('starts off, the remembered character checked when it is installed', () => {
    expect(onFakes({ remembered: DYNAMES }).demo.view()).toStrictEqual({
      on: false,
      state: null,
      character: DYNAMES,
      characters: [LISTED.dynames, LISTED.probeOne, LISTED.probeTwo],
    });
    expect(
      onFakes({ remembered: 'gone-pack/gone' }).demo.view().character,
    ).toBeNull();
  });

  it('選角色: picking a character while off clears the stage, shows 休息中 with it and remembers it, as one change', () => {
    const { demo, calls, heard } = onFakes();

    demo.pickCharacter(DYNAMES);

    expect(DEMO_START_STATE).toBe('idle');
    expect(calls).toStrictEqual([
      'batch begins',
      `assigner ${DYNAMES}`,
      'detection idle',
      `remember ${DYNAMES}`,
      'batch ends',
    ]);
    const on: DemoModeView = {
      on: true,
      state: 'idle',
      character: DYNAMES,
      characters: [LISTED.dynames, LISTED.probeOne, LISTED.probeTwo],
    };
    expect(demo.view()).toStrictEqual(on);
    expect(heard).toStrictEqual([on]);
    expect(poolLines()).toStrictEqual([
      '[pool] demo mode on (a character picked)',
    ]);
  });

  it('切狀態: a state picked while on goes to the demo session alone; the character stays', () => {
    const { demo, calls } = onFakes();
    demo.pickCharacter(DYNAMES);
    calls.length = 0;

    for (const state of STATE_CODES) {
      demo.pickState(state);
      expect(demo.view()).toMatchObject({
        on: true,
        state,
        character: DYNAMES,
      });
    }

    expect(calls).toStrictEqual(
      STATE_CODES.flatMap((state) => [
        'batch begins',
        `detection ${state}`,
        'batch ends',
      ]),
    );
  });

  it('換角色: another character while on switches to it from 休息中; the same one again reloads it', () => {
    const { demo, calls } = onFakes();
    demo.pickCharacter(DYNAMES);
    demo.pickState('working');
    calls.length = 0;

    demo.pickCharacter(PROBE_ONE);
    demo.pickCharacter(PROBE_ONE);

    expect(calls).toStrictEqual([
      'batch begins',
      `assigner ${PROBE_ONE}`,
      'detection idle',
      `remember ${PROBE_ONE}`,
      'batch ends',
      'batch begins',
      `assigner ${PROBE_ONE}`,
      'detection idle',
      'batch ends',
    ]);
    expect(demo.view()).toMatchObject({ state: 'idle', character: PROBE_ONE });
  });

  it('a character not installed (a menu older than the packs) is refused with a warning', () => {
    const { demo, calls } = onFakes();

    demo.pickCharacter('gone-pack/gone');

    expect(calls).toStrictEqual([]);
    expect(demo.view().on).toBe(false);
    expect(poolLines()).toStrictEqual([
      '[pool] demo mode: the character picked is not installed',
    ]);
  });

  it('a state picked while off turns demo mode on with the remembered character, from that state', () => {
    const { demo, calls, asks } = onFakes({ remembered: PROBE_TWO });

    demo.pickState('approval');

    expect(asks).toStrictEqual([]);
    expect(calls).toStrictEqual([
      'batch begins',
      `assigner ${PROBE_TWO}`,
      'detection approval',
      'batch ends',
    ]);
    expect(demo.view()).toMatchObject({
      on: true,
      state: 'approval',
      character: PROBE_TWO,
    });
  });

  it.each([
    ['nothing remembered', null],
    ['the remembered one gone', 'gone-pack/gone'],
  ] as const)(
    '跳出選單: a state picked while off with %s asks which character to show, then shows that state with it',
    (_label, remembered) => {
      const { demo, calls, asks } = onFakes({ remembered });

      demo.pickState('thinking');

      expect(calls).toStrictEqual(['ask']);
      expect(demo.view().on).toBe(false);
      expect(asks.map((ask) => ask.characters)).toStrictEqual([
        [LISTED.probeOne, LISTED.probeTwo, LISTED.dynames],
      ]);

      asks[0]?.pick(DYNAMES);
      expect(calls.slice(1)).toStrictEqual([
        'batch begins',
        `assigner ${DYNAMES}`,
        'detection thinking',
        `remember ${DYNAMES}`,
        'batch ends',
      ]);
      expect(demo.view()).toMatchObject({
        on: true,
        state: 'thinking',
        character: DYNAMES,
      });
      expect(poolLines()).toContain(
        '[pool] demo mode: asking which character to show',
      );
    },
  );

  it('跳出選單: nothing is picked, nothing happens; a pick no longer installed is refused', () => {
    const { demo, calls, asks, packs } = onFakes();
    demo.pickState('thinking');
    expect(demo.view().on).toBe(false);

    packs.update([CONTRACT]);
    asks[0]?.pick(DYNAMES);

    expect(calls).toStrictEqual(['ask']);
    expect(demo.view().on).toBe(false);
  });

  it('沒有角色: a state picked while off with no character installed runs demo mode with none (the panel still shows the session)', () => {
    const { demo, calls, asks } = onFakes({ installed: [] });

    demo.pickState('error');

    expect(asks).toStrictEqual([]);
    expect(calls).toStrictEqual([
      'batch begins',
      'assigner null',
      'detection error',
      'batch ends',
    ]);
    expect(demo.view()).toStrictEqual({
      on: true,
      state: 'error',
      character: null,
      characters: [],
    });
    expect(poolLines()).toStrictEqual([
      '[pool] demo mode on (no character installed)',
    ]);
  });

  it('關閉: ends the demo session, then gives the stage back, as one change; nothing while off', () => {
    const { demo, calls, heard } = onFakes({ remembered: DYNAMES });
    demo.stop();
    expect(calls).toStrictEqual([]);

    demo.pickCharacter(DYNAMES);
    calls.length = 0;
    heard.length = 0;
    demo.stop();

    expect(calls).toStrictEqual([
      'batch begins',
      'detection null',
      'assigner off',
      'batch ends',
    ]);
    expect(demo.view()).toStrictEqual({
      on: false,
      state: null,
      character: DYNAMES,
      characters: [LISTED.dynames, LISTED.probeOne, LISTED.probeTwo],
    });
    expect(heard).toHaveLength(1);
    expect(poolLines()).toContain('[pool] demo mode off');
  });

  it('角色包移除: the character in use leaving (its pack removed, or a new version without it) turns demo mode off', () => {
    const { demo, calls, packs } = onFakes();
    demo.pickCharacter(PROBE_TWO);
    calls.length = 0;

    packs.update([
      { ...CONTRACT, version: '1.0.1', characters: [CONTRACT.characters[0]!] },
      DYNAMES_PACK,
    ]);

    expect(calls).toStrictEqual([
      'batch begins',
      'detection null',
      'assigner off',
      'batch ends',
    ]);
    expect(demo.view().on).toBe(false);
    expect(poolLines()).toContain(
      '[pool] demo mode off: its character is no longer installed',
    );
  });

  it('重新匯入: a new version that still has the character keeps demo mode as it is (the canvas reloads a pack whose version changed)', () => {
    const { demo, calls, packs, heard } = onFakes();
    demo.pickCharacter(DYNAMES);
    calls.length = 0;
    heard.length = 0;

    packs.update([CONTRACT, { ...DYNAMES_PACK, version: '1.0.1' }]);

    expect(calls).toStrictEqual([]);
    expect(demo.view()).toMatchObject({ on: true, character: DYNAMES });
    expect(heard).toStrictEqual([]);
  });

  it('follows the installed packs and the remembered character once watching: the menu hears each change of what it lists', () => {
    const { demo, packs, settings, heard } = onFakes();

    packs.update([DYNAMES_PACK]);
    settings.patch({
      baseRev: settings.get().rev,
      ops: [{ op: 'set', field: 'demoCharacter', value: DYNAMES }],
    });

    expect(heard).toStrictEqual([
      {
        on: false,
        state: null,
        character: null,
        characters: [LISTED.dynames],
      },
      {
        on: false,
        state: null,
        character: DYNAMES,
        characters: [LISTED.dynames],
      },
    ]);
    expect(demo.view()).toBe(heard[1]);
  });

  it('before watch(), a pack removed is not followed; watch() twice follows once', () => {
    const { demo, packs, heard, calls } = onFakes({ watch: false });
    demo.pickCharacter(DYNAMES);
    calls.length = 0;
    heard.length = 0;

    packs.update([CONTRACT]);
    expect(calls).toStrictEqual([]);

    demo.watch();
    demo.watch();
    packs.update([CONTRACT, DYNAMES_PACK]);
    packs.update([CONTRACT]);
    expect(calls.filter((call) => call === 'detection null')).toHaveLength(1);
  });

  it('a failed remember is logged; demo mode still goes on', () => {
    const { demo, settings } = onFakes();
    settings.failNextPatch();

    demo.pickCharacter(DYNAMES);

    expect(demo.view()).toMatchObject({ on: true, character: DYNAMES });
    expect(settings.get().values.demoCharacter).toBeNull();
    expect(poolLines()).toContain(
      '[pool] remembering the demo character failed (Error)',
    );
  });

  it('a listener that throws is logged; the others still hear', () => {
    const { demo, heard } = onFakes();
    demo.onChange(() => {
      throw new Error('menu gone');
    });

    demo.pickCharacter(DYNAMES);

    expect(heard).toHaveLength(1);
    expect(poolLines()).toContain('[pool] a demo mode listener failed (Error)');
  });

  it('an unsubscribed listener hears nothing more', () => {
    const { demo } = onFakes();
    const heard: DemoModeView[] = [];
    const unsubscribe = demo.onChange((view) => {
      heard.push(view);
    });
    unsubscribe();

    demo.pickCharacter(DYNAMES);

    expect(heard).toStrictEqual([]);
  });
});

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

/**
 * The character editing page's preview (Story 5.3) on fakes: `saved` is
 * what main/settings holds for PROBE_ONE (scale and one parameter, `bob`);
 * the stand-in for the characters' previewOf lays a draft's scale and
 * `bob` ops over it, and answers null for any other character (as for one
 * whose manifest cannot be read). Each section demo mode publishes goes
 * into `calls`, after the fakes' own, as `section on|off <state>
 * <character> <scale>/<bob>|-`.
 */
function previewFakes(options: FakeOptions = {}) {
  const saved = { scale: 1, bob: 2 };
  const previewed: string[] = [];
  const fakes = onFakes({
    ...options,
    preview: (key: CharacterKey, ops: readonly DemoDraftOp[]) => {
      previewed.push(key);
      if (key !== PROBE_ONE) {
        return null;
      }
      let { scale, bob } = saved;
      for (const op of ops) {
        if (op.op === 'setFixed' && op.param === 'scale') {
          scale = op.value ?? saved.scale;
        }
        if (op.op === 'setParam' && op.key === 'bob') {
          bob = typeof op.value === 'number' ? op.value : saved.bob;
        }
      }
      return { fixed: { ...FIXED, scale }, params: { bob } };
    },
  });
  const sections: StageViewDemoSections[] = [];
  fakes.demo.section.onChange((section) => {
    sections.push(section);
    const { on, state, character, preview } = section.demo;
    fakes.calls.push(
      `section ${on ? 'on' : 'off'} ${String(state)} ${String(character)} ${
        preview === null
          ? '-'
          : `${preview.fixed.scale}/${String(preview.params.bob)}`
      }`,
    );
  });
  return { ...fakes, saved, previewed, sections };
}

/** A draft of `key` with scale `scale` and, when given, `bob`. */
function draftOf(key: CharacterKey, scale: number, bob?: number): DemoDraft {
  return {
    characterKey: key,
    ops: [
      { op: 'setFixed', characterKey: key, param: 'scale', value: scale },
      ...(bob === undefined
        ? []
        : [
            {
              op: 'setParam' as const,
              characterKey: key,
              key: 'bob',
              value: bob,
            },
          ]),
    ],
  };
}

describe('I/O matrix', () => {
  it('開始預覽: picking a character while off turns the demo section on, 休息中, that character, no preview yet, in the batch that clears the stage', () => {
    const { demo, calls } = previewFakes();
    expect(demo.section.get()).toStrictEqual({
      demo: { on: false, state: null, character: null, preview: null },
    });

    demo.pickCharacter(PROBE_ONE);

    expect(calls).toStrictEqual([
      'batch begins',
      `assigner ${PROBE_ONE}`,
      'detection idle',
      `remember ${PROBE_ONE}`,
      `section on idle ${PROBE_ONE} -`,
      'batch ends',
    ]);
    expect(demo.section.get()).toStrictEqual({
      demo: { on: true, state: 'idle', character: PROBE_ONE, preview: null },
    });
    expect(stageDemoSchema.safeParse(demo.section.get().demo).success).toBe(
      true,
    );
  });

  it('即時反映: each draft of the character in use shows as its preview at once, in place of the one before; the same draft again tells nothing; nothing is saved', () => {
    const { demo, calls, settings } = previewFakes();
    demo.pickCharacter(PROBE_ONE);
    calls.length = 0;

    demo.setDraft(draftOf(PROBE_ONE, 1.2, 4));
    demo.setDraft(draftOf(PROBE_ONE, 1.5));
    demo.setDraft(draftOf(PROBE_ONE, 1.5));

    expect(calls).toStrictEqual([
      `section on idle ${PROBE_ONE} 1.2/4`,
      `section on idle ${PROBE_ONE} 1.5/2`,
    ]);
    expect(demo.section.get().demo.preview).toStrictEqual({
      characterKey: PROBE_ONE,
      fixed: { ...FIXED, scale: 1.5 },
      params: { bob: 2 },
    });
    expect(stageDemoSchema.safeParse(demo.section.get().demo).success).toBe(
      true,
    );
    // The one patch is the remembered character's.
    expect(settings.patches.map((patch) => patch.ops)).toStrictEqual([
      [{ op: 'set', field: 'demoCharacter', value: PROBE_ONE }],
    ]);
  });

  it('回到已存值: a null draft takes the preview away', () => {
    const { demo, calls } = previewFakes();
    demo.pickCharacter(PROBE_ONE);
    demo.setDraft(draftOf(PROBE_ONE, 1.2));
    calls.length = 0;

    demo.setDraft(null);

    expect(calls).toStrictEqual([`section on idle ${PROBE_ONE} -`]);
    expect(demo.section.get().demo.preview).toBeNull();
  });

  it('草稿不屬於演出角色: a draft of another character than the one in use has no preview; switching to its character shows it, switching away hides it', () => {
    const { demo, calls, previewed } = previewFakes();
    demo.pickCharacter(PROBE_TWO);
    calls.length = 0;

    demo.setDraft(draftOf(PROBE_ONE, 1.2));
    expect(calls).toStrictEqual([]);
    expect(previewed).toStrictEqual([]);
    expect(demo.section.get().demo.preview).toBeNull();

    demo.pickCharacter(PROBE_ONE);
    expect(demo.section.get().demo).toMatchObject({
      character: PROBE_ONE,
      preview: { characterKey: PROBE_ONE, fixed: { scale: 1.2 } },
    });

    demo.pickCharacter(PROBE_TWO);
    expect(demo.section.get().demo).toMatchObject({
      character: PROBE_TWO,
      preview: null,
    });
  });

  it('切狀態: a state picked while previewing reaches the section in the batch that shows it; the preview stays', () => {
    const { demo, calls } = previewFakes();
    demo.pickCharacter(PROBE_ONE);
    demo.setDraft(draftOf(PROBE_ONE, 1.2, 4));
    calls.length = 0;

    demo.pickState('working');

    expect(calls).toStrictEqual([
      'batch begins',
      'detection working',
      `section on working ${PROBE_ONE} 1.2/4`,
      'batch ends',
    ]);
  });

  it('儲存: a settings change works the preview out again, telling only a section that differs; the page then sends null and the saved values stand', () => {
    const { demo, calls, settings, saved } = previewFakes();
    demo.pickCharacter(PROBE_ONE);
    demo.setDraft(draftOf(PROBE_ONE, 1.2));
    calls.length = 0;

    // Saving the draft: the scale is saved, settings change.
    saved.scale = 1.2;
    settings.patch({
      baseRev: settings.get().rev,
      ops: [{ op: 'set', field: 'canvasDisplayId', value: 2 }],
    });
    expect(calls).toStrictEqual(['remember ' + PROBE_ONE]);

    // A settings change the preview reads.
    saved.bob = 6;
    settings.patch({
      baseRev: settings.get().rev,
      ops: [{ op: 'set', field: 'canvasDisplayId', value: 3 }],
    });
    expect(calls.at(-1)).toBe(`section on idle ${PROBE_ONE} 1.2/6`);

    demo.setDraft(null);
    expect(calls.at(-1)).toBe(`section on idle ${PROBE_ONE} -`);
  });

  it('結束: turning demo mode off ends the section first in the batch that gives the stage back, and drops the draft: on again, the character has no preview', () => {
    const { demo, calls } = previewFakes();
    demo.pickCharacter(PROBE_ONE);
    demo.setDraft(draftOf(PROBE_ONE, 1.2));
    calls.length = 0;

    demo.stop();

    expect(calls).toStrictEqual([
      'batch begins',
      'section off null null -',
      'detection null',
      'assigner off',
      'batch ends',
    ]);
    expect(demo.section.get()).toStrictEqual({
      demo: { on: false, state: null, character: null, preview: null },
    });

    demo.pickCharacter(PROBE_ONE);
    expect(demo.section.get().demo.preview).toBeNull();
  });

  it('S6 空的示範模式: on with no character installed, a pack installed goes on stage at once in the state shown, its first character, without asking; one more pack changes nothing', () => {
    const { demo, calls, packs, asks } = previewFakes({ installed: [] });
    demo.pickState('error');
    calls.length = 0;

    packs.update([CONTRACT]);

    expect(calls).toStrictEqual([
      'batch begins',
      `assigner ${PROBE_ONE}`,
      'detection error',
      `remember ${PROBE_ONE}`,
      `section on error ${PROBE_ONE} -`,
      'batch ends',
    ]);
    expect(demo.view()).toMatchObject({
      on: true,
      state: 'error',
      character: PROBE_ONE,
    });
    expect(asks).toStrictEqual([]);

    calls.length = 0;
    packs.update([CONTRACT, { ...CONTRACT, id: 'other-pack' }]);
    expect(calls).toStrictEqual([]);
  });

  it('S6 空的示範模式: the remembered character, when the pack installed has it, comes before the first one', () => {
    const { demo, packs } = previewFakes({
      installed: [],
      remembered: PROBE_TWO,
    });
    demo.pickState('done');

    packs.update([CONTRACT]);

    expect(demo.view()).toMatchObject({
      on: true,
      state: 'done',
      character: PROBE_TWO,
    });
  });

  it('S6 空的示範模式: the first character going on stage does not replace a remembered one whose pack is not installed', () => {
    const { demo, calls, packs } = previewFakes({
      installed: [],
      remembered: 'gone-pack/one',
    });
    demo.pickState('done');
    calls.length = 0;

    packs.update([CONTRACT]);

    expect(demo.view()).toMatchObject({ on: true, character: PROBE_ONE });
    expect(calls.filter((call) => call.startsWith('remember'))).toStrictEqual(
      [],
    );
  });

  it('結束: the character in use leaving turns the section off too', () => {
    const { demo, packs } = previewFakes();
    demo.pickCharacter(PROBE_ONE);
    demo.setDraft(draftOf(PROBE_ONE, 1.2));

    packs.update([{ ...CONTRACT, characters: [CONTRACT.characters[1]!] }]);

    expect(demo.section.get().demo).toStrictEqual({
      on: false,
      state: null,
      character: null,
      preview: null,
    });
  });

  it('a preview that cannot be worked out (character not installed, or previewOf throws, logged) leaves no preview; demo mode goes on', () => {
    const throwing = onFakes({
      preview: () => {
        throw new Error('manifest gone');
      },
    });
    throwing.demo.pickCharacter(PROBE_ONE);
    throwing.demo.setDraft(draftOf(PROBE_ONE, 1.2));
    expect(throwing.demo.section.get().demo).toMatchObject({
      on: true,
      preview: null,
    });
    expect(poolLines()).toContain(
      '[pool] working out the demo preview failed (Error)',
    );

    const { demo, previewed } = previewFakes();
    demo.pickCharacter(PROBE_TWO);
    demo.setDraft(draftOf(PROBE_TWO, 1.2));
    expect(previewed).toStrictEqual([PROBE_TWO]);
    expect(demo.section.get().demo).toMatchObject({
      on: true,
      character: PROBE_TWO,
      preview: null,
    });
  });
});

/**
 * 2026-11-24 13:12: 力天使 played a real session, demo mode's session got
 * a test pack's character, and switching states seemed to do nothing.
 * Wired as main.ts wires it, the tray's 示範模式 template clicked.
 */
describe('demo mode wired as main.ts wires it', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'awp-demo-mode-'));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    vi.useRealTimers();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function wire() {
    const clock = fakeClock();
    const settings = fakeSettings();
    let context: AdapterContext | undefined;
    const detection = createDetection({
      settings,
      monotonic: clock.monotonic,
      wall: clock.wall,
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
      adapters: [
        {
          source: 'claude-code',
          start(given: AdapterContext) {
            context = given;
          },
          stop() {},
        },
      ],
    });
    const store = loadPool({ file: path.join(dir, 'assignments.json') });
    const packs = fakePacks([CONTRACT, DYNAMES_PACK]);
    let made = 0;
    const assigner = createAssigner({
      detection,
      store,
      settings,
      packs,
      token: () => {
        made += 1;
        return `actor-${made}`;
      },
    });
    detection.onSynced((reported, unconfirmed) => {
      assigner.sync(reported, unconfirmed);
    });
    assigner.watchPool();
    const demo = createDemoMode({
      detection,
      assigner,
      settings,
      packs,
      chooseCharacter: () => {
        throw new Error('not asked here');
      },
    });
    demo.watch();
    const actions = {
      openPage: () => {},
      pickDemoCharacter: (key: CharacterKey) => {
        demo.pickCharacter(key);
      },
      pickDemoState: (state: StateCode) => {
        demo.pickState(state);
      },
      stopDemo: () => {
        demo.stop();
      },
      setPaused: () => {},
      quit: () => {},
    };
    /** Clicks the tray's 示範模式 item `id`, as demo mode shows it now. */
    const click = (id: string) => {
      const submenu = trayMenuTemplate(actions, demo.view()).find(
        (item) => item.id === 'demo',
      )?.submenu;
      const item = Array.isArray(submenu)
        ? submenu.find((entry) => entry.id === id)
        : undefined;
      if (typeof item?.click !== 'function') {
        throw new Error(`no item ${id}`);
      }
      (item.click as () => void)();
    };
    const emit = (sessionKey: SessionKey, type: 'session.start') => {
      context?.emit([
        detectionEventSchema.parse({
          type,
          source: 'claude-code',
          sessionKey,
          ts: clock.wall(),
          via: 'log',
          confidence: confidenceFor('log'),
        }),
      ]);
    };
    const ready = () => {
      context?.emit([{ type: 'sync.ready', source: 'claude-code' }], 'ok');
    };
    const cast = () =>
      assigner
        .get()
        .actors.map((actor) => [
          actor.sessionKey,
          actor.characterKey,
          actor.actorId,
          actor.state,
        ]);
    return { detection, demo, settings, store, click, emit, ready, cast };
  }

  it('示範力天使: picking it clears the stage, every state then plays on it alone, and 關閉 brings the real sessions back with their characters', () => {
    const { demo, settings, click, emit, ready, cast } = wire();
    ready();
    emit('claude-code:aaaa1111', 'session.start');
    emit('claude-code:bbbb2222', 'session.start');
    emit('claude-code:cccc3333', 'session.start');
    const before = cast().map(([key, character]) => [key, character]);
    expect(before).toStrictEqual([
      ['claude-code:aaaa1111', PROBE_ONE],
      ['claude-code:bbbb2222', PROBE_TWO],
      ['claude-code:cccc3333', DYNAMES],
    ]);

    click(demoCharacterItemId(DYNAMES));
    expect(cast()).toStrictEqual([['demo:1', DYNAMES, 'actor-4', 'idle']]);
    expect(settings.get().values.demoCharacter).toBe(DYNAMES);
    expect(demo.view().characters[0]?.key).toBe(DYNAMES);

    for (const state of STATE_CODES) {
      click(demoItemId(state));
      expect(cast()).toStrictEqual([['demo:1', DYNAMES, 'actor-4', state]]);
    }

    click(demoItemId(null));
    expect(cast().map(([key, character]) => [key, character])).toStrictEqual(
      before,
    );
    expect(demo.view()).toMatchObject({ on: false, character: DYNAMES });
  });

  it('next time, a state picked while off shows the remembered character at once', () => {
    const { demo, click, ready, cast } = wire();
    ready();
    click(demoCharacterItemId(PROBE_TWO));
    click(demoItemId(null));

    click(demoItemId('approval'));

    expect(cast()).toStrictEqual([
      ['demo:1', PROBE_TWO, 'actor-2', 'approval'],
    ]);
    expect(demo.view()).toMatchObject({ on: true, character: PROBE_TWO });
  });
});
