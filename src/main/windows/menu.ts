/**
 * The app's menus (AD-14), defined here and nowhere else; character packs
 * cannot add to them.
 *
 * - The tray menu: one item per panel page (labels from
 *   src/shared/panels.ts), the 示範模式 submenu, 暫停 (顯示 while paused),
 *   a separator, then 結束.
 *   示範模式 (FR21 as changed on 2026-11-24) is built from what main/pool's
 *   demo mode shows (DemoMenuState), in three radio groups split by
 *   separators: 關閉 (checked while demo mode is off; off at every start);
 *   角色, the characters to pick from, the remembered one first (the one
 *   in use checked; while off, the remembered one), or 沒有已安裝的角色
 *   when there is none; 狀態, the 8 states in STATE_CODES order by their
 *   Chinese names (src/shared/states.ts), the one shown checked while on.
 *   Each item calls its action, which main.ts wires to main/pool's demo
 *   mode. The tray builds the menu again on each change of demo mode
 *   (tray.ts), so every check mark is what demo mode says, and on each
 *   change of 暫停, so the item says what clicking it does.
 * - The 示範角色 menu: the characters alone, popped up from the tray when
 *   demo mode asks which one to show (the remembered one is not
 *   installed).
 * - The canvas menu (Story 4.3, FR7): a right-click on a character pops up
 *   its three items on the canvas window: 這個角色的編輯頁 (the panel on
 *   that character's editing page), 管理 session (the panel on 管理
 *   session, that session's row marked), a separator, then 暫停 (顯示
 *   while paused), the same item as the tray's. 暫停 hides every character and stops
 *   the beat until 顯示 (StageView `power.paused`, wired in main.ts). A
 *   right-click on a session with no character any more (it just left)
 *   opens nothing and logs a `windows` line naming only the source.
 * - The application menu: on macOS only the app menu (關閉面板 ⌘H, 結束),
 *   Edit (copy and paste in the panel) and Window (minimize, zoom, close ⌘W,
 *   bring all to front); no View menu, so no reload or DevTools items,
 *   packaged or not. Windows and Linux get none, so the panel window has no
 *   menu bar.
 *
 * The app menu has no hide, hide others or show all: macOS hides every
 * window of the app, the canvas included, and the canvas would only come
 * back once a panel opened (Epic 1 retro R2). ⌘H closes the panel instead,
 * as ⌘W does; the canvas stays on screen.
 */
import {
  Menu,
  type BaseWindow,
  type MenuItemConstructorOptions,
} from 'electron';
import { PRODUCT_NAME } from '../../shared/constants';
import {
  type SessionKey,
  splitSessionKey,
} from '../../shared/detection-events';
import type { CharacterKey } from '../../shared/packs';
import {
  PANEL_PAGES,
  type PanelPageId,
  type PanelTarget,
} from '../../shared/panels';
import type { StageActor } from '../../shared/pool';
import { DEMO_MODE_LABEL } from '../../shared/sources';
import {
  STATE_CODES,
  STATE_DISPLAY_NAMES,
  type StateCode,
} from '../../shared/states';
import { errorCode, logEvent } from '../log/run-log';

/** Label of the quit item. */
export const QUIT_LABEL = '結束';

/** Label of the app menu item that closes the panel (⌘H). */
export const CLOSE_PANEL_LABEL = '關閉面板';

/** Label of the demo mode item that turns it off. */
export const DEMO_OFF_LABEL = '關閉';

/** Heading of the 示範模式 submenu's characters. */
export const DEMO_CHARACTERS_LABEL = '角色';

/** What the 示範模式 submenu shows when no character is installed. */
export const DEMO_NO_CHARACTER_LABEL = '沒有已安裝的角色';

/** Heading of the 示範模式 submenu's states. */
export const DEMO_STATES_LABEL = '狀態';

/** Heading of the menu that asks which character demo mode shows. */
export const DEMO_CHOOSE_LABEL = '選擇示範角色';

/** Label of the canvas menu item that opens the character's editing page. */
export const EDIT_CHARACTER_LABEL = '這個角色的編輯頁';

/** Label of the item that hides every character and stops the beat. */
export const PAUSE_LABEL = '暫停';

/** Label of the same item while they are paused: shows them again. */
export const SHOW_LABEL = '顯示';

/** One character of the 示範模式 menus. */
export interface DemoMenuCharacter {
  readonly key: CharacterKey;
  readonly label: string;
}

/** What the 示範模式 submenu shows: main/pool's demo mode's view. */
export interface DemoMenuState {
  readonly on: boolean;
  /** The state shown; null while off. */
  readonly state: StateCode | null;
  /** The character checked: in use while on, the remembered one while off. */
  readonly character: CharacterKey | null;
  /** The characters listed, in order. */
  readonly characters: readonly DemoMenuCharacter[];
}

/** Demo mode while off, with nothing to list: the menu before any is known. */
export const DEMO_MENU_OFF: DemoMenuState = Object.freeze({
  on: false,
  state: null,
  character: null,
  characters: Object.freeze([]),
});

/** What the 示範模式 submenu does. */
export interface DemoMenuActions {
  /** Shows `key`, turning demo mode on. */
  pickDemoCharacter(key: CharacterKey): void;
  /** Shows `state`, turning demo mode on. */
  pickDemoState(state: StateCode): void;
  /** Turns demo mode off. */
  stopDemo(): void;
}

/** What 暫停／顯示 does. */
export interface PauseMenuActions {
  /**
   * True hides every character and stops the beat (暫停); false shows them
   * again (顯示).
   */
  setPaused(paused: boolean): void;
}

export interface TrayMenuActions extends DemoMenuActions, PauseMenuActions {
  /** Opens the panel on `page` (or switches the open panel to it). */
  openPage(page: PanelPageId): void;
  /** Quits the app. */
  quit(): void;
}

/** What the canvas menu does. */
export interface CanvasMenuActions extends PauseMenuActions {
  /** Opens the panel on `target` (or switches the open panel to it). */
  openTarget(target: PanelTarget): void;
}

/** The character a canvas menu is for: the actor right-clicked. */
export type CanvasMenuActor = Pick<StageActor, 'sessionKey' | 'characterKey'>;

/** The label of the panel page `id`, from src/shared/panels.ts. */
function pageLabel(id: PanelPageId): string {
  return PANEL_PAGES.find((page) => page.id === id)?.label ?? id;
}

/**
 * 暫停, or 顯示 while `paused`: clicking it asks for the other. Both menus
 * have it, with the id `pause`.
 */
function pauseItem(
  actions: PauseMenuActions,
  paused: boolean,
): MenuItemConstructorOptions {
  return {
    id: 'pause',
    label: paused ? SHOW_LABEL : PAUSE_LABEL,
    click: () => {
      actions.setPaused(!paused);
    },
  };
}

/**
 * The id of the tray's 示範模式 item for `state`, null being 關閉:
 * `demo-off`, `demo-<state>`.
 */
export function demoItemId(state: StateCode | null): string {
  return state === null ? 'demo-off' : `demo-${state}`;
}

/** The id of the 示範模式 item for character `key`: `demo-character-<key>`. */
export function demoCharacterItemId(key: CharacterKey): string {
  return `demo-character-${key}`;
}

function demoSubmenu(
  actions: DemoMenuActions,
  demo: DemoMenuState,
): MenuItemConstructorOptions[] {
  const characters: MenuItemConstructorOptions[] =
    demo.characters.length === 0
      ? [
          {
            id: 'demo-no-character',
            label: DEMO_NO_CHARACTER_LABEL,
            enabled: false,
          },
        ]
      : demo.characters.map(
          ({ key, label }): MenuItemConstructorOptions => ({
            id: demoCharacterItemId(key),
            type: 'radio',
            label,
            checked: key === demo.character,
            click: () => {
              actions.pickDemoCharacter(key);
            },
          }),
        );
  return [
    {
      id: demoItemId(null),
      type: 'radio',
      label: DEMO_OFF_LABEL,
      checked: !demo.on,
      click: () => {
        actions.stopDemo();
      },
    },
    { type: 'separator' },
    { id: 'demo-characters', label: DEMO_CHARACTERS_LABEL, enabled: false },
    ...characters,
    { type: 'separator' },
    { id: 'demo-states', label: DEMO_STATES_LABEL, enabled: false },
    ...STATE_CODES.map(
      (state): MenuItemConstructorOptions => ({
        id: demoItemId(state),
        type: 'radio',
        label: STATE_DISPLAY_NAMES[state],
        checked: demo.on && state === demo.state,
        click: () => {
          actions.pickDemoState(state);
        },
      }),
    ),
  ];
}

/**
 * The menu that asks which character demo mode shows: a heading, then
 * `characters` in order; picking one calls `pick` with it.
 */
export function demoCharacterMenuTemplate(
  characters: readonly DemoMenuCharacter[],
  pick: (key: CharacterKey) => void,
): MenuItemConstructorOptions[] {
  return [
    { id: 'demo-choose', label: DEMO_CHOOSE_LABEL, enabled: false },
    { type: 'separator' },
    ...characters.map(
      ({ key, label }): MenuItemConstructorOptions => ({
        id: demoCharacterItemId(key),
        label,
        click: () => {
          pick(key);
        },
      }),
    ),
  ];
}

/**
 * The canvas menu of `actor` (Story 4.3): 這個角色的編輯頁, 管理 session, a
 * separator and 暫停 (顯示 while `paused`). The first two open the panel on
 * the actor's character's editing page and on 管理 session with its
 * session's row marked.
 */
export function canvasMenuTemplate(
  actor: CanvasMenuActor,
  actions: CanvasMenuActions,
  paused = false,
): MenuItemConstructorOptions[] {
  return [
    {
      id: 'edit-character',
      label: EDIT_CHARACTER_LABEL,
      click: () => {
        actions.openTarget({
          page: 'character',
          character: actor.characterKey,
        });
      },
    },
    {
      id: 'show-session',
      label: pageLabel('sessions'),
      click: () => {
        actions.openTarget({ page: 'sessions', session: actor.sessionKey });
      },
    },
    { type: 'separator' },
    pauseItem(actions, paused),
  ];
}

export interface CanvasMenuOptions {
  /** StageView's actors now: the one at the session right-clicked. */
  readonly actors: readonly CanvasMenuActor[];
  /** Whether the characters are paused now (StageView `power.paused`). */
  readonly paused: boolean;
  readonly actions: CanvasMenuActions;
}

/**
 * A right-click on the canvas at `sessionKey`, on `canvas` (its window):
 * pops the canvas menu of that session's actor up on `canvas` and returns
 * true. When no actor has that session any more (it just left), or the
 * menu cannot be shown, it opens none, logs a `windows` line (with the
 * session's source only, or the error's code) and returns false.
 */
export function openCanvasMenu(
  sessionKey: SessionKey,
  canvas: BaseWindow,
  { actors, paused, actions }: CanvasMenuOptions,
): boolean {
  const actor = actors.find((entry) => entry.sessionKey === sessionKey);
  if (actor === undefined) {
    logEvent(
      'windows',
      `canvas right-click on a session with no character now (source ${splitSessionKey(sessionKey).source}); no menu`,
    );
    return false;
  }
  try {
    const menu = Menu.buildFromTemplate(
      canvasMenuTemplate(actor, actions, paused),
    );
    menu.popup({ window: canvas });
    return true;
  } catch (error) {
    logEvent(
      'windows',
      `the canvas menu could not be shown (${errorCode(error)})`,
      'error',
    );
    return false;
  }
}

/**
 * The tray menu: the panel pages, 示範模式 showing `demo`, 暫停 (顯示 while
 * `paused`), a separator and 結束.
 */
export function trayMenuTemplate(
  actions: TrayMenuActions,
  demo: DemoMenuState,
  paused = false,
): MenuItemConstructorOptions[] {
  return [
    ...PANEL_PAGES.map(
      (page): MenuItemConstructorOptions => ({
        id: `open-${page.id}`,
        label: page.label,
        click: () => {
          actions.openPage(page.id);
        },
      }),
    ),
    {
      id: 'demo',
      label: DEMO_MODE_LABEL,
      submenu: demoSubmenu(actions, demo),
    },
    pauseItem(actions, paused),
    { type: 'separator' },
    {
      id: 'quit',
      label: QUIT_LABEL,
      click: () => {
        actions.quit();
      },
    },
  ];
}

export function buildTrayMenu(
  actions: TrayMenuActions,
  demo: DemoMenuState,
  paused = false,
): Menu {
  return Menu.buildFromTemplate(trayMenuTemplate(actions, demo, paused));
}

export interface ApplicationMenuActions {
  /** Closes the panel, as ⌘W does; nothing when no panel is open. */
  closePanel(): void;
}

/** The application menu template for `platform`; null means no menu. */
export function applicationMenuTemplate(
  platform: NodeJS.Platform,
  actions: ApplicationMenuActions,
): MenuItemConstructorOptions[] | null {
  if (platform !== 'darwin') {
    return null;
  }
  return [
    {
      label: PRODUCT_NAME,
      submenu: [
        {
          id: 'close-panel',
          label: CLOSE_PANEL_LABEL,
          accelerator: 'Command+H',
          click: () => {
            actions.closePanel();
          },
        },
        { type: 'separator' },
        { role: 'quit', label: QUIT_LABEL },
      ],
    },
    { role: 'editMenu' },
    {
      // Spelled out: macOS's windowMenu role has no close item, and without
      // a File menu ⌘W would not close the panel.
      role: 'window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { role: 'close' },
        { type: 'separator' },
        { role: 'front' },
      ],
    },
  ];
}

/** The menu for `Menu.setApplicationMenu`; null on Windows and Linux. */
export function buildApplicationMenu(
  platform: NodeJS.Platform,
  actions: ApplicationMenuActions,
): Menu | null {
  const template = applicationMenuTemplate(platform, actions);
  return template === null ? null : Menu.buildFromTemplate(template);
}
