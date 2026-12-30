// @vitest-environment happy-dom
/**
 * 管理 session (retro D7): what each row's button and checkbox and the
 * toolbar send, the question 全部釋放 asks first, and the row the URL
 * fragment names.
 */
import { afterEach, expect, it, vi } from 'vitest';
import type { SessionKey } from '../../../src/shared/detection-events';
import type { IpcResult } from '../../../src/shared/ipc';
import { manualCall } from '../../helpers/manual-patch';
import {
  buttonNamed,
  domText,
  fakeAwp,
  only,
  press,
  showPanel,
  step,
} from './harness';
import {
  BARE_SESSION,
  INFERRED_SESSION,
  INFERRED_SESSION_HASH,
  LOCKED_SESSION,
  PLAIN_SESSION,
  RELEASED_SESSION,
  SESSIONS_LOCK_ON_VIEW,
  SESSIONS_VIEW,
} from './stage-views';

afterEach(() => {
  vi.restoreAllMocks();
});

const REFUSED = {
  ok: false,
  error: { code: 'handler-failed', message: 'the pool is busy' },
} as const satisfies IpcResult<never>;

/** 全部釋放's question: its text and its two buttons. */
const RELEASE_ALL_QUESTION = '[aria-labelledby="release-all-confirm"]';

it('M1: a row’s 釋放 releases that session, and a refusal is shown', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const fake = fakeAwp();
  const released = manualCall<SessionKey, IpcResult<null>>();
  fake.calls.pool.setReleased.mockImplementation(released.call);
  const { container } = await showPanel('#/sessions', {
    fake,
    snapshot: SESSIONS_VIEW,
  });
  const release = () =>
    only<HTMLButtonElement>(container, 'button[aria-label="釋放 專案甲"]');

  await press(release());

  expect(fake.calls.pool.setReleased.mock.calls).toEqual([
    [PLAIN_SESSION, true],
  ]);
  // Until main answers.
  expect(release().disabled).toBe(true);

  await step(() => released.answer(REFUSED));

  expect(release().disabled).toBe(false);
  expect(only(container, 'section.sessions p[role="alert"]').textContent).toBe(
    '無法釋放 session（handler-failed：the pool is busy）',
  );
});

it('M2: a row’s 鎖定 checkbox locks that session', async () => {
  const { container, fake } = await showPanel('#/sessions', {
    snapshot: SESSIONS_VIEW,
  });
  const lock = () =>
    only<HTMLInputElement>(container, 'input[aria-label="鎖定 專案甲"]');

  await press(lock());

  expect(fake.calls.pool.setLocked.mock.calls).toEqual([[PLAIN_SESSION, true]]);
  // Ticked only once StageView says it is locked.
  expect(lock().checked).toBe(false);
});

it('M3: 全部釋放 asks first; 取消 sends nothing, and 全部釋放 on the question releases every session shown', async () => {
  const { container, fake } = await showPanel('#/sessions', {
    snapshot: SESSIONS_VIEW,
  });

  await press(buttonNamed(container, '全部釋放（4）'));

  expect(only(container, '#release-all-confirm').textContent).toBe(
    '把 4 個 session 的角色全部收起來？',
  );
  expect(domText(container)).toMatchSnapshot();

  await press(buttonNamed(only(container, RELEASE_ALL_QUESTION), '取消'));

  expect(container.querySelector(RELEASE_ALL_QUESTION)).toBeNull();
  expect(fake.calls.pool.setReleasedMany).not.toHaveBeenCalled();

  await press(buttonNamed(container, '全部釋放（4）'));
  await press(buttonNamed(only(container, RELEASE_ALL_QUESTION), '全部釋放'));

  // The sessions not released, in page order.
  expect(fake.calls.pool.setReleasedMany.mock.calls).toEqual([
    [[PLAIN_SESSION, LOCKED_SESSION, INFERRED_SESSION, BARE_SESSION], true],
  ]);
  expect(container.querySelector(RELEASE_ALL_QUESTION)).toBeNull();
});

it('M4: 全部顯示 shows every released session again, and the 鎖定展示 switch turns it on', async () => {
  const { container, fake } = await showPanel('#/sessions', {
    snapshot: SESSIONS_VIEW,
  });

  await press(buttonNamed(container, '全部顯示（1）'));

  expect(fake.calls.pool.setReleasedMany.mock.calls).toEqual([
    [[RELEASED_SESSION], false],
  ]);

  await press(only(container, 'label.session-lock-on input'));

  expect(fake.calls.pool.setLockOn.mock.calls).toEqual([[true]]);
});

it('M5: the session the URL names is marked, and scrolled to once', async () => {
  const scrolled = vi
    .spyOn(Element.prototype, 'scrollIntoView')
    .mockImplementation(() => {});

  const { container, fake } = await showPanel(INFERRED_SESSION_HASH, {
    snapshot: SESSIONS_VIEW,
  });

  const row = only(container, 'tbody tr[aria-current="true"]');
  expect(row.className).toBe('is-selected');
  expect(only(row, 'button').getAttribute('aria-label')).toBe(
    '釋放 0199a3c2-7f1e',
  );
  expect(scrolled.mock.contexts).toHaveLength(1);
  expect(scrolled.mock.contexts[0]).toBe(row);

  await fake.push(SESSIONS_LOCK_ON_VIEW);

  expect(only(container, 'tbody tr[aria-current="true"]')).toBe(row);
  expect(scrolled).toHaveBeenCalledTimes(1);
});
