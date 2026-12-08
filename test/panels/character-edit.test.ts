/**
 * The 角色編輯 page (Story 5.1, and the wander fields of its second half):
 * which characters it offers, what each field shows and where it comes
 * from, the patch 儲存 sends, the save outcomes, and the question before
 * leaving unsaved changes; its preview bar and the draft it sends main's
 * demo mode (Story 5.3).
 */
import { describe, expect, it, vi } from 'vitest';
import {
  BADGES_LABEL,
  CHARACTER_EDIT_PATCH_FAILED,
  CHARACTER_NOT_FOUND_TEXT,
  CHARACTER_PREVIEW_FAILURES,
  type CharacterDraft,
  type CharacterEditActionState,
  type CharacterEditView,
  characterEditView,
  characterOptions,
  characterPreviewSync,
  type CharacterPreviewState,
  createCharacterEditActions,
  createCharacterPreviewActions,
  createPreviewDraftSender,
  ASSET_THUMBNAIL_SIZE,
  editDraft,
  editParamDraft,
  FIXED_SOURCE_TEXTS,
  IDLE_CHARACTER_EDIT_ACTIONS,
  IDLE_CHARACTER_PREVIEW,
  leaveConfirm,
  NO_CHARACTERS_TEXT,
  NO_PACK_PARAMS_TEXT,
  type PackParamFieldView,
  panelNavigation,
  PREVIEW_LABEL,
  PREVIEW_STATE_LABEL,
  PREVIEW_STATE_OPTIONS,
  previewErrorText,
  RESET_LABEL,
  SCALE_LABEL,
  SCALE_PERCENT,
  scaleFromPercent,
  scalePercent,
  saveErrorText,
  sourceText,
  STOP_PREVIEW_LABEL,
  toggledAreas,
  WANDER_ACTIVITY_LABEL,
  WANDER_AREA_NAMES,
  WANDER_AREAS_LABEL,
  WANDER_AREAS_MIN_HINT,
  WANDER_ENABLED_LABEL,
  WANDER_SPEED_LABEL,
  type FixedFieldView,
} from '../../src/panels/character-edit';
import { NOT_SAVED_TEXT } from '../../src/panels/display-options';
import { isolatedName } from '../../src/panels/pack-import';
import {
  IN_POOL_LABEL,
  inPoolOp,
  packListView,
} from '../../src/panels/pack-list';
import { SAVED_TEXT } from '../../src/panels/timing-fields';
import { type DemoDraft, demoDraftSchema } from '../../src/shared/demo';
import type { IpcResult } from '../../src/shared/ipc';
import {
  type ParamDecl,
  paramDeclSchema,
  type ParamValue,
  scaleSchema,
} from '../../src/shared/pack-api';
import {
  characterKey,
  type CharacterKey,
  characterLabel,
  type StagePacks,
} from '../../src/shared/packs';
import {
  characterPageHash,
  panelTargetFromHash,
  type PanelTarget,
} from '../../src/shared/panels';
import {
  SETTINGS_DEFAULTS,
  settingsPatchSchema,
  settingsValuesSchema,
  type SettingsPatch,
} from '../../src/shared/settings';
import {
  FIXED_SOURCE_CODES,
  type ParamSource,
  type StageAssetThumbnails,
  type StageCharacter,
  stageCharactersSchema,
  type StageDemo,
  stageDemoSchema,
  type StageFixedSources,
  type StageScaleDefault,
  type StageWanderDefault,
  type StageWanderSources,
} from '../../src/shared/stage-view';
import {
  STATE_CODES,
  STATE_DISPLAY_NAMES,
  type StateCode,
} from '../../src/shared/states';
import {
  manualCall,
  manualPatch,
  type PatchReply,
} from '../helpers/manual-patch';

const ALPHA = {
  id: 'alpha-pack',
  name: '甲包',
  version: '1.0.0',
  apiVersion: '1.0',
  compatibility: { compatible: true } as const,
  characters: [{ id: 'unit-m', name: '單位Ｍ', height: 110 }],
};
const BRAVO = {
  id: 'bravo-pack',
  name: '乙包',
  version: '2.1.0',
  apiVersion: '1.0',
  compatibility: { compatible: true } as const,
  characters: [
    { id: 'unit-z', name: '單位Ｚ', height: 110 },
    { id: 'unit-a', name: '單位Ａ', height: 110 },
  ],
};
/** Does not fit this stage's API: main/settings leaves its characters out. */
const GAMMA = {
  id: 'gamma-pack',
  name: '丙包',
  version: '1.0.0',
  apiVersion: '2.0',
  compatibility: {
    compatible: false,
    reason: 'major-mismatch',
    required: '2.0',
  } as const,
  characters: [{ id: 'unit-g', name: '單位Ｇ', height: 110 }],
};
/** Handed out of id order. */
const PACKS: StagePacks = { installed: [BRAVO, GAMMA, ALPHA] };

const KEY_M = characterKey('alpha-pack', 'unit-m');
const KEY_Z = characterKey('bravo-pack', 'unit-z');
const KEY_A = characterKey('bravo-pack', 'unit-a');
const LABEL_M = characterLabel(isolatedName('單位Ｍ'), isolatedName('甲包'));
const LABEL_Z = characterLabel(isolatedName('單位Ｚ'), isolatedName('乙包'));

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

/** 還原預設 of each wander field when the manifest suggests none. */
const STAGE_WANDER_DEFAULT: StageWanderDefault = {
  enabled: { value: true, source: 'stage' },
  areas: { value: [6, 7, 8], source: 'stage' },
  activity: { value: 'medium', source: 'stage' },
  speed: { value: 'medium', source: 'stage' },
};

/**
 * One character as main/settings publishes it, changed by `change`
 * (`wander` and its sources field by field).
 */
function stageCharacter(
  change: {
    fixed?: Partial<
      Pick<StageCharacter['fixed'], 'scale' | 'inPool' | 'badges'>
    > & { wander?: Partial<StageCharacter['fixed']['wander']> };
    fixedSources?: Partial<Omit<StageFixedSources, 'wander'>> & {
      wander?: Partial<StageWanderSources>;
    };
    scaleDefault?: StageScaleDefault;
    wanderDefault?: Partial<StageWanderDefault>;
  } = {},
): StageCharacter {
  return {
    params: {},
    fixed: {
      ...FIXED,
      ...change.fixed,
      wander: { ...FIXED.wander, ...change.fixed?.wander },
    },
    fixedSources: {
      scale: 'stage',
      inPool: 'stage',
      badges: 'stage',
      ...change.fixedSources,
      wander: {
        enabled: 'stage',
        areas: 'stage',
        activity: 'stage',
        speed: 'stage',
        ...change.fixedSources?.wander,
      },
    },
    scaleDefault: change.scaleDefault ?? { value: 1, source: 'stage' },
    wanderDefault: { ...STAGE_WANDER_DEFAULT, ...change.wanderDefault },
  };
}

/**
 * StageView's `packs`, `characters` and settings rev: PACKS, and its three
 * compatible characters, with `characters` changed as given.
 */
function viewOf(characters: Record<string, StageCharacter> = {}) {
  return {
    packs: PACKS,
    characters: stageCharactersSchema.parse({
      [KEY_M]: stageCharacter(),
      [KEY_A]: stageCharacter(),
      [KEY_Z]: stageCharacter(),
      ...characters,
    }),
    settings: { rev: 7 },
  };
}

function ready(view: CharacterEditView) {
  if (view.kind !== 'ready') {
    throw new Error(`the page is ${view.kind}`);
  }
  return view;
}

function fieldOf(view: CharacterEditView, param: FixedFieldView['param']) {
  const found = ready(view).fields.find((entry) => entry.param === param);
  if (found === undefined) {
    throw new Error(`no ${param} field`);
  }
  return found;
}

function scaleField(view: CharacterEditView) {
  const found = fieldOf(view, 'scale');
  if (found.param !== 'scale') {
    throw new Error('not the scale field');
  }
  return found;
}

function toggleField(
  view: CharacterEditView,
  param: 'inPool' | 'badges' | 'wanderEnabled',
) {
  const found = fieldOf(view, param);
  if (!('checked' in found)) {
    throw new Error('not a toggle');
  }
  return found;
}

function areasField(view: CharacterEditView) {
  const found = fieldOf(view, 'wanderAreas');
  if (found.param !== 'wanderAreas') {
    throw new Error('not the areas field');
  }
  return found;
}

function choiceField(
  view: CharacterEditView,
  param: 'wanderActivity' | 'wanderSpeed',
) {
  const found = fieldOf(view, param);
  if (!('options' in found)) {
    throw new Error('not a choice');
  }
  return found;
}

/** The code of the checked choice. */
function checkedCode(
  view: CharacterEditView,
  param: 'wanderActivity' | 'wanderSpeed',
) {
  return choiceField(view, param).options.find((option) => option.checked)
    ?.code;
}

function setup() {
  const remote = manualPatch();
  const states: CharacterEditActionState[] = [];
  const logError = vi.fn();
  const actions = createCharacterEditActions(
    { patch: remote.patch },
    (state) => {
      states.push(state);
    },
    logError,
  );
  return { remote, states, logError, actions };
}

const SAVED: PatchReply = {
  ok: true,
  data: { rev: 8, merged: false, saved: true },
};
const NOT_KEPT: PatchReply = {
  ok: true,
  data: { rev: 8, merged: false, saved: false },
};
const REFUSED: PatchReply = {
  ok: false,
  error: { code: 'invalid-input', message: 'invalid input' },
};

describe('the texts', () => {
  it('words every source code StageView carries', () => {
    expect(Object.keys(FIXED_SOURCE_TEXTS)).toStrictEqual([
      ...FIXED_SOURCE_CODES,
    ]);
    expect(FIXED_SOURCE_TEXTS).toStrictEqual({
      user: '我的設定',
      pack: '角色包建議',
      stage: '舞台預設',
    });
    expect(sourceText('pack', false)).toBe('來源：角色包建議');
    expect(sourceText('user', true)).toBe('來源：我的設定（未儲存）');
  });

  it('a failed save names the page, then the code and message', () => {
    expect(saveErrorText(REFUSED.ok ? undefined : REFUSED.error)).toBe(
      `${CHARACTER_EDIT_PATCH_FAILED}（invalid-input：invalid input）`,
    );
    expect(saveErrorText(undefined)).toBe('無法儲存角色設定');
  });
});

describe('大小 in percent', () => {
  it('the slider is SCALE_GRID in percent: 50 to 200, steps of 10', () => {
    expect(SCALE_PERCENT).toStrictEqual({ min: 50, max: 200, step: 10 });
  });

  it('every step is exactly its decimal scale, which the schema takes', () => {
    for (let percent = 50; percent <= 200; percent += 10) {
      const scale = scaleFromPercent(percent);
      expect(scale, String(percent)).toBe(percent / 100);
      expect(scaleSchema.safeParse(scale).success, String(percent)).toBe(true);
      expect(scalePercent(scale)).toBe(percent);
    }
  });

  it.each([
    [123, 1.2],
    [125, 1.3],
    [10, 0.5],
    [999, 2],
    [Number.NaN, 1],
    // A sum of floats is snapped back onto the grid.
    [scalePercent(1.1 + 0.1), 1.2],
  ])('snaps %d%% to %d', (percent, scale) => {
    expect(scaleFromPercent(percent)).toBe(scale);
  });
});

describe('the characters', () => {
  it('lists the characters StageView has, packs by id, each pack’s in manifest order, each named with its pack', () => {
    expect(characterOptions(viewOf())).toStrictEqual([
      { key: KEY_M, label: LABEL_M, hash: characterPageHash(KEY_M) },
      { key: KEY_Z, label: LABEL_Z, hash: characterPageHash(KEY_Z) },
      {
        key: KEY_A,
        label: characterLabel(isolatedName('單位Ａ'), isolatedName('乙包')),
        hash: characterPageHash(KEY_A),
      },
    ]);
  });

  it('opens on the first character when the URL names none, else on the one it names', () => {
    expect(ready(characterEditView(viewOf(), undefined, null)).key).toBe(KEY_M);
    const named = ready(characterEditView(viewOf(), KEY_A, null));
    expect(named.key).toBe(KEY_A);
    expect(named.picker.selected).toBe(KEY_A);
  });

  it('names the character in every control’s accessible name, and every id is unique', () => {
    const page = ready(characterEditView(viewOf(), KEY_Z, null));

    expect(page.fields.map((entry) => entry.ariaLabel)).toStrictEqual([
      `${SCALE_LABEL}：${LABEL_Z}`,
      `${IN_POOL_LABEL}：${LABEL_Z}`,
      `${BADGES_LABEL}：${LABEL_Z}`,
      `${WANDER_ENABLED_LABEL}：${LABEL_Z}`,
      `${WANDER_AREAS_LABEL}：${LABEL_Z}`,
      `${WANDER_ACTIVITY_LABEL}：${LABEL_Z}`,
      `${WANDER_SPEED_LABEL}：${LABEL_Z}`,
    ]);
    expect(page.fields[0]?.resetAriaLabel).toBe(
      `${RESET_LABEL}：${SCALE_LABEL}，${LABEL_Z}`,
    );
    // Each grid cell and each choice names its field and the character.
    expect(areasField(page).cells.map((cell) => cell.ariaLabel)).toStrictEqual(
      WANDER_AREA_NAMES.map(
        (name) => `${WANDER_AREAS_LABEL}：${name}，${LABEL_Z}`,
      ),
    );
    expect(
      choiceField(page, 'wanderActivity').options.map(
        (option) => option.ariaLabel,
      ),
    ).toStrictEqual([
      `${WANDER_ACTIVITY_LABEL}：低，${LABEL_Z}`,
      `${WANDER_ACTIVITY_LABEL}：中，${LABEL_Z}`,
      `${WANDER_ACTIVITY_LABEL}：高，${LABEL_Z}`,
    ]);
    expect(
      choiceField(page, 'wanderSpeed').options.map(
        (option) => option.ariaLabel,
      ),
    ).toStrictEqual([
      `${WANDER_SPEED_LABEL}：慢，${LABEL_Z}`,
      `${WANDER_SPEED_LABEL}：中，${LABEL_Z}`,
      `${WANDER_SPEED_LABEL}：快，${LABEL_Z}`,
    ]);
    const ids = page.fields.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(7);
  });

  it('uses a draft only for its own character', () => {
    const draft = editDraft(null, KEY_A, 'badges', false);

    const other = ready(characterEditView(viewOf(), KEY_M, draft));

    expect(toggleField(other, 'badges').checked).toBe(true);
    expect(other.unsaved).toBe(false);
    expect(other.patch).toBeNull();
    expect(editDraft(draft, KEY_M, 'inPool', false)).toStrictEqual({
      key: KEY_M,
      values: { inPool: false },
    });
  });
});

/** 有草稿時離開: the page, and an unsaved change of 單位Ｚ. */
const LEAVE_VIEW = viewOf();
const DIRTY_Z = editDraft(null, KEY_Z, 'badges', false);
const ON_Z: PanelTarget = { page: 'character', character: KEY_Z };

/**
 * The pack parameters of 單位Ｍ (Story 5.2), one of each type, in manifest
 * order; `drift` is a `number` with no step.
 */
const PARAM_DECLS: readonly ParamDecl[] = paramDeclSchema.array().parse([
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
    key: 'blink',
    label: '眨眼間隔',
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
  {
    key: 'skin',
    label: '外觀',
    type: 'asset',
    options: ['skin-plain', 'skin-dots', 'skin-sheet'],
    default: 'skin-plain',
  },
  { key: 'drift', label: '飄移', type: 'number', min: 0, max: 1, default: 0.5 },
]);

/** Each declaration of PARAM_DECLS by key. */
function declOf(key: string): ParamDecl {
  const found = PARAM_DECLS.find((decl) => decl.key === key);
  if (found === undefined) {
    throw new Error(`no ${key} declaration`);
  }
  return found;
}

const GLOW = declOf('glow');
const BOB = declOf('bob');
const SKIN = declOf('skin');

const PARAM_DEFAULTS = {
  glow: true,
  bob: 2,
  blink: 3,
  mood: 'calm',
  skin: 'skin-plain',
  drift: 0.5,
};

/** `skin-dots` has none: its spritesheet could not be read. */
const THUMBNAILS: StageAssetThumbnails = {
  'skin-plain': { url: 'pack://alpha-pack/1.0.0/img/plain.png', frame: null },
  'skin-sheet': {
    url: 'pack://alpha-pack/1.0.0/img/sheet.png',
    frame: { x: 16, y: 0, w: 32, h: 16 },
  },
};

/**
 * 單位Ｍ with PARAM_DECLS as main/settings publishes it: every value the
 * declaration's default, from the pack, unless `params` and `sources` say
 * otherwise.
 */
function paramCharacter(
  params: Record<string, ParamValue> = {},
  sources: Record<string, ParamSource> = {},
  decls: readonly ParamDecl[] = PARAM_DECLS,
): StageCharacter {
  return {
    ...stageCharacter(),
    params: { ...PARAM_DEFAULTS, ...params },
    paramDecls: decls,
    paramSources: {
      glow: 'pack',
      bob: 'pack',
      blink: 'pack',
      mood: 'pack',
      skin: 'pack',
      drift: 'pack',
      ...sources,
    },
    assetThumbnails: THUMBNAILS,
  };
}

/** The page of 單位Ｍ with `character`'s pack parameters. */
function paramPage(
  character: StageCharacter = paramCharacter(),
  draft: CharacterDraft | null = null,
) {
  return ready(characterEditView(viewOf({ [KEY_M]: character }), KEY_M, draft));
}

/** The field of pack parameter `key`. */
function paramField(page: CharacterEditView, key: string) {
  const found = ready(page).paramFields.find((entry) => entry.decl.key === key);
  if (found === undefined) {
    throw new Error(`no ${key} field`);
  }
  return found;
}

/** The field of pack parameter `key`, of the `control` expected. */
function paramFieldAs<C extends PackParamFieldView['control']>(
  page: CharacterEditView,
  key: string,
  control: C,
): Extract<PackParamFieldView, { control: C }> {
  const found = paramField(page, key);
  if (found.control !== control) {
    throw new Error(`${key} is a ${found.control}, not a ${control}`);
  }
  return found as Extract<PackParamFieldView, { control: C }>;
}

/** The key of the checked option of asset parameter `key`. */
function checkedAsset(page: CharacterEditView, key: string) {
  return paramFieldAs(page, key, 'asset').options.find(
    (option) => option.checked,
  )?.key;
}

/** StageView's `demo` while demo mode is off (Story 5.3). */
const DEMO_OFF: StageDemo = stageDemoSchema.parse({
  on: false,
  state: null,
  character: null,
  preview: null,
});

/**
 * StageView's `demo` while demo mode plays `character` in `state`, with
 * main's `preview` of the draft (null: main holds none for it).
 */
function demoOn(
  character: CharacterKey,
  state: StateCode = 'idle',
  preview: unknown = null,
): StageDemo {
  return stageDemoSchema.parse({ on: true, state, character, preview });
}

/** viewOf with 單位Ｍ as `character` and StageView's `demo` as `demo`. */
function previewView(
  demo: StageDemo,
  character: StageCharacter = paramCharacter(),
) {
  return { ...viewOf({ [KEY_M]: character }), demo };
}

/** The editing page of 單位Ｍ. */
const ON_M: PanelTarget = { page: 'character', character: KEY_M };

/** What `window.awp.demo` answers to every call that went through. */
const ANSWERED: IpcResult<null> = { ok: true, data: null };

/** Lets the replies handed out reach the code awaiting them. */
function settled(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/** The draft sender, `window.awp.demo.setDraft` answered by hand. */
function draftSender() {
  const remote = manualCall<DemoDraft | null, IpcResult<null>>();
  const logError = vi.fn();
  const sender = createPreviewDraftSender({ setDraft: remote.call }, logError);
  return { remote, logError, sender };
}

/** The preview bar's actions, each `window.awp.demo` call answered by hand. */
function previewSetup() {
  const pick = manualCall<CharacterKey, IpcResult<null>>();
  const state = manualCall<StateCode, IpcResult<null>>();
  const stop = manualCall<void, IpcResult<null>>();
  const states: CharacterPreviewState[] = [];
  const logError = vi.fn();
  const actions = createCharacterPreviewActions(
    { pickCharacter: pick.call, pickState: state.call, stop: stop.call },
    (next) => {
      states.push(next);
    },
    logError,
  );
  return { pick, state, stop, states, logError, actions };
}

/** 單位Ｍ's draft as main's demo mode takes it: `ops`, for 單位Ｍ. */
function draftOfM(...ops: DemoDraft['ops']): DemoDraft {
  return { characterKey: KEY_M, ops };
}

const SCALE_120 = {
  op: 'setFixed',
  characterKey: KEY_M,
  param: 'scale',
  value: 1.2,
} as const;

describe('I/O matrix', () => {
  it('改大小後儲存: 120% sends one patch with setFixed scale 1.2 and shows 我的設定; once StageView brings it back the draft is gone', async () => {
    const draft = editDraft(null, KEY_M, 'scale', scaleFromPercent(120));
    const page = ready(characterEditView(viewOf(), KEY_M, draft));

    expect(scaleField(page)).toMatchObject({
      percent: 120,
      valueText: '120%',
      source: 'user',
      sourceText: '來源：我的設定（未儲存）',
      unsaved: true,
    });
    const expected: SettingsPatch = {
      baseRev: 7,
      ops: [
        { op: 'setFixed', characterKey: KEY_M, param: 'scale', value: 1.2 },
      ],
    };
    expect(page.patch).toStrictEqual(expected);
    expect(settingsPatchSchema.safeParse(page.patch).success).toBe(true);

    const { remote, states, actions } = setup();
    const saving = actions.save(expected);
    expect(states).toStrictEqual([{ saving: true, outcome: null }]);
    expect(remote.calls).toStrictEqual([expected]);
    remote.answer(SAVED);
    await expect(saving).resolves.toBe(true);
    expect(states.at(-1)).toStrictEqual({
      saving: false,
      outcome: { kind: 'saved', text: SAVED_TEXT },
    });

    // The page drops the draft; StageView now has the user's 1.2.
    const saved = viewOf({
      [KEY_M]: stageCharacter({
        fixed: { scale: 1.2 },
        fixedSources: { scale: 'user' },
      }),
    });
    expect(scaleField(characterEditView(saved, KEY_M, null))).toMatchObject({
      percent: 120,
      source: 'user',
      sourceText: '來源：我的設定',
      unsaved: false,
      canReset: true,
    });
  });

  it('改大小後儲存: a failure shows the error and keeps the draft', async () => {
    const draft = editDraft(null, KEY_M, 'scale', scaleFromPercent(120));
    const page = ready(characterEditView(viewOf(), KEY_M, draft));
    const { remote, states, logError, actions } = setup();

    const saving = actions.save(page.patch as SettingsPatch);
    remote.answer(REFUSED);

    await expect(saving).resolves.toBe(false);
    expect(states.at(-1)).toStrictEqual({
      saving: false,
      outcome: {
        kind: 'error',
        text: `${CHARACTER_EDIT_PATCH_FAILED}（invalid-input：invalid input）`,
      },
    });
    expect(logError).toHaveBeenCalledOnce();
    // Not applied: the page keeps its draft, so 儲存 can try again.
    expect(characterEditView(viewOf(), KEY_M, draft)).toStrictEqual(page);
  });

  it('還原預設: a field from 我的設定 first shows the default and its source; 儲存 sends value null', () => {
    const view = viewOf({
      [KEY_M]: stageCharacter({
        fixed: { scale: 1.5, badges: false },
        fixedSources: { scale: 'user', badges: 'user' },
        scaleDefault: { value: 0.9, source: 'pack' },
      }),
    });
    const before = characterEditView(view, KEY_M, null);
    expect(scaleField(before)).toMatchObject({
      percent: 150,
      source: 'user',
      canReset: true,
    });
    expect(toggleField(before, 'inPool').canReset).toBe(false);

    const draft = editDraft(
      editDraft(null, KEY_M, 'scale', null),
      KEY_M,
      'badges',
      null,
    );
    const page = ready(characterEditView(view, KEY_M, draft));

    expect(scaleField(page)).toMatchObject({
      percent: 90,
      source: 'pack',
      sourceText: '來源：角色包建議（未儲存）',
      unsaved: true,
      canReset: false,
    });
    expect(toggleField(page, 'badges')).toMatchObject({
      checked: true,
      source: 'stage',
      sourceText: '來源：舞台預設（未儲存）',
      canReset: false,
    });
    expect(page.patch).toStrictEqual({
      baseRev: 7,
      ops: [
        { op: 'setFixed', characterKey: KEY_M, param: 'scale', value: null },
        { op: 'setFixed', characterKey: KEY_M, param: 'badges', value: null },
      ],
    });
    expect(settingsPatchSchema.safeParse(page.patch).success).toBe(true);
  });

  it('還原預設: resetting a value that is not the user’s changes nothing', () => {
    const view = viewOf({
      [KEY_M]: stageCharacter({
        fixed: { scale: 0.9 },
        fixedSources: { scale: 'pack' },
        scaleDefault: { value: 0.9, source: 'pack' },
      }),
    });
    // Dragged to 130%, then 還原預設.
    const draft = editDraft(
      editDraft(null, KEY_M, 'scale', 1.3),
      KEY_M,
      'scale',
      null,
    );

    const page = ready(characterEditView(view, KEY_M, draft));

    expect(scaleField(page)).toMatchObject({
      percent: 90,
      source: 'pack',
      unsaved: false,
    });
    expect(page.patch).toBeNull();
  });

  it('放棄修改: with the draft dropped the page shows StageView’s values again', () => {
    const view = viewOf();
    const draft = editDraft(
      editDraft(null, KEY_M, 'scale', 1.7),
      KEY_M,
      'inPool',
      false,
    );
    expect(ready(characterEditView(view, KEY_M, draft)).unsaved).toBe(true);

    const page = ready(characterEditView(view, KEY_M, null));

    expect(page.unsaved).toBe(false);
    expect(page.patch).toBeNull();
    expect(scaleField(page).percent).toBe(100);
    expect(toggleField(page, 'inPool').checked).toBe(true);
    expect(page.fields.every((entry) => !entry.unsaved)).toBe(true);
  });

  it('加入池子同步: with no draft both pages show what was saved, and the editing page saves 加入池子 with the 角色包 page’s op', () => {
    const settings = settingsValuesSchema.parse({
      ...SETTINGS_DEFAULTS,
      fixedOverrides: { [KEY_Z]: { inPool: false } },
    });
    const view = viewOf({
      [KEY_Z]: stageCharacter({
        fixed: { inPool: false },
        fixedSources: { inPool: 'user' },
      }),
    });
    const listed = packListView(PACKS, settings)
      .flatMap((pack) => pack.characters)
      .find((entry) => entry.key === KEY_Z);

    const page = characterEditView(view, KEY_Z, null);

    expect(listed?.inPool.checked).toBe(false);
    expect(toggleField(page, 'inPool').checked).toBe(false);
    const turnedOn = ready(
      characterEditView(view, KEY_Z, editDraft(null, KEY_Z, 'inPool', true)),
    );
    expect(turnedOn.patch?.ops).toStrictEqual([listed?.inPool.toggle]);
    expect(listed?.inPool.toggle).toStrictEqual(
      inPoolOp('bravo-pack', 'unit-z', true),
    );
  });

  it('加入池子／名牌設回舞台預設: a value set back to the stage default shows 舞台預設 and is sent as it is (main drops it)', () => {
    const view = viewOf({
      [KEY_M]: stageCharacter({
        fixed: { badges: false },
        fixedSources: { badges: 'user' },
      }),
    });

    const page = ready(
      characterEditView(view, KEY_M, editDraft(null, KEY_M, 'badges', true)),
    );

    expect(toggleField(page, 'badges')).toMatchObject({
      checked: true,
      source: 'stage',
      sourceText: '來源：舞台預設（未儲存）',
      unsaved: true,
      canReset: false,
    });
    expect(page.patch?.ops).toStrictEqual([
      { op: 'setFixed', characterKey: KEY_M, param: 'badges', value: true },
    ]);
  });

  it('大小設成任一合法值: the pack’s own suggestion is still saved, as 我的設定; a value off the grid is snapped before it is sent', () => {
    const view = viewOf({
      [KEY_M]: stageCharacter({
        fixed: { scale: 0.9 },
        fixedSources: { scale: 'pack' },
        scaleDefault: { value: 0.9, source: 'pack' },
      }),
    });

    const same = ready(
      characterEditView(view, KEY_M, editDraft(null, KEY_M, 'scale', 0.9)),
    );
    const offGrid = ready(
      characterEditView(view, KEY_M, editDraft(null, KEY_M, 'scale', 1.25)),
    );

    expect(scaleField(same)).toMatchObject({ source: 'user', unsaved: true });
    expect(same.patch?.ops).toStrictEqual([
      { op: 'setFixed', characterKey: KEY_M, param: 'scale', value: 0.9 },
    ]);
    expect(scaleField(offGrid).percent).toBe(130);
    expect(offGrid.patch?.ops).toStrictEqual([
      { op: 'setFixed', characterKey: KEY_M, param: 'scale', value: 1.3 },
    ]);
    expect(settingsPatchSchema.safeParse(offGrid.patch).success).toBe(true);
  });

  it.each([
    ['another page', { page: 'packs' }],
    ['another character (the picker)', { page: 'character', character: KEY_A }],
    [
      'the editing page alone, whose first character is another one',
      { page: 'character' },
    ],
    [
      'a character that is not there',
      { page: 'character', character: characterKey('bravo-pack', 'gone') },
    ],
  ] as const)(
    '有草稿時離開: %s: stays on the character and asks; 留下 goes back to its fragment',
    (_label, urlTarget) => {
      const navigation = panelNavigation(LEAVE_VIEW, DIRTY_Z, urlTarget);

      expect(navigation).toStrictEqual({
        shown: ON_Z,
        leaving: urlTarget,
        stayHash: characterPageHash(KEY_Z),
        dropDraft: false,
      });
      // 留下: the URL is set back, which is the same character again.
      const back = panelTargetFromHash(navigation.stayHash ?? '');
      expect(back).toStrictEqual(ON_Z);
      expect(
        panelNavigation(LEAVE_VIEW, DIRTY_Z, back as PanelTarget),
      ).toStrictEqual({
        shown: ON_Z,
        leaving: null,
        stayHash: null,
        dropDraft: false,
      });
    },
  );

  it('有草稿時離開: 放棄 drops the draft, and the panel shows what the URL asks for', () => {
    expect(panelNavigation(LEAVE_VIEW, null, { page: 'packs' })).toStrictEqual({
      shown: { page: 'packs' },
      leaving: null,
      stayHash: null,
      dropDraft: false,
    });
  });

  it('有草稿時離開: the same character (by name, or as the first) is no leaving', () => {
    const onM = editDraft(null, KEY_M, 'badges', false);
    expect(
      panelNavigation(LEAVE_VIEW, onM, { page: 'character' }).leaving,
    ).toBeNull();
    expect(panelNavigation(LEAVE_VIEW, DIRTY_Z, ON_Z).leaving).toBeNull();
  });

  it('有草稿時離開: a draft that changes nothing does not ask, and is dropped once the panel goes elsewhere', () => {
    const clean: CharacterDraft = editDraft(null, KEY_Z, 'badges', true);
    expect(panelNavigation(LEAVE_VIEW, clean, { page: 'packs' })).toStrictEqual(
      {
        shown: { page: 'packs' },
        leaving: null,
        stayHash: null,
        dropDraft: true,
      },
    );
  });

  it('有草稿時離開: a draft whose character is gone does not ask, and is dropped', () => {
    const gone = editDraft(
      null,
      characterKey('bravo-pack', 'gone'),
      'badges',
      false,
    );
    expect(panelNavigation(LEAVE_VIEW, gone, { page: 'packs' })).toMatchObject({
      shown: { page: 'packs' },
      leaving: null,
      dropDraft: true,
    });
    // Gone by the page's rule: StageView still has its effective values,
    // but its pack is no longer listed, so the picker does not offer it.
    const unlisted = { ...LEAVE_VIEW, packs: { installed: [ALPHA] } };
    expect(panelNavigation(unlisted, DIRTY_Z, { page: 'packs' })).toMatchObject(
      { shown: { page: 'packs' }, leaving: null, dropDraft: true },
    );
  });

  it('有草稿時離開: the question names the character on its buttons', () => {
    expect(leaveConfirm(LABEL_Z)).toStrictEqual({
      question: '有未儲存的修改，要放棄嗎？',
      discard: { label: '放棄', ariaLabel: `放棄未儲存的修改：${LABEL_Z}` },
      stay: { label: '留下', ariaLabel: `留下，繼續編輯：${LABEL_Z}` },
    });
  });

  it('角色不存在: a character the URL names that is removed or does not fit the API says so, and the picker still offers the others', () => {
    for (const key of [
      characterKey('bravo-pack', 'gone'),
      characterKey('gamma-pack', 'unit-g'),
    ]) {
      expect(characterEditView(viewOf(), key, null)).toStrictEqual({
        kind: 'missing',
        picker: { options: characterOptions(viewOf()), selected: null },
        text: CHARACTER_NOT_FOUND_TEXT,
      });
    }
    expect(CHARACTER_NOT_FOUND_TEXT).toBe('找不到這個角色');
  });

  it('沒有角色: with no compatible pack the page says there is nothing to edit, whatever the URL names', () => {
    const none = {
      packs: { installed: [GAMMA] },
      characters: {},
      settings: { rev: 0 },
    };

    expect(characterEditView(none, undefined, null)).toStrictEqual({
      kind: 'empty',
      text: NO_CHARACTERS_TEXT,
    });
    expect(characterEditView(none, KEY_M, null).kind).toBe('empty');
    expect(NO_CHARACTERS_TEXT).toBe('還沒有可編輯的角色');
  });

  // Story 5.1's second half: the wander fields.
  it('改遊走後儲存: 是否遊走 off, 左上 added, 活動量 高, 速度 快 send one patch with four setFixed and show 我的設定; once StageView brings them back the draft is gone', async () => {
    let draft = editDraft(null, KEY_M, 'wanderEnabled', false);
    draft = editDraft(
      draft,
      KEY_M,
      'wanderAreas',
      toggledAreas(
        areasField(characterEditView(viewOf(), KEY_M, draft)).areas,
        0,
      ),
    );
    draft = editDraft(draft, KEY_M, 'wanderActivity', 'high');
    draft = editDraft(draft, KEY_M, 'wanderSpeed', 'fast');
    const page = ready(characterEditView(viewOf(), KEY_M, draft));

    expect(toggleField(page, 'wanderEnabled')).toMatchObject({
      checked: false,
      sourceText: '來源：我的設定（未儲存）',
      unsaved: true,
    });
    expect(areasField(page)).toMatchObject({
      areas: [0, 6, 7, 8],
      sourceText: '來源：我的設定（未儲存）',
      hint: null,
    });
    expect(
      areasField(page)
        .cells.filter((cell) => cell.pressed)
        .map((cell) => cell.name),
    ).toStrictEqual(['左上', '左下', '中下', '右下']);
    expect(checkedCode(page, 'wanderActivity')).toBe('high');
    expect(checkedCode(page, 'wanderSpeed')).toBe('fast');
    const expected: SettingsPatch = {
      baseRev: 7,
      ops: [
        {
          op: 'setFixed',
          characterKey: KEY_M,
          param: 'wanderEnabled',
          value: false,
        },
        {
          op: 'setFixed',
          characterKey: KEY_M,
          param: 'wanderAreas',
          value: [0, 6, 7, 8],
        },
        {
          op: 'setFixed',
          characterKey: KEY_M,
          param: 'wanderActivity',
          value: 'high',
        },
        {
          op: 'setFixed',
          characterKey: KEY_M,
          param: 'wanderSpeed',
          value: 'fast',
        },
      ],
    };
    expect(page.patch).toStrictEqual(expected);
    expect(settingsPatchSchema.safeParse(page.patch).success).toBe(true);

    // A failure keeps the draft, so 儲存 can try again.
    const failed = setup();
    const refused = failed.actions.save(expected);
    failed.remote.answer(REFUSED);
    await expect(refused).resolves.toBe(false);
    expect(failed.states.at(-1)?.outcome?.kind).toBe('error');
    expect(characterEditView(viewOf(), KEY_M, draft)).toStrictEqual(page);

    const { remote, actions } = setup();
    const saving = actions.save(expected);
    remote.answer(SAVED);
    await expect(saving).resolves.toBe(true);

    // The page drops the draft; StageView now has the user's wander.
    const saved = characterEditView(
      viewOf({
        [KEY_M]: stageCharacter({
          fixed: {
            wander: {
              enabled: false,
              areas: [0, 6, 7, 8],
              activity: 'high',
              speed: 'fast',
            },
          },
          fixedSources: {
            wander: {
              enabled: 'user',
              areas: 'user',
              activity: 'user',
              speed: 'user',
            },
          },
        }),
      }),
      KEY_M,
      null,
    );
    expect(ready(saved).patch).toBeNull();
    for (const param of [
      'wanderEnabled',
      'wanderAreas',
      'wanderActivity',
      'wanderSpeed',
    ] as const) {
      expect(fieldOf(saved, param), param).toMatchObject({
        source: 'user',
        sourceText: '來源：我的設定',
        unsaved: false,
        canReset: true,
      });
    }
    expect(checkedCode(saved, 'wanderSpeed')).toBe('fast');
  });

  it('逐欄來源: a pack wander giving only speed: 速度 shows 角色包建議, the other three 舞台預設', () => {
    const page = characterEditView(
      viewOf({
        [KEY_M]: stageCharacter({
          fixed: { wander: { speed: 'slow' } },
          fixedSources: { wander: { speed: 'pack' } },
          wanderDefault: { speed: { value: 'slow', source: 'pack' } },
        }),
      }),
      KEY_M,
      null,
    );

    expect(fieldOf(page, 'wanderSpeed')).toMatchObject({
      source: 'pack',
      sourceText: '來源：角色包建議',
      canReset: false,
    });
    expect(checkedCode(page, 'wanderSpeed')).toBe('slow');
    for (const param of [
      'wanderEnabled',
      'wanderAreas',
      'wanderActivity',
    ] as const) {
      expect(fieldOf(page, param).sourceText, param).toBe('來源：舞台預設');
    }
  });

  it.each([
    ['the pack’s', { value: [3, 4, 5], source: 'pack' }, '角色包建議'],
    ['the stage’s', { value: [6, 7, 8], source: 'stage' }, '舞台預設'],
  ] as const)(
    '還原一欄: 偏好區域 from 我的設定 reset shows %s cells and source first; 儲存 sends wanderAreas null alone',
    (_label, reset, sourceName) => {
      const view = viewOf({
        [KEY_M]: stageCharacter({
          fixed: { wander: { areas: [0], speed: 'fast' } },
          fixedSources: { wander: { areas: 'user', speed: 'user' } },
          wanderDefault: {
            areas: { value: [...reset.value], source: reset.source },
          },
        }),
      });
      expect(areasField(characterEditView(view, KEY_M, null))).toMatchObject({
        areas: [0],
        source: 'user',
        canReset: true,
      });

      const page = ready(
        characterEditView(
          view,
          KEY_M,
          editDraft(null, KEY_M, 'wanderAreas', null),
        ),
      );

      expect(areasField(page)).toMatchObject({
        areas: reset.value,
        source: reset.source,
        sourceText: `來源：${sourceName}（未儲存）`,
        unsaved: true,
        canReset: false,
      });
      expect(fieldOf(page, 'wanderSpeed')).toMatchObject({
        source: 'user',
        unsaved: false,
      });
      expect(page.patch).toStrictEqual({
        baseRev: 7,
        ops: [
          {
            op: 'setFixed',
            characterKey: KEY_M,
            param: 'wanderAreas',
            value: null,
          },
        ],
      });
    },
  );

  it('九宮格最後一格: with one cell left on, that cell cannot be turned off and the hint says to keep one', () => {
    const view = viewOf({
      [KEY_M]: stageCharacter({
        fixed: { wander: { areas: [4] } },
        fixedSources: { wander: { areas: 'user' } },
      }),
    });

    const field = areasField(characterEditView(view, KEY_M, null));

    expect(field.cells.map((cell) => cell.disabled)).toStrictEqual(
      WANDER_AREA_NAMES.map((_name, cell) => cell === 4),
    );
    expect(field.hint).toBe(WANDER_AREAS_MIN_HINT);
    expect(WANDER_AREAS_MIN_HINT).toBe('至少選一格');
    expect(toggledAreas([4], 4)).toStrictEqual([4]);
    // Two cells on: either can be turned off, and there is no hint.
    const two = areasField(
      characterEditView(
        view,
        KEY_M,
        editDraft(null, KEY_M, 'wanderAreas', toggledAreas([4], 2)),
      ),
    );
    expect(two.cells.some((cell) => cell.disabled)).toBe(false);
    expect(two.hint).toBeNull();
    expect(toggledAreas([2, 4], 4)).toStrictEqual([2]);
  });

  it('區域順序: 8 then 0 is kept and sent in cell order; the saved cells in another order change nothing, whatever their source', () => {
    const view = viewOf({
      [KEY_M]: stageCharacter({
        fixed: { wander: { areas: [4] } },
        fixedSources: { wander: { areas: 'user' } },
      }),
    });
    const eight = editDraft(null, KEY_M, 'wanderAreas', toggledAreas([4], 8));
    const zero = editDraft(
      eight,
      KEY_M,
      'wanderAreas',
      toggledAreas(areasField(characterEditView(view, KEY_M, eight)).areas, 0),
    );

    expect(zero.values.wanderAreas).toStrictEqual([0, 4, 8]);
    expect(
      editDraft(null, KEY_M, 'wanderAreas', [8, 0, 4]).values,
    ).toStrictEqual({ wanderAreas: [0, 4, 8] });
    expect(
      ready(characterEditView(view, KEY_M, zero)).patch?.ops,
    ).toStrictEqual([
      {
        op: 'setFixed',
        characterKey: KEY_M,
        param: 'wanderAreas',
        value: [0, 4, 8],
      },
    ]);

    const savedUser = viewOf({
      [KEY_M]: stageCharacter({
        fixed: { wander: { areas: [0, 8] } },
        fixedSources: { wander: { areas: 'user' } },
      }),
    });
    const sameUser = ready(
      characterEditView(
        savedUser,
        KEY_M,
        editDraft(null, KEY_M, 'wanderAreas', [8, 0]),
      ),
    );
    expect(areasField(sameUser)).toMatchObject({
      source: 'user',
      unsaved: false,
    });
    expect(sameUser.patch).toBeNull();
    // From the stage, cells turned off and on again: still the stage's.
    const sameStage = ready(
      characterEditView(
        viewOf(),
        KEY_M,
        editDraft(null, KEY_M, 'wanderAreas', toggledAreas([6, 7], 8)),
      ),
    );
    expect(areasField(sameStage)).toMatchObject({
      source: 'stage',
      unsaved: false,
    });
    expect(sameStage.patch).toBeNull();
  });

  it('遊走欄位全部還原: the four wander fields reset send four setFixed with value null and nothing else', () => {
    const view = viewOf({
      [KEY_M]: stageCharacter({
        fixed: {
          scale: 1.5,
          wander: {
            enabled: false,
            areas: [0],
            activity: 'low',
            speed: 'fast',
          },
        },
        fixedSources: {
          scale: 'user',
          wander: {
            enabled: 'user',
            areas: 'user',
            activity: 'user',
            speed: 'user',
          },
        },
      }),
    });
    let draft: CharacterDraft | null = null;
    for (const param of [
      'wanderEnabled',
      'wanderAreas',
      'wanderActivity',
      'wanderSpeed',
    ] as const) {
      draft = editDraft(draft, KEY_M, param, null);
    }

    const page = ready(characterEditView(view, KEY_M, draft));

    expect(page.patch?.ops).toStrictEqual(
      (
        [
          'wanderEnabled',
          'wanderAreas',
          'wanderActivity',
          'wanderSpeed',
        ] as const
      ).map((param) => ({
        op: 'setFixed',
        characterKey: KEY_M,
        param,
        value: null,
      })),
    );
    expect(toggleField(page, 'wanderEnabled').checked).toBe(true);
    expect(checkedCode(page, 'wanderActivity')).toBe('medium');
    expect(scaleField(page)).toMatchObject({ source: 'user', unsaved: false });
  });

  it('有草稿時離開: a draft of a wander field asks before another page or character, like the other fields', () => {
    const wanderDraft = editDraft(null, KEY_Z, 'wanderSpeed', 'slow');

    for (const urlTarget of [
      { page: 'packs' },
      { page: 'character', character: KEY_A },
    ] as const) {
      expect(panelNavigation(LEAVE_VIEW, wanderDraft, urlTarget)).toStrictEqual(
        {
          shown: ON_Z,
          leaving: urlTarget,
          stayHash: characterPageHash(KEY_Z),
          dropDraft: false,
        },
      );
    }
    // 是否遊走 turned off and on again changes nothing: no question.
    const back = editDraft(null, KEY_Z, 'wanderEnabled', true);
    expect(panelNavigation(LEAVE_VIEW, back, { page: 'packs' })).toMatchObject({
      leaving: null,
      dropDraft: true,
    });
  });

  it('沒存到檔: applied but settings.json not kept shows NOT_SAVED_TEXT, and counts as applied', async () => {
    const { remote, states, actions } = setup();

    const saving = actions.save({ baseRev: 7, ops: [] });
    remote.answer(NOT_KEPT);

    await expect(saving).resolves.toBe(true);
    expect(states.at(-1)).toStrictEqual({
      saving: false,
      outcome: { kind: 'not-saved', text: NOT_SAVED_TEXT },
    });
  });

  it('改包參數後儲存: 發光 off, 上下擺動 4 and 外觀 skin-dots send one patch with three setParam in manifest order and show 我的設定; once StageView brings them back the draft is gone', async () => {
    // Edited out of manifest order.
    const draft = editParamDraft(
      editParamDraft(
        editParamDraft(null, KEY_M, SKIN, 'skin-dots'),
        KEY_M,
        BOB,
        4,
      ),
      KEY_M,
      GLOW,
      false,
    );
    const page = paramPage(paramCharacter(), draft);

    expect(paramFieldAs(page, 'glow', 'toggle')).toMatchObject({
      checked: false,
      source: 'user',
      sourceText: '來源：我的設定（未儲存）',
      unsaved: true,
    });
    expect(paramFieldAs(page, 'bob', 'range')).toMatchObject({
      value: 4,
      valueText: '4',
      source: 'user',
      unsaved: true,
    });
    expect(checkedAsset(page, 'skin')).toBe('skin-dots');
    expect(paramField(page, 'mood')).toMatchObject({
      source: 'pack',
      unsaved: false,
    });
    expect(page.unsaved).toBe(true);
    const expected: SettingsPatch = {
      baseRev: 7,
      ops: [
        { op: 'setParam', characterKey: KEY_M, key: 'glow', value: false },
        { op: 'setParam', characterKey: KEY_M, key: 'bob', value: 4 },
        {
          op: 'setParam',
          characterKey: KEY_M,
          key: 'skin',
          value: 'skin-dots',
        },
      ],
    };
    expect(page.patch).toStrictEqual(expected);
    expect(settingsPatchSchema.safeParse(page.patch).success).toBe(true);

    const { remote, actions } = setup();
    const saving = actions.save(expected);
    expect(remote.calls).toStrictEqual([expected]);
    remote.answer(SAVED);
    await expect(saving).resolves.toBe(true);

    // The page drops the draft; StageView now has the user's values.
    const saved = paramPage(
      paramCharacter(
        { glow: false, bob: 4, skin: 'skin-dots' },
        { glow: 'user', bob: 'user', skin: 'user' },
      ),
    );
    for (const key of ['glow', 'bob', 'skin']) {
      expect(paramField(saved, key), key).toMatchObject({
        source: 'user',
        sourceText: '來源：我的設定',
        unsaved: false,
        canReset: true,
      });
    }
    expect(checkedAsset(saved, 'skin')).toBe('skin-dots');
    expect(saved.patch).toBeNull();
  });

  it('改包參數後儲存: a refused patch shows the save failure text, and the draft is kept', async () => {
    const draft = editParamDraft(null, KEY_M, BOB, 4);
    const page = paramPage(paramCharacter(), draft);
    const { remote, states, actions } = setup();

    const saving = actions.save(page.patch as SettingsPatch);
    remote.answer({
      ok: false,
      error: { code: 'handler-failed', message: 'not a valid value' },
    });

    await expect(saving).resolves.toBe(false);
    expect(states.at(-1)?.outcome).toStrictEqual({
      kind: 'error',
      text: `${CHARACTER_EDIT_PATCH_FAILED}（handler-failed：not a valid value）`,
    });
    // Nothing applied: the page still shows the draft against StageView.
    expect(
      paramFieldAs(paramPage(paramCharacter(), draft), 'bob', 'range'),
    ).toMatchObject({ value: 4, unsaved: true });
  });

  it('與固定參數一起存: 大小 and 上下擺動 changed send one patch, the setFixed then the setParam, whichever was edited first', () => {
    const expected: SettingsPatch = {
      baseRev: 7,
      ops: [
        { op: 'setFixed', characterKey: KEY_M, param: 'scale', value: 1.2 },
        { op: 'setParam', characterKey: KEY_M, key: 'bob', value: 4 },
      ],
    };
    const fixedFirst = editParamDraft(
      editDraft(null, KEY_M, 'scale', 1.2),
      KEY_M,
      BOB,
      4,
    );
    const paramFirst = editDraft(
      editParamDraft(null, KEY_M, BOB, 4),
      KEY_M,
      'scale',
      1.2,
    );

    for (const draft of [fixedFirst, paramFirst]) {
      expect(paramPage(paramCharacter(), draft).patch).toStrictEqual(expected);
    }
  });

  it('還原: a parameter from 我的設定 first shows the declared default and 角色包建議; 儲存 sends value null', () => {
    const character = paramCharacter({ bob: 4 }, { bob: 'user' });
    expect(paramField(paramPage(character), 'bob').canReset).toBe(true);

    const page = paramPage(character, editParamDraft(null, KEY_M, BOB, null));

    expect(paramFieldAs(page, 'bob', 'range')).toMatchObject({
      value: 2,
      valueText: '2',
      source: 'pack',
      sourceText: '來源：角色包建議（未儲存）',
      unsaved: true,
      canReset: false,
    });
    expect(page.patch).toStrictEqual({
      baseRev: 7,
      ops: [{ op: 'setParam', characterKey: KEY_M, key: 'bob', value: null }],
    });
    // Resetting a value that is the pack's changes nothing.
    const packReset = paramPage(
      paramCharacter(),
      editParamDraft(null, KEY_M, GLOW, null),
    );
    expect(paramField(packReset, 'glow')).toMatchObject({
      source: 'pack',
      unsaved: false,
    });
    expect(packReset.patch).toBeNull();
  });

  it('跟已存值相同: a draft back at the shown value changes nothing, whatever its source, and asks nothing before leaving', () => {
    const fromPack = paramPage(
      paramCharacter(),
      editParamDraft(null, KEY_M, BOB, 2),
    );
    expect(paramField(fromPack, 'bob')).toMatchObject({
      source: 'pack',
      unsaved: false,
    });
    expect(fromPack.patch).toBeNull();

    const userCharacter = paramCharacter(
      { skin: 'skin-dots' },
      { skin: 'user' },
    );
    const back = editParamDraft(null, KEY_M, SKIN, 'skin-dots');
    const fromUser = paramPage(userCharacter, back);
    expect(paramField(fromUser, 'skin')).toMatchObject({
      source: 'user',
      unsaved: false,
    });
    expect(fromUser.patch).toBeNull();

    const view = viewOf({ [KEY_M]: userCharacter });
    expect(panelNavigation(view, back, { page: 'packs' })).toMatchObject({
      leaving: null,
      dropDraft: true,
    });
    // A pack parameter that does change something asks, like the fixed ones.
    const changed = editParamDraft(null, KEY_M, SKIN, 'skin-plain');
    expect(panelNavigation(view, changed, { page: 'packs' })).toStrictEqual({
      shown: { page: 'character', character: KEY_M },
      leaving: { page: 'packs' },
      stayHash: characterPageHash(KEY_M),
      dropDraft: false,
    });
  });

  it('包更新後宣告改變: a value main passed over shows the declared default from 角色包建議, which cannot be reset; a draft the new declaration refuses is not sent', () => {
    // bob's range is now 0 to 3; main passed over the user's 4.
    const narrowed = PARAM_DECLS.map((decl) =>
      decl.key === 'bob' ? { ...decl, max: 3 } : decl,
    );
    const character = paramCharacter({}, {}, narrowed);

    expect(paramFieldAs(paramPage(character), 'bob', 'range')).toMatchObject({
      value: 2,
      max: 3,
      source: 'pack',
      sourceText: '來源：角色包建議',
      canReset: false,
    });
    // A 4 drafted before the pack changed.
    const stale: CharacterDraft = {
      key: KEY_M,
      values: {},
      params: { bob: 4 },
    };
    const page = paramPage(character, stale);
    expect(paramField(page, 'bob')).toMatchObject({
      source: 'pack',
      unsaved: false,
    });
    expect(page.patch).toBeNull();
  });

  it('沒有參數: a character whose params are an empty list says it has none to adjust', () => {
    const none = paramPage(paramCharacter({}, {}, []));

    expect(none.paramFields).toStrictEqual([]);
    expect(none.paramsEmptyText).toBe(NO_PACK_PARAMS_TEXT);
    expect(paramPage().paramsEmptyText).toBeNull();
  });

  it('縮圖讀不到: an option with no thumbnail is its key alone; the others keep theirs, a frame cut out to fit the box', () => {
    const skin = paramFieldAs(paramPage(), 'skin', 'asset');

    expect(
      skin.options.map(({ key, thumbnail }) => ({ key, thumbnail })),
    ).toStrictEqual([
      {
        key: 'skin-plain',
        thumbnail: { url: 'pack://alpha-pack/1.0.0/img/plain.png', crop: null },
      },
      { key: 'skin-dots', thumbnail: null },
      {
        key: 'skin-sheet',
        // 32 × 16 at x 16, scaled to the box's 48 on its longer side.
        thumbnail: {
          url: 'pack://alpha-pack/1.0.0/img/sheet.png',
          crop: { width: 48, height: 24, scale: 1.5, x: 16, y: 0 },
        },
      },
    ]);
    expect(ASSET_THUMBNAIL_SIZE).toBe(48);
  });

  it('開始預覽: with demo mode off the bar is 在畫面上預覽 alone; pressing it asks demo mode for the character, and once StageView plays it the bar shows 預覽中, the 8 states at 休息中 and 結束預覽, and the draft goes to main', async () => {
    const draft = editDraft(null, KEY_M, 'scale', scaleFromPercent(120));
    const off = ready(characterEditView(previewView(DEMO_OFF), KEY_M, draft));
    expect(off.preview).toStrictEqual({
      kind: 'idle',
      previewAriaLabel: `${PREVIEW_LABEL}：${LABEL_M}`,
    });
    expect(off.previewDraft).toBeNull();
    // A view without `demo` reads as off.
    const noDemo = ready(characterEditView(viewOf(), KEY_M, draft));
    expect(noDemo.preview.kind).toBe('idle');

    const { pick, states, actions } = previewSetup();
    const pressing = actions.preview(KEY_M);
    expect(states).toStrictEqual([{ sending: true, error: null }]);
    expect(pick.calls).toStrictEqual([KEY_M]);
    pick.answer(ANSWERED);
    await pressing;
    expect(states.at(-1)).toStrictEqual(IDLE_CHARACTER_PREVIEW);

    const playing = previewView(demoOn(KEY_M));
    const on = ready(characterEditView(playing, KEY_M, draft));
    expect(on.preview).toStrictEqual({
      kind: 'previewing',
      previewAriaLabel: `${PREVIEW_LABEL}：${LABEL_M}`,
      state: 'idle',
      states: STATE_CODES.map((code) => ({
        code,
        label: STATE_DISPLAY_NAMES[code],
      })),
      stateAriaLabel: `${PREVIEW_STATE_LABEL}：${LABEL_M}`,
      stopAriaLabel: `${STOP_PREVIEW_LABEL}：${LABEL_M}`,
    });

    // The draft follows once StageView plays the character, not before.
    const { remote, sender } = draftSender();
    sender.follow(characterPreviewSync(previewView(DEMO_OFF), ON_M, draft));
    expect(remote.calls).toStrictEqual([]);
    sender.follow(characterPreviewSync(playing, ON_M, draft));
    expect(remote.calls).toStrictEqual([draftOfM(SCALE_120)]);
  });

  it('即時反映: previewing 單位Ｍ, 大小 120% and 上下擺動 4 are the draft main gets, as demo:set-draft takes it; the fields and 儲存 still go by `characters`, even once StageView shows the preview', () => {
    const draft = editParamDraft(
      editDraft(null, KEY_M, 'scale', scaleFromPercent(120)),
      KEY_M,
      BOB,
      4,
    );
    const playing = previewView(demoOn(KEY_M));
    const expected = draftOfM(SCALE_120, {
      op: 'setParam',
      characterKey: KEY_M,
      key: 'bob',
      value: 4,
    });

    const page = ready(characterEditView(playing, KEY_M, draft));
    expect(page.previewDraft).toStrictEqual(expected);
    expect(demoDraftSchema.safeParse(page.previewDraft).success).toBe(true);
    expect(page.patch?.ops).toStrictEqual(expected.ops);
    // StageView has no preview yet: it disagrees with the draft.
    expect(characterPreviewSync(playing, ON_M, draft)).toStrictEqual({
      draft: expected,
      stale: true,
    });

    // main shows the draft: the page still compares with the saved values.
    const shown = previewView(
      demoOn(KEY_M, 'idle', {
        characterKey: KEY_M,
        fixed: { ...FIXED, scale: 1.2 },
        params: { ...PARAM_DEFAULTS, bob: 4 },
      }),
    );
    expect(characterPreviewSync(shown, ON_M, draft)).toStrictEqual({
      draft: expected,
      stale: false,
    });
    const showing = ready(characterEditView(shown, KEY_M, draft));
    expect(scaleField(showing)).toMatchObject({ percent: 120, unsaved: true });
    expect(showing.patch).toStrictEqual(page.patch);
    expect(ready(characterEditView(shown, KEY_M, null)).patch).toBeNull();
  });

  it('儲存: once saved, main is sent null (StageView already has the saved values); before that, the same draft while it is unsaved sends nothing again', async () => {
    const draft = editDraft(null, KEY_M, 'scale', scaleFromPercent(120));
    const playing = previewView(demoOn(KEY_M));
    const { remote, sender } = draftSender();
    sender.follow(characterPreviewSync(playing, ON_M, draft));
    remote.answer(ANSWERED);
    await settled();
    const shownPreview = {
      characterKey: KEY_M,
      fixed: { ...FIXED, scale: 1.2 },
      params: {},
    };

    // Not saved yet: the draft stays, as does main's.
    const unsaved = previewView(
      demoOn(KEY_M, 'idle', shownPreview),
      stageCharacter(),
    );
    sender.follow(characterPreviewSync(unsaved, ON_M, draft));
    expect(remote.calls).toStrictEqual([draftOfM(SCALE_120)]);

    // Saved: StageView has the user's 1.2 and the page dropped its draft.
    const savedM = stageCharacter({
      fixed: { scale: 1.2 },
      fixedSources: { scale: 'user' },
    });
    const saved = previewView(demoOn(KEY_M, 'idle', shownPreview), savedM);
    expect(characterPreviewSync(saved, ON_M, null)).toStrictEqual({
      draft: null,
      stale: true,
    });
    sender.follow(characterPreviewSync(saved, ON_M, null));
    expect(remote.calls).toStrictEqual([draftOfM(SCALE_120), null]);
  });

  it('回到已存值: 放棄修改, another character or another page sends main null', async () => {
    const draft = editDraft(null, KEY_M, 'badges', false);
    const playing = previewView(demoOn(KEY_M));
    const badgesOff = draftOfM({
      op: 'setFixed',
      characterKey: KEY_M,
      param: 'badges',
      value: false,
    });
    const cases: [string, PanelTarget, CharacterDraft | null][] = [
      ['放棄修改', ON_M, null],
      ['換角色', ON_Z, draft],
      ['離開頁面', { page: 'packs' }, draft],
    ];
    for (const [name, target, after] of cases) {
      const { remote, sender } = draftSender();
      sender.follow(characterPreviewSync(playing, ON_M, draft));
      remote.answer(ANSWERED);
      await settled();

      const sync = characterPreviewSync(playing, target, after);
      expect(sync, name).toStrictEqual({ draft: null, stale: false });
      sender.follow(sync);
      expect(remote.calls, name).toStrictEqual([badgesOff, null]);
    }
  });

  it('草稿不屬於演出角色: while demo mode plays 單位Ｚ, 單位Ｍ’s page is 在畫面上預覽 alone and gives main no draft', () => {
    const draft = editDraft(null, KEY_M, 'badges', false);
    const playingZ = previewView(demoOn(KEY_Z));

    const page = ready(characterEditView(playingZ, KEY_M, draft));
    expect(page.preview.kind).toBe('idle');
    expect(page.previewDraft).toBeNull();
    expect(page.unsaved).toBe(true);
    expect(characterPreviewSync(playingZ, ON_M, draft)).toStrictEqual({
      draft: null,
      stale: false,
    });
    const pageZ = ready(characterEditView(playingZ, KEY_Z, null));
    expect(pageZ.preview.kind).toBe('previewing');
  });

  it('切狀態: picking 工作中 asks demo mode for it; once StageView shows it, the drop-down says 工作中', async () => {
    const { state, actions } = previewSetup();
    const picking = actions.pickState('working');
    expect(state.calls).toStrictEqual(['working']);
    state.answer(ANSWERED);
    await picking;

    const working = previewView(demoOn(KEY_M, 'working'));
    const page = ready(characterEditView(working, KEY_M, null));
    expect(page.preview).toMatchObject({
      kind: 'previewing',
      state: 'working',
    });
    const option = PREVIEW_STATE_OPTIONS.find(
      (entry) => entry.code === 'working',
    );
    expect(option?.label).toBe('工作中');
  });

  it('結束: 結束預覽 asks demo mode off; once StageView says off, the bar is 在畫面上預覽 alone and main is sent null, the page keeping its draft; played again, the draft goes again', async () => {
    const { stop, actions } = previewSetup();
    const stopping = actions.stop();
    expect(stop.call).toHaveBeenCalledOnce();
    stop.answer(ANSWERED);
    await stopping;

    const draft = editDraft(null, KEY_M, 'badges', false);
    const playing = previewView(demoOn(KEY_M));
    const stopped = previewView(DEMO_OFF);
    const badgesOff = draftOfM({
      op: 'setFixed',
      characterKey: KEY_M,
      param: 'badges',
      value: false,
    });
    const { remote, sender } = draftSender();
    sender.follow(characterPreviewSync(playing, ON_M, draft));
    remote.answer(ANSWERED);
    await settled();

    const off = ready(characterEditView(stopped, KEY_M, draft));
    expect(off.preview.kind).toBe('idle');
    expect(off.unsaved).toBe(true);
    sender.follow(characterPreviewSync(stopped, ON_M, draft));
    remote.answer(ANSWERED);
    await settled();
    expect(remote.calls).toStrictEqual([badgesOff, null]);

    // The tray's 示範模式 plays 單位Ｍ again: main dropped the draft.
    sender.follow(characterPreviewSync(playing, ON_M, draft));
    expect(remote.calls).toStrictEqual([badgesOff, null, badgesOff]);
  });
});

describe('createPreviewDraftSender', () => {
  const playing = previewView(demoOn(KEY_M));
  const bobAt = (value: number) => editParamDraft(null, KEY_M, BOB, value);
  /** 單位Ｍ's draft with 上下擺動 at `value`, as main gets it. */
  const sentBob = (value: number) =>
    draftOfM({ op: 'setParam', characterKey: KEY_M, key: 'bob', value });

  it('sends one draft at a time: what changes meanwhile goes once it is answered, only the latest; the same draft again sends nothing', async () => {
    const { remote, sender } = draftSender();

    sender.follow(characterPreviewSync(playing, ON_M, bobAt(3)));
    sender.follow(characterPreviewSync(playing, ON_M, bobAt(4)));
    sender.follow(characterPreviewSync(playing, ON_M, bobAt(5)));
    expect(remote.calls).toStrictEqual([sentBob(3)]);

    remote.answer(ANSWERED);
    await settled();
    expect(remote.calls).toStrictEqual([sentBob(3), sentBob(5)]);

    remote.answer(ANSWERED);
    await settled();
    sender.follow(characterPreviewSync(playing, ON_M, bobAt(5)));
    expect(remote.call).toHaveBeenCalledTimes(2);
  });

  it('sends the draft again when StageView loses it between two renders (demo mode off and on); a refused or rejected draft is logged, not retried, and the next one still goes', async () => {
    const { remote, logError, sender } = draftSender();
    const shown = previewView(
      demoOn(KEY_M, 'idle', {
        characterKey: KEY_M,
        fixed: FIXED,
        params: { ...PARAM_DEFAULTS, bob: 3 },
      }),
    );

    sender.follow(characterPreviewSync(playing, ON_M, bobAt(3)));
    remote.answer(ANSWERED);
    await settled();
    sender.follow(characterPreviewSync(shown, ON_M, bobAt(3)));
    // Off and on again, unseen: StageView has no preview for the draft.
    sender.follow(characterPreviewSync(playing, ON_M, bobAt(3)));
    expect(remote.calls).toStrictEqual([sentBob(3), sentBob(3)]);

    remote.answer({
      ok: false,
      error: { code: 'invalid-input', message: 'invalid input' },
    });
    await settled();
    expect(logError).toHaveBeenCalledOnce();
    sender.follow(characterPreviewSync(playing, ON_M, bobAt(3)));
    expect(remote.call).toHaveBeenCalledTimes(2);

    sender.follow(characterPreviewSync(playing, ON_M, bobAt(4)));
    remote.fail(new Error('gone'));
    await settled();
    expect(logError).toHaveBeenCalledTimes(2);
    sender.follow(characterPreviewSync(playing, ON_M, bobAt(5)));
    expect(remote.calls.at(-1)).toStrictEqual(sentBob(5));
  });
});

describe('createCharacterPreviewActions', () => {
  const FAILED = { code: 'handler-failed', message: 'no answer' } as const;

  it('a refused request shows its failure text, logged; one on its way ignores the next press; the next press after it still goes', async () => {
    const { pick, stop, states, logError, actions } = previewSetup();

    const pressing = actions.preview(KEY_M);
    await actions.stop();
    expect(stop.call).not.toHaveBeenCalled();
    pick.answer({ ok: false, error: FAILED });
    await pressing;
    expect(states.at(-1)).toStrictEqual({
      sending: false,
      error: previewErrorText('preview', FAILED),
    });
    expect(states.at(-1)?.error).toBe(
      `${CHARACTER_PREVIEW_FAILURES.preview}（handler-failed：no answer）`,
    );
    expect(logError).toHaveBeenCalledOnce();

    const stopping = actions.stop();
    stop.answer(ANSWERED);
    await stopping;
    expect(stop.call).toHaveBeenCalledOnce();
    expect(states.at(-1)).toStrictEqual(IDLE_CHARACTER_PREVIEW);
  });
});

describe('the pack parameters', () => {
  it('one field per declaration in manifest order, by type, each named with the character, every id on the page unique', () => {
    const page = paramPage();

    expect(
      page.paramFields.map((entry) => [entry.decl.key, entry.control]),
    ).toStrictEqual([
      ['glow', 'toggle'],
      ['bob', 'range'],
      ['blink', 'range'],
      ['mood', 'select'],
      ['skin', 'asset'],
      ['drift', 'range'],
    ]);
    expect(paramFieldAs(page, 'glow', 'toggle').checked).toBe(true);
    expect(paramFieldAs(page, 'bob', 'range')).toMatchObject({
      min: 0,
      max: 8,
      step: 0.5,
      value: 2,
    });
    expect(paramFieldAs(page, 'blink', 'range')).toMatchObject({
      min: 1,
      max: 9,
      step: 2,
      value: 3,
    });
    // A `number` with no step slides freely.
    expect(paramFieldAs(page, 'drift', 'range').step).toBe('any');
    expect(paramFieldAs(page, 'mood', 'select')).toMatchObject({
      value: 'calm',
      options: [
        { value: 'calm', label: isolatedName('平靜') },
        { value: 'busy', label: isolatedName('忙碌') },
      ],
    });
    expect(checkedAsset(page, 'skin')).toBe('skin-plain');

    const glow = paramField(page, 'glow');
    expect(glow.label).toBe(isolatedName('發光'));
    expect(glow.ariaLabel).toBe(`${isolatedName('發光')}：${LABEL_M}`);
    expect(glow.resetAriaLabel).toBe(
      `${RESET_LABEL}：${isolatedName('發光')}，${LABEL_M}`,
    );
    expect(
      paramFieldAs(page, 'skin', 'asset').options.map(
        (option) => option.ariaLabel,
      ),
    ).toStrictEqual(
      ['skin-plain', 'skin-dots', 'skin-sheet'].map(
        (key) => `${isolatedName('外觀')}：${key}，${LABEL_M}`,
      ),
    );
    const ids = [...page.fields, ...page.paramFields].map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('editParamDraft', () => {
  /** Steps of 0.1 (7 × 0.1 is 0.7000000000000001 in floating point). */
  const TENTH = paramDeclSchema.parse({
    key: 'tenth',
    label: '十分之一',
    type: 'number',
    min: 0,
    max: 1,
    step: 0.1,
    default: 0.5,
  });
  /** Steps of 0.3 up to 1: the last step is 0.9. */
  const THIRD = paramDeclSchema.parse({
    key: 'third',
    label: '三分之一',
    type: 'number',
    min: 0,
    max: 1,
    step: 0.3,
    default: 0.3,
  });
  const DECLS: Readonly<Record<string, ParamDecl>> = {
    bob: BOB,
    blink: declOf('blink'),
    drift: declOf('drift'),
    tenth: TENTH,
    third: THIRD,
  };

  it.each([
    ['bob', 4.2, 4],
    ['tenth', 0.7, 0.7],
    ['tenth', 0.66, 0.7],
    // A `number`'s max need not be on a step: the last step below it.
    ['third', 5, 0.9],
    ['third', -1, 0],
    ['blink', 4.2, 5],
    ['blink', 100, 9],
    // No step: any value in range.
    ['drift', 0.123, 0.123],
    ['drift', 2, 1],
    ['bob', Number.NaN, 2],
  ] as const)('%s: %d snaps to %d', (key, value, expected) => {
    const draft = editParamDraft(null, KEY_M, DECLS[key] as ParamDecl, value);

    expect(draft.params?.[key]).toBe(expected);
  });

  it('keeps the fixed values and the other parameters of the same character, and none of another', () => {
    const draft = editParamDraft(
      editParamDraft(
        editDraft(null, KEY_M, 'badges', false),
        KEY_M,
        GLOW,
        false,
      ),
      KEY_M,
      SKIN,
      'skin-dots',
    );

    expect(draft).toStrictEqual({
      key: KEY_M,
      values: { badges: false },
      params: { glow: false, skin: 'skin-dots' },
    });
    expect(editDraft(draft, KEY_M, 'inPool', false).params).toStrictEqual({
      glow: false,
      skin: 'skin-dots',
    });
    expect(editParamDraft(draft, KEY_Z, BOB, null)).toStrictEqual({
      key: KEY_Z,
      values: {},
      params: { bob: null },
    });
  });
});

describe('createCharacterEditActions', () => {
  const PATCH: SettingsPatch = {
    baseRev: 7,
    ops: [
      { op: 'setFixed', characterKey: KEY_M, param: 'badges', value: false },
    ],
  };

  it('starts idle', () => {
    expect(IDLE_CHARACTER_EDIT_ACTIONS).toStrictEqual({
      saving: false,
      outcome: null,
    });
    expect(Object.isFrozen(IDLE_CHARACTER_EDIT_ACTIONS)).toBe(true);
  });

  it('ignores a save while one is on its way', async () => {
    const { remote, states, actions } = setup();

    const first = actions.save(PATCH);
    await expect(actions.save(PATCH)).resolves.toBe(false);
    remote.answer(SAVED);
    await first;

    expect(remote.patch).toHaveBeenCalledOnce();
    expect(states.map((state) => state.saving)).toStrictEqual([true, false]);
  });

  it('a rejected patch is an error, logged; the next save still goes', async () => {
    const { remote, states, logError, actions } = setup();

    const failing = actions.save(PATCH);
    remote.fail(new Error('gone'));
    await expect(failing).resolves.toBe(false);
    expect(states.at(-1)).toStrictEqual({
      saving: false,
      outcome: { kind: 'error', text: saveErrorText(undefined) },
    });
    expect(logError).toHaveBeenCalledOnce();

    const next = actions.save(PATCH);
    remote.answer(SAVED);
    await expect(next).resolves.toBe(true);
    expect(remote.patch).toHaveBeenCalledTimes(2);
  });

  it('a page that throws on the saving report still gets the outcome, and the next save still goes', async () => {
    const remote = manualPatch();
    const states: CharacterEditActionState[] = [];
    let throwOnce = true;
    const actions = createCharacterEditActions(
      { patch: remote.patch },
      (state) => {
        states.push(state);
        if (state.saving && throwOnce) {
          throwOnce = false;
          throw new Error('page gone');
        }
      },
      () => {},
    );

    await expect(actions.save(PATCH)).resolves.toBe(false);
    expect(remote.patch).not.toHaveBeenCalled();
    expect(states.at(-1)).toStrictEqual({
      saving: false,
      outcome: { kind: 'error', text: saveErrorText(undefined) },
    });

    const next = actions.save(PATCH);
    expect(remote.patch).toHaveBeenCalledOnce();
    remote.answer(SAVED);
    await expect(next).resolves.toBe(true);
  });
});
