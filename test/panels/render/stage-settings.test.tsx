// @vitest-environment happy-dom
/**
 * 舞台設定 (retro D7): what choosing a display and saving the timings send,
 * what the page shows until main answers, and what it shows of the answer.
 */
import { afterEach, expect, it, vi } from 'vitest';
import type { IpcResult } from '../../../src/shared/ipc';
import type {
  SettingsPatch,
  SettingsPatchResult,
} from '../../../src/shared/settings';
import { manualCall } from '../../helpers/manual-patch';
import {
  buttonNamed,
  domText,
  enter,
  fakeAwp,
  isDisabled,
  only,
  PATCH_APPLIED,
  press,
  showPanel,
  step,
} from './harness';
import { EXTERNAL_DISPLAY, SETTINGS_REV, SETTINGS_VIEW } from './stage-views';

afterEach(() => {
  vi.restoreAllMocks();
});

const REFUSED = {
  ok: false,
  error: { code: 'handler-failed', message: 'settings are busy' },
} as const satisfies IpcResult<never>;

/** main applied the patch, but could not keep settings.json. */
const APPLIED_NOT_KEPT = {
  ok: true,
  data: { rev: 8, merged: false, saved: false },
} as const satisfies IpcResult<SettingsPatchResult>;

/** The 畫布所在螢幕 section: the one that is not 計時. */
function displaySection(container: HTMLElement): HTMLElement {
  return only(container, 'section.setting:not(.timing)');
}

/** The display option whose value is `value`. */
function displayOption(container: HTMLElement, value: string) {
  return only<HTMLInputElement>(
    container,
    `input[name="canvas-display"][value="${value}"]`,
  );
}

/** Every display option, in page order. */
function displayOptions(container: HTMLElement): HTMLInputElement[] {
  return Array.from(
    container.querySelectorAll<HTMLInputElement>(
      'input[name="canvas-display"]',
    ),
  );
}

it('S1: choosing another display sends one patch, and the choice waits for StageView', async () => {
  const fake = fakeAwp();
  const patch = manualCall<SettingsPatch, IpcResult<SettingsPatchResult>>();
  fake.calls.settings.patch.mockImplementation(patch.call);
  const { container } = await showPanel('#/settings', {
    fake,
    snapshot: SETTINGS_VIEW,
  });

  await press(displayOption(container, 'display-2'));

  expect(patch.calls).toEqual([
    {
      baseRev: SETTINGS_REV,
      ops: [{ op: 'set', field: 'canvasDisplayId', value: EXTERNAL_DISPLAY }],
    },
  ]);
  // Until main answers: no option can be chosen, and the one StageView
  // selects is still the one checked.
  expect(displayOptions(container).map(isDisabled)).toEqual([true, true, true]);
  expect(displayOptions(container).map((option) => option.checked)).toEqual([
    true,
    false,
    false,
  ]);

  await step(() => patch.answer(PATCH_APPLIED));

  expect(displayOptions(container).map(isDisabled)).toEqual([
    false,
    false,
    false,
  ]);
  // The reply changes no choice: that comes back through StageView.
  expect(displayOption(container, 'primary').checked).toBe(true);
  expect(displaySection(container).querySelector('p')).toBeNull();
});

it('S2: a refused display choice shows the error; one applied but not kept shows the notice', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const fake = fakeAwp();
  const { container } = await showPanel('#/settings', {
    fake,
    snapshot: SETTINGS_VIEW,
  });
  const section = displaySection(container);

  fake.calls.settings.patch.mockImplementationOnce(async () => REFUSED);
  await press(displayOption(container, 'display-2'));

  expect(only(section, 'p').className).toBe('setting-error');
  expect(only(section, 'p[role="alert"]').textContent).toBe(
    '無法變更畫布所在螢幕（handler-failed：settings are busy）',
  );

  fake.calls.settings.patch.mockImplementationOnce(
    async () => APPLIED_NOT_KEPT,
  );
  await press(displayOption(container, 'display-2'));

  expect(only(section, 'p').className).toBe('setting-status is-warning');
  expect(only(section, 'p[role="status"]').textContent).toBe(
    '已套用，但無法存到設定檔，重新啟動後會回到原本的值',
  );
});

/** The 計時 section. */
function timingSection(container: HTMLElement): HTMLElement {
  return only(container, 'section.setting.timing');
}

/** 做完了過場, in seconds: StageView has 5. */
function doneField(container: HTMLElement): HTMLInputElement {
  return only<HTMLInputElement>(container, '#timing-doneMs');
}

it('S3: a changed timing is saved by one patch, then the field shows StageView again', async () => {
  const fake = fakeAwp();
  const patch = manualCall<SettingsPatch, IpcResult<SettingsPatchResult>>();
  fake.calls.settings.patch.mockImplementation(patch.call);
  const { container } = await showPanel('#/settings', {
    fake,
    snapshot: SETTINGS_VIEW,
  });
  const timing = timingSection(container);
  const save = () => buttonNamed(timing, '儲存');

  expect(save().disabled).toBe(true);

  await enter(doneField(container), '6');

  expect(doneField(container).value).toBe('6');
  expect(save().disabled).toBe(false);

  await press(save());

  expect(patch.calls).toEqual([
    {
      baseRev: SETTINGS_REV,
      ops: [{ op: 'set', field: 'doneMs', value: 6000 }],
    },
  ]);
  // Until main answers: nothing can be typed or saved.
  expect(
    Array.from(timing.querySelectorAll('input'), (field) => isDisabled(field)),
  ).toEqual([true, true, true]);
  expect(save().disabled).toBe(true);
  expect(doneField(container).value).toBe('6');

  await step(() => patch.answer(PATCH_APPLIED));

  expect(only(timing, 'p').className).toBe('setting-status');
  expect(only(timing, 'p[role="status"]').textContent).toBe('已儲存');
  // What was typed is dropped: the field shows StageView's value, which
  // main has not changed yet.
  expect(doneField(container).value).toBe('5');
  expect(isDisabled(doneField(container))).toBe(false);
  expect(save().disabled).toBe(true);
});

it('S4: a refused timing save keeps what was typed; a value out of range cannot be saved', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const fake = fakeAwp();
  fake.calls.settings.patch.mockImplementationOnce(async () => REFUSED);
  const { container } = await showPanel('#/settings', {
    fake,
    snapshot: SETTINGS_VIEW,
  });
  const timing = timingSection(container);
  const save = () => buttonNamed(timing, '儲存');

  await enter(doneField(container), '6');
  await press(save());

  expect(only(timing, 'p').className).toBe('setting-error');
  expect(only(timing, 'p[role="alert"]').textContent).toBe(
    '無法儲存計時設定（handler-failed：settings are busy）',
  );
  expect(doneField(container).value).toBe('6');
  expect(save().disabled).toBe(false);

  await enter(doneField(container), '77');

  expect(doneField(container).getAttribute('aria-invalid')).toBe('true');
  expect(only(timing, '#timing-doneMs-error').textContent).toBe(
    '請輸入 1～60 的整數',
  );
  expect(save().disabled).toBe(true);
  expect(fake.calls.settings.patch).toHaveBeenCalledTimes(1);
  expect(domText(container)).toMatchSnapshot();
});

it('S5: a timing save applied but not kept shows the notice', async () => {
  const fake = fakeAwp();
  fake.calls.settings.patch.mockImplementationOnce(
    async () => APPLIED_NOT_KEPT,
  );
  const { container } = await showPanel('#/settings', {
    fake,
    snapshot: SETTINGS_VIEW,
  });
  const timing = timingSection(container);

  await enter(doneField(container), '6');
  await press(buttonNamed(timing, '儲存'));

  expect(only(timing, 'p').className).toBe('setting-status is-warning');
  expect(only(timing, 'p[role="status"]').textContent).toBe(
    '已套用，但無法存到設定檔，重新啟動後會回到原本的值',
  );
});
