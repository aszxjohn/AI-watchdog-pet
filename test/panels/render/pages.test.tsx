// @vitest-environment happy-dom
/**
 * The baseline (retro D7): what the panel draws for each page, as text
 * (domText), kept in __snapshots__/pages.test.tsx.snap. It was recorded
 * before src/panels was split, and the split must leave every line of it as
 * it is, so the snapshot file is never updated to make a test pass.
 *
 * Each case is the whole panel: the side navigation, the page and the
 * status bar.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { domText, showPage, showPanel } from './harness';
import {
  CHARACTER_PREVIEWING_VIEW,
  CHARACTER_VIEW,
  EMPTY_VIEW,
  INFERRED_SESSION_HASH,
  MISSING_UNIT_HASH,
  PACKS_REFUSED_VIEW,
  PACKS_VIEW,
  SESSIONS_LOCK_ON_VIEW,
  SESSIONS_VIEW,
  SETTINGS_VIEW,
} from './stage-views';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('舞台設定', () => {
  it('draws the displays and the timings', async () => {
    const { container } = await showPanel('#/settings', {
      snapshot: SETTINGS_VIEW,
    });

    expect(domText(container)).toMatchSnapshot();
  });
});

describe('管理 session', () => {
  it('draws the sessions and adapters, the row the URL names marked', async () => {
    const { container } = await showPanel(INFERRED_SESSION_HASH, {
      snapshot: SESSIONS_VIEW,
    });

    expect(domText(container)).toMatchSnapshot();
  });

  it('draws the sessions while 鎖定展示 is on', async () => {
    const { container } = await showPanel('#/sessions', {
      snapshot: SESSIONS_LOCK_ON_VIEW,
    });

    expect(domText(container)).toMatchSnapshot();
  });

  it('draws the page with no session and no adapter', async () => {
    const { container } = await showPanel('#/sessions', {
      snapshot: EMPTY_VIEW,
    });

    expect(domText(container)).toMatchSnapshot();
  });
});

describe('角色包', () => {
  it('draws the installed packs, the replace question and a finished export', async () => {
    const { container } = await showPanel('#/packs', { snapshot: PACKS_VIEW });

    expect(domText(container)).toMatchSnapshot();
  });

  it('draws a refused import with its problems and a failed export', async () => {
    const { container } = await showPanel('#/packs', {
      snapshot: PACKS_REFUSED_VIEW,
    });

    expect(domText(container)).toMatchSnapshot();
  });

  it('draws the page with no pack installed', async () => {
    const { container } = await showPanel('#/packs', { snapshot: EMPTY_VIEW });

    expect(domText(container)).toMatchSnapshot();
  });
});

describe('角色編輯', () => {
  it('draws the fixed parameters and every kind of pack parameter', async () => {
    const { container } = await showPanel('#/character', {
      snapshot: CHARACTER_VIEW,
    });

    expect(domText(container)).toMatchSnapshot();
  });

  it('draws the preview bar while demo mode plays the character', async () => {
    const { container } = await showPanel('#/character', {
      snapshot: CHARACTER_PREVIEWING_VIEW,
    });

    expect(domText(container)).toMatchSnapshot();
  });

  it('draws 找不到這個角色 for a character the URL names that is not there', async () => {
    const { container } = await showPanel(MISSING_UNIT_HASH, {
      snapshot: CHARACTER_VIEW,
    });

    expect(domText(container)).toMatchSnapshot();
  });

  it('draws the page with no character to edit', async () => {
    const { container } = await showPanel('#/character', {
      snapshot: EMPTY_VIEW,
    });

    expect(domText(container)).toMatchSnapshot();
  });
});

describe('before StageView arrives', () => {
  it('draws 讀取中… on each of the four pages', async () => {
    const { container } = await showPanel('#/settings');
    expect(domText(container)).toMatchSnapshot();

    for (const hash of ['#/sessions', '#/packs', '#/character']) {
      await showPage(hash);
      expect(domText(container)).toMatchSnapshot();
    }
  });
});

describe('without the preload', () => {
  it('draws the two status lines as errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const { container } = await showPanel('#/settings', { preload: false });

    expect(domText(container)).toMatchSnapshot();
  });
});
