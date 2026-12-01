/**
 * The 角色編輯 page (Story 5.1's first half): which characters it offers,
 * what each field shows and where it comes from, the patch 儲存 sends, the
 * save outcomes, and the question before leaving unsaved changes.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  BADGES_LABEL,
  CHARACTER_EDIT_PATCH_FAILED,
  CHARACTER_NOT_FOUND_TEXT,
  type CharacterDraft,
  type CharacterEditActionState,
  type CharacterEditView,
  characterEditView,
  characterOptions,
  createCharacterEditActions,
  editDraft,
  FIXED_SOURCE_TEXTS,
  IDLE_CHARACTER_EDIT_ACTIONS,
  leaveConfirm,
  NO_CHARACTERS_TEXT,
  panelNavigation,
  RESET_LABEL,
  SCALE_LABEL,
  SCALE_PERCENT,
  scaleFromPercent,
  scalePercent,
  saveErrorText,
  sourceText,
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
import { scaleSchema } from '../../src/shared/pack-api';
import {
  characterKey,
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
  type StageCharacter,
  stageCharactersSchema,
  type StageFixedSources,
  type StageScaleDefault,
} from '../../src/shared/stage-view';
import { manualPatch, type PatchReply } from '../helpers/manual-patch';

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

/** One character as main/settings publishes it, changed by `change`. */
function stageCharacter(
  change: {
    fixed?: Partial<
      Pick<StageCharacter['fixed'], 'scale' | 'inPool' | 'badges'>
    >;
    fixedSources?: Partial<StageFixedSources>;
    scaleDefault?: StageScaleDefault;
  } = {},
): StageCharacter {
  return {
    params: {},
    fixed: { ...FIXED, ...change.fixed },
    fixedSources: {
      scale: 'stage',
      inPool: 'stage',
      badges: 'stage',
      ...change.fixedSources,
    },
    scaleDefault: change.scaleDefault ?? { value: 1, source: 'stage' },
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

function toggleField(view: CharacterEditView, param: 'inPool' | 'badges') {
  const found = fieldOf(view, param);
  if (found.param === 'scale') {
    throw new Error('not a toggle');
  }
  return found;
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
    ]);
    expect(page.fields[0]?.resetAriaLabel).toBe(
      `${RESET_LABEL}：${SCALE_LABEL}，${LABEL_Z}`,
    );
    const ids = page.fields.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(3);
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
