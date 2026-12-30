// @vitest-environment happy-dom
/**
 * 角色包 (retro D7): what the installed list's checkboxes and row buttons
 * and the import's buttons send, and the question 移除… asks on its row.
 */
import { afterEach, expect, it, vi } from 'vitest';
import type { IpcResult } from '../../../src/shared/ipc';
import type {
  SettingsPatch,
  SettingsPatchResult,
} from '../../../src/shared/settings';
import { stageViewSnapshotSchema } from '../../../src/shared/stage-view';
import { manualCall } from '../../helpers/manual-patch';
import {
  buttonNamed,
  domText,
  fakeAwp,
  isDisabled,
  only,
  PATCH_APPLIED,
  press,
  showPanel,
  step,
} from './harness';
import {
  ALPHA_PACK,
  BRAVO_PACK,
  PACKS_REFUSED_VIEW,
  PACKS_VIEW,
  SETTINGS_REV,
  UNIT_G,
} from './stage-views';

afterEach(() => {
  vi.restoreAllMocks();
});

const REFUSED = {
  ok: false,
  error: { code: 'handler-failed', message: 'the import is busy' },
} as const satisfies IpcResult<never>;

/** The installed list's checkboxes: 上場 of each pack, 加入池子 of each character. */
function listCheckboxes(container: HTMLElement): HTMLInputElement[] {
  return Array.from(
    container.querySelectorAll<HTMLInputElement>(
      'section.pack-list input[type="checkbox"]',
    ),
  );
}

it('P1: 上場 sends one patch at the settings rev, and the checkbox waits for StageView', async () => {
  const fake = fakeAwp();
  const patch = manualCall<SettingsPatch, IpcResult<SettingsPatchResult>>();
  fake.calls.settings.patch.mockImplementation(patch.call);
  const { container } = await showPanel('#/packs', {
    fake,
    snapshot: PACKS_VIEW,
  });
  const enabled = () =>
    only<HTMLInputElement>(container, `[id="enabled:${ALPHA_PACK}"]`);

  await press(enabled());

  // At the settings rev StageView carries (7), not StageView's own (21).
  expect(PACKS_VIEW.rev).not.toBe(SETTINGS_REV);
  expect(patch.calls).toEqual([
    {
      baseRev: SETTINGS_REV,
      ops: [{ op: 'setPackEnabled', packId: ALPHA_PACK, value: false }],
    },
  ]);
  // Until main answers: no checkbox of the list can be changed.
  expect(listCheckboxes(container)).toHaveLength(7);
  expect(listCheckboxes(container).every(isDisabled)).toBe(true);

  await step(() => patch.answer(PATCH_APPLIED));

  expect(listCheckboxes(container).some(isDisabled)).toBe(false);
  // No new StageView yet: the checkbox is as StageView has it.
  expect(enabled().checked).toBe(true);
});

it('P2: a character’s 加入池子 sends that character’s op', async () => {
  const { container, fake } = await showPanel('#/packs', {
    snapshot: PACKS_VIEW,
  });

  await press(only(container, `[id="in-pool:${UNIT_G}"]`));

  expect(fake.calls.settings.patch.mock.calls).toEqual([
    [
      {
        baseRev: SETTINGS_REV,
        ops: [
          {
            op: 'setFixed',
            characterKey: UNIT_G,
            param: 'inPool',
            value: true,
          },
        ],
      },
    ],
  ]);
});

it('P3: 匯出… exports the pack; 移除… asks on its row, 取消 sends nothing and 移除 removes the pack', async () => {
  const { container, fake } = await showPanel('#/packs', {
    snapshot: PACKS_VIEW,
  });
  const question = `[aria-labelledby="remove-confirm:${BRAVO_PACK}"]`;

  await press(only(container, 'button[aria-label="匯出：乙包"]'));

  expect(fake.calls.packs.export.mock.calls).toEqual([[BRAVO_PACK]]);

  await press(only(container, 'button[aria-label="移除：乙包"]'));

  // The one question on the page is 乙包's, on its row.
  const asked = only(container, '.pack-remove-confirm');
  expect(asked.getAttribute('aria-labelledby')).toBe(
    `remove-confirm:${BRAVO_PACK}`,
  );
  expect(
    asked.closest('li.pack-item')?.querySelector('.pack-name')?.textContent,
  ).toBe('乙包');
  expect(domText(container)).toMatchSnapshot();

  await press(buttonNamed(only(container, question), '取消'));

  expect(container.querySelector('.pack-remove-confirm')).toBeNull();
  expect(fake.calls.packs.remove).not.toHaveBeenCalled();

  await press(only(container, 'button[aria-label="移除：乙包"]'));
  await press(buttonNamed(only(container, question), '移除'));

  expect(fake.calls.packs.remove.mock.calls).toEqual([[BRAVO_PACK]]);
  expect(container.querySelector('.pack-remove-confirm')).toBeNull();
});

it('P4: 匯入角色包… asks main to choose a file; 取代 and 取消 answer the replace question, and a refusal is shown', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { container, fake } = await showPanel('#/packs', {
    snapshot: PACKS_REFUSED_VIEW,
  });
  const area = () => only(container, 'section.pack-import');

  await press(buttonNamed(area(), '匯入角色包…'));

  expect(fake.calls.packs.choose).toHaveBeenCalledTimes(1);

  // The pack chosen has the id of an installed one: main asks.
  await fake.push(PACKS_VIEW);
  await press(buttonNamed(area(), '取代'));

  expect(fake.calls.packs.confirm.mock.calls).toEqual([[true]]);

  fake.calls.packs.confirm.mockImplementationOnce(async () => REFUSED);
  await press(buttonNamed(area(), '取消'));

  expect(fake.calls.packs.confirm.mock.calls).toEqual([[true], [false]]);
  expect(only(area(), 'p.setting-error[role="alert"]').textContent).toBe(
    '無法取消（handler-failed：the import is busy）',
  );
});

it('P5: while main exports a pack, the list says so and no pack can be exported', async () => {
  const { container } = await showPanel('#/packs', {
    snapshot: stageViewSnapshotSchema.parse({
      rev: PACKS_VIEW.rev,
      view: {
        ...PACKS_VIEW.view,
        packExport: { phase: 'saving', packId: BRAVO_PACK },
      },
    }),
  });
  const rowButtons = (action: string) =>
    Array.from(container.querySelectorAll(`button[aria-label^="${action}："]`));

  const status = only(container, 'p.pack-export-status');
  expect(status.className).toBe('pack-export-status is-progress');
  expect(status.getAttribute('role')).toBe('status');
  expect(status.textContent).toBe('匯出中…');
  expect(rowButtons('匯出').map(isDisabled)).toEqual([true, true, true]);
  // A removal is not held up by an export.
  expect(rowButtons('移除').map(isDisabled)).toEqual([false, false, false]);
});
