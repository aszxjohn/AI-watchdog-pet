/**
 * The 角色編輯 page (Story 5.1, and its 角色包參數 of Story 5.2), in real
 * Electron: the production build (`.vite/`, from scripts/e2e-build.mjs)
 * launched by Playwright's `_electron` with a temporary HOME and userData,
 * the probe pack (the contract test pack under the probe's id, with its own
 * entry: the canvas draws its actor) handed over as a launch argument and
 * imported once ready. It covers what only the wiring in the panel's
 * .tsx files does: 儲存 reaching main/settings (the fixed parameters,
 * then the pack's: a checkbox, a slider, a drop-down and asset radio
 * buttons whose thumbnails load from `pack://`, and a pack parameter's
 * 還原預設), a URL change held back while the page has unsaved changes
 * (留下 puts the URL back, 放棄 goes), and 在畫面上預覽 (Story 5.3): demo
 * mode playing the character, an unsaved 大小 reaching StageView's
 * `demo.preview` and an unsaved 名牌與標記 the canvas (the overlay's
 * `drawnBadges`) while the saved values stay, 放棄修改 bringing the canvas
 * back to them, and 結束預覽.
 *
 * The URL fragment is set from the page, as the navigation links and the
 * tray menu do. Panel controls get a dispatched click (see crash.spec.ts:
 * the stage window lies over the panel); the slider gets a key press.
 * Results are read from the panels' StageView and the page. One launch for
 * the whole file (serial); nothing connects anywhere but the app itself.
 */
import {
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page,
} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {
  BADGES_LABEL,
  DISCARD_LABEL,
  LEAVE_DISCARD_LABEL,
  LEAVE_QUESTION,
  LEAVE_STAY_LABEL,
  PACK_PARAMS_HEADING,
  PREVIEW_LABEL,
  PREVIEWING_TEXT,
  RESET_LABEL,
  SCALE_LABEL,
  STOP_PREVIEW_LABEL,
  WANDER_ACTIVITY_LABEL,
  WANDER_ACTIVITY_TEXTS,
  WANDER_AREA_NAMES,
  WANDER_AREAS_LABEL,
  WANDER_ENABLED_LABEL,
  WANDER_SPEED_LABEL,
  WANDER_SPEED_TEXTS,
} from '../../src/panels/character-edit';
import { SAVE_LABEL } from '../../src/panels/timing-fields';
import { characterKey, packFileUrl } from '../../src/shared/packs';
import { characterPageHash, panelPageHash } from '../../src/shared/panels';
import { contractPackFiles } from '../helpers/awpet';
import {
  closeStage,
  LAUNCH_TIMEOUT_MS,
  launchStage,
  makeDirs,
  PROBE_PACK_ID,
  readOverlayData,
  readStageView,
  removeDirs,
  WINDOW_TIMEOUT_MS,
  windowAt,
  writeProbePack,
  type E2eDirs,
} from './helpers';

/** The contract pack's first character, under the probe's pack id. */
const KEY = characterKey(PROBE_PACK_ID, 'probe-one');

/** How long the import of the launch argument may take. */
const INSTALL_TIMEOUT_MS = 30_000;

/** How long the canvas may take to draw a change (stage.spec.ts's too). */
const DRAWN_TIMEOUT_MS = 20_000;

test.describe.configure({ mode: 'serial' });

let dirs: E2eDirs;
let app: ElectronApplication;
let panels: Page;

/** Presses `button` once it is enabled, with a dispatched click. */
async function press(button: Locator): Promise<void> {
  await expect(button).toBeEnabled();
  await button.dispatchEvent('click');
}

/** Sets the panel's URL fragment, as a navigation link or the tray menu does. */
async function goTo(hash: string): Promise<void> {
  await panels.evaluate((next) => {
    (globalThis as unknown as { location: { hash: string } }).location.hash =
      next;
  }, hash);
}

function currentHash(): Promise<string> {
  return panels.evaluate(
    () =>
      (globalThis as unknown as { location: { hash: string } }).location.hash,
  );
}

/** The page the panel shows (App.tsx's `data-page`). */
function shownPage(): Locator {
  return panels.locator('main.panel-page');
}

/** The question about unsaved changes. */
function leaveQuestion(): Locator {
  return panels.getByRole('group', { name: LEAVE_QUESTION });
}

test.beforeAll(async () => {
  test.setTimeout(
    LAUNCH_TIMEOUT_MS + WINDOW_TIMEOUT_MS + INSTALL_TIMEOUT_MS + 30_000,
  );
  dirs = makeDirs();
  const awpet = await writeProbePack(
    dirs.root,
    // The contract pack's entry, which draws: 在畫面上預覽 reads the canvas.
    String(contractPackFiles().get('entry.js')),
  );
  app = await launchStage(dirs, awpet);
  panels = await windowAt(app, 'app://panels/');
  await expect
    .poll(
      async () => Object.keys((await readStageView(panels)).view.characters),
      { timeout: INSTALL_TIMEOUT_MS },
    )
    .toContain(KEY);
});

// The run log goes with the test results (CI uploads them when a test
// fails) before the temporary folders are removed.
test.afterAll(async () => {
  if (app !== undefined) {
    await closeStage(app);
  }
  if (dirs !== undefined) {
    if (fs.existsSync(dirs.logs)) {
      fs.cpSync(
        dirs.logs,
        path.join(test.info().project.outputDir, 'character-edit-run-log'),
        { recursive: true },
      );
    }
    removeDirs(dirs);
  }
});

test('改遊走後儲存（含名牌與標記）: turning 名牌與標記 and 是否遊走 off, 偏好區域 左上 on, 活動量 高 and 速度 快, then 儲存, makes StageView’s badges and wander those values, each from the user', async () => {
  await goTo(characterPageHash(KEY));
  await expect(shownPage()).toHaveAttribute('data-page', 'character');

  const badges = panels.getByRole('checkbox', { name: BADGES_LABEL });
  await expect(badges).toBeChecked();
  await press(badges);
  await expect(badges).not.toBeChecked();
  const wander = panels.getByRole('checkbox', { name: WANDER_ENABLED_LABEL });
  await expect(wander).toBeChecked();
  await press(wander);
  await expect(wander).not.toBeChecked();
  const topLeft = panels.getByRole('button', {
    name: `${WANDER_AREAS_LABEL}：${WANDER_AREA_NAMES[0]}`,
  });
  await expect(topLeft).toHaveAttribute('aria-pressed', 'false');
  await press(topLeft);
  await expect(topLeft).toHaveAttribute('aria-pressed', 'true');
  const high = panels.getByRole('radio', {
    name: `${WANDER_ACTIVITY_LABEL}：${WANDER_ACTIVITY_TEXTS.high}`,
  });
  await press(high);
  await expect(high).toBeChecked();
  const fast = panels.getByRole('radio', {
    name: `${WANDER_SPEED_LABEL}：${WANDER_SPEED_TEXTS.fast}`,
  });
  await press(fast);
  await expect(fast).toBeChecked();
  await press(panels.getByRole('button', { name: SAVE_LABEL, exact: true }));

  await expect
    .poll(async () => {
      const character = (await readStageView(panels)).view.characters[KEY];
      return {
        badges: character?.fixed.badges,
        source: character?.fixedSources?.badges,
        wander: character?.fixed.wander,
        wanderSources: character?.fixedSources?.wander,
      };
    })
    .toStrictEqual({
      badges: false,
      source: 'user',
      wander: {
        enabled: false,
        areas: [0, 6, 7, 8],
        activity: 'high',
        speed: 'fast',
      },
      wanderSources: {
        enabled: 'user',
        areas: 'user',
        activity: 'user',
        speed: 'user',
      },
    });
});

test('有草稿時離開: with 大小 changed, a fragment for 角色包 is held back and asked about; 留下 puts the URL back on the character', async () => {
  const slider = panels.getByRole('slider', { name: SCALE_LABEL });
  await expect(slider).toHaveAttribute('aria-valuetext', '100%');
  await slider.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', '110%');

  await goTo(panelPageHash('packs'));

  await expect(leaveQuestion()).toBeVisible();
  await expect(shownPage()).toHaveAttribute('data-page', 'character');
  await press(leaveQuestion().getByRole('button', { name: LEAVE_STAY_LABEL }));
  await expect.poll(currentHash).toBe(characterPageHash(KEY));
  await expect(leaveQuestion()).toHaveCount(0);
  await expect(shownPage()).toHaveAttribute('data-page', 'character');
  await expect(slider).toHaveAttribute('aria-valuetext', '110%');
});

test('有草稿時離開: asked again, 放棄 drops the change and shows 角色包', async () => {
  await goTo(panelPageHash('packs'));

  await expect(leaveQuestion()).toBeVisible();
  await press(
    leaveQuestion().getByRole('button', { name: LEAVE_DISCARD_LABEL }),
  );
  await expect(shownPage()).toHaveAttribute('data-page', 'packs');
  await expect(leaveQuestion()).toHaveCount(0);
  expect((await readStageView(panels)).view.characters[KEY]?.fixed.scale).toBe(
    1,
  );
});

test('改包參數後儲存: 角色包參數 shows 外觀’s two options with their images; turning 發光 off, 上下擺動 to 4 and 外觀 to probe-one-dots, then 儲存, makes StageView’s params those values, each from the user; 還原預設 on 上下擺動 and 儲存 bring it back to the pack’s 2', async () => {
  await goTo(characterPageHash(KEY));
  await expect(shownPage()).toHaveAttribute('data-page', 'character');
  await expect(
    panels.getByRole('group', { name: PACK_PARAMS_HEADING }),
  ).toBeVisible();

  // Each option's thumbnail is the pack's image, loaded through pack:// (the
  // panels' CSP lets it in).
  for (const file of ['img/probe-one-plain.png', 'img/probe-one-dots.png']) {
    const image = panels.locator(
      `img[src="${packFileUrl(PROBE_PACK_ID, '1.0.0', file)}"]`,
    );
    await expect(image).toHaveCount(1);
    await expect
      .poll(() =>
        image.evaluate(
          (element) =>
            (element as unknown as { naturalWidth: number }).naturalWidth,
        ),
      )
      .toBeGreaterThan(0);
  }

  const glow = panels.getByRole('checkbox', { name: '發光' });
  await expect(glow).toBeChecked();
  await press(glow);
  await expect(glow).not.toBeChecked();
  // 0 to 8 in steps of 0.5, from 2: four steps up.
  const bob = panels.getByRole('slider', { name: '上下擺動' });
  await expect(bob).toHaveAttribute('aria-valuetext', '2');
  for (let step = 0; step < 4; step += 1) {
    await bob.press('ArrowRight');
  }
  await expect(bob).toHaveAttribute('aria-valuetext', '4');
  const dots = panels.getByRole('radio', { name: 'probe-one-dots' });
  await expect(dots).not.toBeChecked();
  await press(dots);
  await expect(dots).toBeChecked();
  await press(panels.getByRole('button', { name: SAVE_LABEL, exact: true }));

  await expect
    .poll(async () => {
      const character = (await readStageView(panels)).view.characters[KEY];
      return {
        params: character?.params,
        sources: character?.paramSources,
      };
    })
    .toStrictEqual({
      params: { glow: false, bob: 4, skin: 'probe-one-dots' },
      sources: { glow: 'user', bob: 'user', skin: 'user' },
    });
  // Saved: the fields show StageView's values, which can now be reset.
  await expect(glow).not.toBeChecked();
  await expect(bob).toHaveAttribute('aria-valuetext', '4');
  await expect(dots).toBeChecked();

  // 還原預設 on 上下擺動 shows the declared default, then 儲存 removes the
  // user's value: it comes from the pack again.
  const resetBob = panels.getByRole('button', {
    name: new RegExp(`${RESET_LABEL}：.*上下擺動`),
  });
  await press(resetBob);
  await expect(bob).toHaveAttribute('aria-valuetext', '2');
  await expect(resetBob).toBeDisabled();
  await press(panels.getByRole('button', { name: SAVE_LABEL, exact: true }));

  await expect
    .poll(async () => {
      const { view } = await readStageView(panels);
      const character = view.characters[KEY];
      const overrides = Object.hasOwn(view.settings.values.paramOverrides, KEY)
        ? view.settings.values.paramOverrides[KEY]
        : {};
      return {
        bob: character?.params.bob,
        source: character?.paramSources?.bob,
        bobKept: Object.hasOwn(overrides ?? {}, 'bob'),
      };
    })
    .toStrictEqual({ bob: 2, source: 'pack', bobKept: false });
  await expect(bob).toHaveAttribute('aria-valuetext', '2');
});

test('改包參數後儲存（下拉）: 心情 set to busy on probe-two, then 儲存, makes StageView’s mood busy, from the user', async () => {
  const two = characterKey(PROBE_PACK_ID, 'probe-two');
  await goTo(characterPageHash(two));
  await expect(shownPage()).toHaveAttribute('data-page', 'character');
  await expect(leaveQuestion()).toHaveCount(0);

  const mood = panels.getByRole('combobox', { name: /心情/ });
  await expect(mood).toHaveValue('calm');
  await mood.selectOption('busy');
  await expect(mood).toHaveValue('busy');
  await press(panels.getByRole('button', { name: SAVE_LABEL, exact: true }));

  await expect
    .poll(async () => {
      const character = (await readStageView(panels)).view.characters[two];
      return {
        mood: character?.params.mood,
        source: character?.paramSources?.mood,
      };
    })
    .toStrictEqual({ mood: 'busy', source: 'user' });
});

test('在畫面上預覽: 在畫面上預覽 plays the character with demo mode; 大小 moved to 110% shows in StageView’s demo.preview and 名牌與標記 turned on on the canvas at once, while `characters` and the settings stay as saved; 放棄修改 brings the canvas back to the saved values; 結束預覽 turns demo mode off', async () => {
  await goTo(characterPageHash(KEY));
  await expect(shownPage()).toHaveAttribute('data-page', 'character');
  await expect(leaveQuestion()).toHaveCount(0);
  expect((await readStageView(panels)).view.demo?.on).toBe(false);

  await press(panels.getByRole('button', { name: PREVIEW_LABEL }));
  await expect
    .poll(async () => {
      const { demo } = (await readStageView(panels)).view;
      return { on: demo?.on, character: demo?.character, state: demo?.state };
    })
    .toStrictEqual({ on: true, character: KEY, state: 'idle' });
  const previewing = panels.getByText(PREVIEWING_TEXT, { exact: true });
  await expect(previewing).toBeVisible();
  // Read after the pick, which remembers the character (settings rev + 1).
  const playing = (await readStageView(panels)).view;
  expect(playing.characters[KEY]?.fixed.scale).toBe(1);

  const slider = panels.getByRole('slider', { name: SCALE_LABEL });
  await expect(slider).toHaveAttribute('aria-valuetext', '100%');
  await slider.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', '110%');
  await expect
    .poll(async () => {
      const { view } = await readStageView(panels);
      return {
        preview: view.demo?.preview?.fixed.scale,
        saved: view.characters[KEY]?.fixed.scale,
        rev: view.settings.rev,
      };
    })
    .toStrictEqual({ preview: 1.1, saved: 1, rev: playing.settings.rev });

  // The canvas draws the draft: 名牌與標記, saved off by the first test,
  // turned on unsaved shows the preview actor's name tag at once.
  const overlay = await windowAt(app, 'app://overlay/');
  /** What the canvas draws, and the saved 名牌與標記 and preview. */
  const drawnNow = async () => {
    const data = await readOverlayData(overlay);
    const { view } = await readStageView(panels);
    return {
      actors: data.drawnActors,
      badges: data.drawnBadges,
      saved: view.characters[KEY]?.fixed.badges,
      preview: view.demo?.preview?.fixed.badges ?? null,
    };
  };
  await expect
    .poll(drawnNow, { timeout: DRAWN_TIMEOUT_MS })
    .toStrictEqual({ actors: '1', badges: '0', saved: false, preview: false });
  const badges = panels.getByRole('checkbox', { name: BADGES_LABEL });
  await expect(badges).not.toBeChecked();
  await press(badges);
  await expect(badges).toBeChecked();
  await expect
    .poll(drawnNow, { timeout: DRAWN_TIMEOUT_MS })
    .toStrictEqual({ actors: '1', badges: '1', saved: false, preview: true });

  // 放棄修改: the preview goes, the canvas draws the saved values again.
  const discard = panels.getByRole('button', {
    name: DISCARD_LABEL,
    exact: true,
  });
  await press(discard);
  await expect
    .poll(drawnNow, { timeout: DRAWN_TIMEOUT_MS })
    .toStrictEqual({ actors: '1', badges: '0', saved: false, preview: null });
  await expect(slider).toHaveAttribute('aria-valuetext', '100%');

  await press(panels.getByRole('button', { name: STOP_PREVIEW_LABEL }));
  await expect
    .poll(async () => (await readStageView(panels)).view.demo)
    .toStrictEqual({ on: false, state: null, character: null, preview: null });
  await expect(
    panels.getByRole('button', { name: STOP_PREVIEW_LABEL }),
  ).toHaveCount(0);
  await expect(
    panels.getByRole('button', { name: PREVIEW_LABEL }),
  ).toBeEnabled();
});
