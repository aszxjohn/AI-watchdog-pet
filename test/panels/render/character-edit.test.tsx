// @vitest-environment happy-dom
/**
 * 角色編輯 (retro D7): the character picker and the URL fragment, what each
 * kind of field sends once 儲存 is pressed, the question asked before
 * unsaved changes are left, and the preview bar with the draft it shows.
 */
import { afterEach, expect, it, vi } from 'vitest';
import type { IpcResult } from '../../../src/shared/ipc';
import type {
  SettingsPatch,
  SettingsPatchResult,
} from '../../../src/shared/settings';
import {
  stageViewSnapshotSchema,
  type StageViewSnapshot,
} from '../../../src/shared/stage-view';
import type { StateCode } from '../../../src/shared/states';
import { manualCall } from '../../helpers/manual-patch';
import {
  buttonNamed,
  DONE,
  domText,
  enter,
  fakeAwp,
  hashChanged,
  isDisabled,
  only,
  PATCH_APPLIED,
  press,
  showPage,
  showPanel,
  step,
} from './harness';
import {
  CHARACTER_PREVIEWING_VIEW,
  CHARACTER_VIEW,
  SETTINGS_REV,
  UNIT_M,
  UNIT_M_HASH,
  UNIT_N,
  UNIT_N_HASH,
} from './stage-views';

afterEach(() => {
  vi.restoreAllMocks();
});

const REFUSED = {
  ok: false,
  error: { code: 'handler-failed', message: 'demo mode is busy' },
} as const satisfies IpcResult<never>;

/** The character picker. */
function picker(container: HTMLElement): HTMLSelectElement {
  return only<HTMLSelectElement>(container, '#character-picker');
}

/** The 大小 slider, in percent: StageView has 120 for 單位Ｍ. */
function scaleSlider(container: HTMLElement): HTMLInputElement {
  return only<HTMLInputElement>(container, '#character-scale');
}

/** The form: both groups of fields, 儲存, 放棄修改 and how the last save went. */
function form(container: HTMLElement): HTMLElement {
  return only(container, 'section.character-fixed');
}

/** 還原預設 of the field labelled `label`. */
function resetOf(container: HTMLElement, label: string): HTMLButtonElement {
  return only<HTMLButtonElement>(
    form(container),
    `button[aria-label^="還原預設"][aria-label*="${label}"]`,
  );
}

/** Each patch the page sent, in order. */
function patchesSent(fake: ReturnType<typeof fakeAwp>): unknown[] {
  return fake.calls.settings.patch.mock.calls.map(([patch]) => patch);
}

/** CHARACTER_VIEW as main sends it once 大小 150% of 單位Ｍ is saved. */
function scaleSavedView(): StageViewSnapshot {
  const { rev, view } = CHARACTER_VIEW;
  const unitM = view.characters[UNIT_M];
  if (unitM === undefined) {
    throw new Error('CHARACTER_VIEW has no 單位Ｍ');
  }
  const { values } = view.settings;
  return stageViewSnapshotSchema.parse({
    rev: rev + 1,
    view: {
      ...view,
      settings: {
        rev: view.settings.rev + 1,
        values: {
          ...values,
          fixedOverrides: {
            ...values.fixedOverrides,
            [UNIT_M]: { ...values.fixedOverrides[UNIT_M], scale: 1.5 },
          },
        },
      },
      characters: {
        ...view.characters,
        [UNIT_M]: {
          ...unitM,
          fixed: { ...unitM.fixed, scale: 1.5 },
          fixedSources: { ...unitM.fixedSources, scale: 'user' },
        },
      },
    },
  });
}

it('C1: picking a character puts it in the URL fragment', async () => {
  const { container } = await showPanel('#/character', {
    snapshot: CHARACTER_VIEW,
  });

  expect(picker(container).value).toBe(UNIT_M);

  await enter(picker(container), UNIT_N);

  expect(window.location.hash).toBe(UNIT_N_HASH);

  await hashChanged();

  // 單位Ｎ is on the page: its 大小 is the stage's 100%.
  expect(picker(container).value).toBe(UNIT_N);
  expect(scaleSlider(container).value).toBe('100');
});

it('C2: a dragged 大小 is unsaved until 儲存 sends it and StageView brings it back', async () => {
  const { container, fake } = await showPanel(UNIT_M_HASH, {
    snapshot: CHARACTER_VIEW,
  });
  const source = () => only(container, '#character-scale_source');
  const save = () => buttonNamed(container, '儲存');

  expect(source().textContent).toBe('來源：角色包建議');
  expect(save().disabled).toBe(true);

  await enter(scaleSlider(container), '150');

  expect(source().textContent).toBe('來源：我的設定（未儲存）');
  expect(source().className).toBe('character-source is-unsaved');
  expect(save().disabled).toBe(false);

  await press(save());

  expect(patchesSent(fake)).toEqual([
    {
      baseRev: SETTINGS_REV,
      ops: [
        { op: 'setFixed', characterKey: UNIT_M, param: 'scale', value: 1.5 },
      ],
    },
  ]);

  await fake.push(scaleSavedView());

  expect(only(form(container), 'p[role="status"]').textContent).toBe('已儲存');
  expect(scaleSlider(container).value).toBe('150');
  expect(source().textContent).toBe('來源：我的設定');
  expect(source().className).toBe('character-source');
  expect(save().disabled).toBe(true);
});

it('C3: a checkbox, a grid cell, a radio button and 還原預設 each send their op; 放棄修改 puts the fields back', async () => {
  const { container, fake } = await showPanel(UNIT_M_HASH, {
    snapshot: CHARACTER_VIEW,
  });
  const inPool = () => only<HTMLInputElement>(container, '#character-inPool');
  const badges = () => only<HTMLInputElement>(container, '#character-badges');
  const topLeft = () =>
    buttonNamed(only(container, '#character-wanderAreas'), '左上');
  const fast = () =>
    only<HTMLInputElement>(
      container,
      'input[name="character-wanderSpeed"][value="fast"]',
    );
  const save = () => buttonNamed(container, '儲存');
  /** What the four fields show. */
  const shown = () => ({
    inPool: inPool().checked,
    badges: badges().checked,
    topLeft: topLeft().getAttribute('aria-pressed'),
    fast: fast().checked,
  });
  const change = async () => {
    await press(inPool());
    await press(topLeft());
    await press(fast());
    // 名牌與標記 is the user's own value, so it can go back to the stage's.
    await press(resetOf(container, '名牌與標記'));
  };
  const saved = { inPool: true, badges: false, topLeft: 'false', fast: false };

  expect(shown()).toEqual(saved);

  await change();

  expect(shown()).toEqual({
    inPool: false,
    badges: true,
    topLeft: 'true',
    fast: true,
  });
  expect(save().disabled).toBe(false);

  await press(buttonNamed(container, '放棄修改'));

  expect(shown()).toEqual(saved);
  expect(save().disabled).toBe(true);
  expect(fake.calls.settings.patch).not.toHaveBeenCalled();

  await change();
  await press(save());

  expect(patchesSent(fake)).toEqual([
    {
      baseRev: SETTINGS_REV,
      ops: [
        { op: 'setFixed', characterKey: UNIT_M, param: 'inPool', value: false },
        { op: 'setFixed', characterKey: UNIT_M, param: 'badges', value: null },
        {
          op: 'setFixed',
          characterKey: UNIT_M,
          param: 'wanderAreas',
          value: [0, 6, 7, 8],
        },
        {
          op: 'setFixed',
          characterKey: UNIT_M,
          param: 'wanderSpeed',
          value: 'fast',
        },
      ],
    },
  ]);
});

it('C3b: the last 偏好區域 cell left on cannot be turned off, and the grid says why', async () => {
  const { container } = await showPanel(UNIT_M_HASH, {
    snapshot: CHARACTER_VIEW,
  });
  const grid = () => only(container, '#character-wanderAreas');

  // 單位Ｍ wanders in 左下, 中下 and 右下.
  await press(buttonNamed(grid(), '中下'));
  await press(buttonNamed(grid(), '右下'));

  expect(buttonNamed(grid(), '左下').disabled).toBe(true);
  expect(only(container, '#character-wanderAreas-hint').textContent).toBe(
    '至少選一格',
  );
  // The fields with an unsaved change: the hint, the cell that cannot be
  // pressed, and the source line marked 未儲存.
  expect(domText(form(container))).toMatchSnapshot();
});

it('C4: each kind of pack parameter field sends its setParam in the one patch, and a reset one sends null', async () => {
  const { container, fake } = await showPanel(UNIT_M_HASH, {
    snapshot: CHARACTER_VIEW,
  });
  const save = () => buttonNamed(container, '儲存');

  await press(only(container, '#character-param-glow'));
  await enter(only(container, '#character-param-blink'), '7');
  await enter(only(container, '#character-param-mood'), 'busy');
  await press(
    only(container, 'input[name="character-param-skin"][value="skin-sheet"]'),
  );
  await press(save());

  const fields = {
    baseRev: SETTINGS_REV,
    ops: [
      { op: 'setParam', characterKey: UNIT_M, key: 'glow', value: false },
      { op: 'setParam', characterKey: UNIT_M, key: 'blink', value: 7 },
      { op: 'setParam', characterKey: UNIT_M, key: 'mood', value: 'busy' },
      {
        op: 'setParam',
        characterKey: UNIT_M,
        key: 'skin',
        value: 'skin-sheet',
      },
    ],
  };
  expect(patchesSent(fake)).toEqual([fields]);

  // 飄移 is the user's own value, so it can go back to the pack's.
  await press(resetOf(container, '飄移'));
  await press(save());

  expect(patchesSent(fake)).toEqual([
    fields,
    {
      baseRev: SETTINGS_REV,
      ops: [
        { op: 'setParam', characterKey: UNIT_M, key: 'drift', value: null },
      ],
    },
  ]);
});

it('C5: leaving with unsaved changes asks first; 留下 puts the URL back, and 放棄 goes on', async () => {
  const { container } = await showPanel(UNIT_M_HASH, {
    snapshot: CHARACTER_VIEW,
  });
  const page = () =>
    only(container, 'main.panel-page').getAttribute('data-page');
  /** The text of each control of the page a user can still use. */
  const usable = () =>
    Array.from(
      container.querySelectorAll(
        '.character-edit input, .character-edit select, .character-edit button',
      ),
    )
      .filter((control) => !isDisabled(control))
      .map((control) => control.textContent);

  await enter(scaleSlider(container), '150');
  await showPage('#/packs');

  expect(page()).toBe('character');
  expect(only(container, '#character-leave-question').textContent).toBe(
    '有未儲存的修改，要放棄嗎？',
  );
  // Nothing else can be used until the question is answered.
  expect(usable()).toEqual(['放棄', '留下']);
  expect(domText(container)).toMatchSnapshot();

  await press(buttonNamed(container, '留下'));

  expect(window.location.hash).toBe(UNIT_M_HASH);

  await hashChanged();

  expect(container.querySelector('#character-leave-question')).toBeNull();
  expect(scaleSlider(container).value).toBe('150');

  await showPage('#/packs');
  await press(buttonNamed(container, '放棄'));

  expect(page()).toBe('packs');
});

it('C6: the preview bar asks demo mode to play the character, change its state and stop; a refusal is shown', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { container, fake } = await showPanel(UNIT_M_HASH, {
    snapshot: CHARACTER_VIEW,
  });
  const bar = () => only(container, '.character-preview');

  await press(buttonNamed(bar(), '在畫面上預覽'));

  expect(fake.calls.demo.pickCharacter.mock.calls).toEqual([[UNIT_M]]);

  // Demo mode plays 單位Ｍ now: the bar has the state and 結束預覽 too.
  await fake.push(CHARACTER_PREVIEWING_VIEW);
  await enter(only(bar(), '#character-preview-state'), 'working');

  expect(fake.calls.demo.pickState.mock.calls).toEqual([['working']]);

  fake.calls.demo.stop.mockImplementationOnce(async () => REFUSED);
  await press(buttonNamed(bar(), '結束預覽'));

  expect(fake.calls.demo.stop).toHaveBeenCalledTimes(1);
  expect(only(bar(), 'p[role="alert"]').textContent).toBe(
    '無法結束預覽（handler-failed：demo mode is busy）',
  );
});

it('C7: while previewing, an unsaved change goes to demo mode as a draft, and 放棄修改 takes it back', async () => {
  const { container, fake } = await showPanel(UNIT_M_HASH, {
    snapshot: CHARACTER_PREVIEWING_VIEW,
  });
  const draft = {
    characterKey: UNIT_M,
    ops: [{ op: 'setFixed', characterKey: UNIT_M, param: 'scale', value: 1.5 }],
  };

  expect(fake.calls.demo.setDraft).not.toHaveBeenCalled();

  await enter(scaleSlider(container), '150');

  expect(fake.calls.demo.setDraft.mock.calls).toEqual([[draft]]);

  await press(buttonNamed(container, '放棄修改'));

  expect(fake.calls.demo.setDraft.mock.calls).toEqual([[draft], [null]]);
});

it('C8: another character shows neither the last one’s save outcome nor its preview error', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const fake = fakeAwp();
  fake.calls.demo.pickCharacter.mockImplementationOnce(async () => REFUSED);
  const { container } = await showPanel(UNIT_M_HASH, {
    fake,
    snapshot: CHARACTER_VIEW,
  });

  await press(buttonNamed(container, '在畫面上預覽'));
  await enter(scaleSlider(container), '150');
  await press(buttonNamed(container, '儲存'));

  expect(only(container, '.setting-error').textContent).toBe(
    '無法在畫面上預覽（handler-failed：demo mode is busy）',
  );
  expect(only(container, '.setting-status').textContent).toBe('已儲存');

  await enter(picker(container), UNIT_N);
  await hashChanged();

  expect(picker(container).value).toBe(UNIT_N);
  expect(container.querySelector('.setting-error')).toBeNull();
  expect(container.querySelector('.setting-status')).toBeNull();
});

it('C9: until main answers, the group that sent cannot be used: the form after 儲存, the preview bar after a state is picked', async () => {
  const fake = fakeAwp();
  const patch = manualCall<SettingsPatch, IpcResult<SettingsPatchResult>>();
  fake.calls.settings.patch.mockImplementation(patch.call);
  const state = manualCall<StateCode, IpcResult<null>>();
  fake.calls.demo.pickState.mockImplementation(state.call);
  const { container } = await showPanel(UNIT_M_HASH, {
    fake,
    snapshot: CHARACTER_PREVIEWING_VIEW,
  });
  const bar = () => only(container, '.character-preview');
  const controls = (group: Element) =>
    Array.from(group.querySelectorAll('input, select, button'));
  const formLocked = () => controls(form(container)).every(isDisabled);

  await enter(scaleSlider(container), '150');

  expect(formLocked()).toBe(false);

  await press(buttonNamed(container, '儲存'));

  expect(patch.calls).toHaveLength(1);
  expect(formLocked()).toBe(true);
  // The preview bar sends its own requests: it is not held up.
  expect(controls(bar()).map(isDisabled)).toEqual([false, false, false]);

  await step(() => patch.answer(PATCH_APPLIED));

  expect(formLocked()).toBe(false);

  await enter(only(bar(), '#character-preview-state'), 'working');

  expect(state.calls).toEqual(['working']);
  // 在畫面上預覽, the state and 結束預覽.
  expect(controls(bar()).map(isDisabled)).toEqual([true, true, true]);

  await step(() => state.answer(DONE));

  expect(controls(bar()).map(isDisabled)).toEqual([false, false, false]);
});
