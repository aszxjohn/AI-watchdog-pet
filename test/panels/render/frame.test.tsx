// @vitest-environment happy-dom
/**
 * The panel's frame (retro D7): the page follows the URL fragment and the
 * side navigation marks it, and the status bar shows the app version and
 * the StageView line, or why either could not be read.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { closePanel, fakeAwp, only, showPage, showPanel } from './harness';
import { SETTINGS_VIEW } from './stage-views';

afterEach(() => {
  vi.restoreAllMocks();
});

/** Each navigation link that is marked: its `href` and how it is marked. */
function markedLinks(container: HTMLElement): string[] {
  return Array.from(
    container.querySelectorAll('nav.panel-nav a[aria-current]'),
    (link) =>
      `${link.getAttribute('href')} ${link.getAttribute('aria-current')}`,
  );
}

it('F1: the page the URL fragment names is shown and marked in the navigation', async () => {
  const { container } = await showPanel('#/settings', {
    snapshot: SETTINGS_VIEW,
  });
  const page = () => only(container, 'main.panel-page');

  expect(markedLinks(container)).toEqual(['#/settings page']);
  expect(page().getAttribute('data-page')).toBe('settings');
  expect(only(page(), 'h1').textContent).toBe('舞台設定');

  for (const [hash, id, heading] of [
    ['#/packs', 'packs', '角色包'],
    ['#/character', 'character', '角色編輯'],
    ['#/sessions', 'sessions', '管理 session'],
  ] as const) {
    await showPage(hash);

    expect(markedLinks(container)).toEqual([`${hash} page`]);
    expect(page().getAttribute('data-page')).toBe(id);
    expect(only(page(), 'h1').textContent).toBe(heading);
  }
});

it('F2: the version line shows the version, or why it could not be read', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});

  const answered = await showPanel('#/settings');

  const version = only(answered.container, '#app-version');
  expect(version.textContent).toBe('版本 9.9.9');
  expect(version.className).toBe('status-line');

  await closePanel();
  const fake = fakeAwp();
  fake.calls.app.getVersion.mockImplementation(async () => ({
    ok: false,
    error: { code: 'handler-failed', message: 'no version here' },
  }));
  const refused = await showPanel('#/settings', { fake });

  const failure = only(refused.container, '#app-version');
  expect(failure.textContent).toBe(
    '錯誤：無法取得版本（handler-failed：no version here）',
  );
  expect(failure.className).toBe('status-line is-error');
});

it('F3: StageView is subscribed to once, kept when the next one cannot be read, and unsubscribed from when the panel goes', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});

  const { container, fake } = await showPanel('#/settings', {
    snapshot: SETTINGS_VIEW,
  });
  const line = () => only(container, '#stage-view');

  expect(fake.calls.stageView.subscribe).toHaveBeenCalledTimes(1);
  expect(line().textContent).toBe('StageView rev 3｜畫布螢幕：主螢幕');
  expect(line().className).toBe('status-line');

  await fake.failStageView({ code: 'invoke-failed', message: 'main is gone' });

  expect(line().textContent).toBe(
    '錯誤：無法取得 StageView（invoke-failed：main is gone）',
  );
  expect(line().className).toBe('status-line is-error');
  // The page still shows the last StageView.
  expect(
    container.querySelectorAll('input[name="canvas-display"]'),
  ).toHaveLength(3);
  expect(only<HTMLInputElement>(container, '#timing-doneMs').value).toBe('5');
  expect(fake.unsubscribe).not.toHaveBeenCalled();

  await closePanel();

  expect(fake.unsubscribe).toHaveBeenCalledTimes(1);
  expect(fake.calls.stageView.subscribe).toHaveBeenCalledTimes(1);
});

it('F4: without the preload both status lines say so and the page stays at 讀取中…', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});

  const { container } = await showPanel('#/settings', { preload: false });

  for (const id of ['#app-version', '#stage-view']) {
    const line = only(container, id);
    expect(line.textContent).toBe('錯誤：window.awp 不存在，preload 沒有載入');
    expect(line.className).toBe('status-line is-error');
  }
  expect(only(container, 'main.panel-page p').textContent).toBe('讀取中…');
});
