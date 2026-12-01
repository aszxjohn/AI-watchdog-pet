import { type CharacterKey, characterKeySchema } from './packs';
import { z } from './zod-setup';

/**
 * The panel pages (FR7, AD-14). The tray menu (main/windows/menu.ts) and the
 * panel's side navigation (src/panels) both list pages from here, so the
 * English ids and the Chinese labels are defined once. Code compares ids;
 * labels are for display only.
 */

/**
 * Page ids, in menu and navigation order. `character` is the character
 * editing page (Story 5.1), last.
 */
export const PANEL_PAGE_IDS = [
  'sessions',
  'packs',
  'settings',
  'character',
] as const;

export const panelPageIdSchema = z.enum(PANEL_PAGE_IDS);

export type PanelPageId = z.infer<typeof panelPageIdSchema>;

export interface PanelPage {
  readonly id: PanelPageId;
  /** Chinese display name, shown in the tray menu and the panel. */
  readonly label: string;
}

const PANEL_PAGE_LABELS: Readonly<Record<PanelPageId, string>> = Object.freeze({
  sessions: '管理 session',
  packs: '角色包',
  settings: '舞台設定',
  character: '角色編輯',
});

/** Every page with its label, in PANEL_PAGE_IDS order. */
export const PANEL_PAGES: readonly PanelPage[] = Object.freeze(
  PANEL_PAGE_IDS.map((id) =>
    Object.freeze({ id, label: PANEL_PAGE_LABELS[id] }),
  ),
);

/** The page a second launch, macOS `activate` or an unknown hash opens. */
export const MAIN_PANEL_PAGE: PanelPageId = 'sessions';

/**
 * The URL fragment that selects `page` in the panel window: `#/<id>`. Main
 * builds load URLs with it and the panel's navigation links use it.
 */
export function panelPageHash(page: PanelPageId): string {
  return `#/${page}`;
}

/**
 * The page a URL fragment selects (`#/packs` -> `packs`), or undefined when
 * the fragment is not `#/<page id>`. A character editing page's fragment
 * (characterPageHash) is not one: panelTargetFromHash reads those.
 */
export function panelPageFromHash(hash: string): PanelPageId | undefined {
  if (!hash.startsWith('#/')) {
    return undefined;
  }
  const parsed = panelPageIdSchema.safeParse(hash.slice(2));
  return parsed.success ? parsed.data : undefined;
}

/** The page whose fragment may also name a character (Story 5.1). */
const CHARACTER_PAGE: PanelPageId = 'character';

/** What `#/character/` is followed by in characterPageHash's fragments. */
const CHARACTER_PAGE_PREFIX = `${panelPageHash(CHARACTER_PAGE)}/`;

/**
 * The URL fragment that opens the character editing page on the character
 * `key` (`#/character/<packId>/<characterId>`): the 角色包 page's 編輯…
 * links use it. `#/character` alone (panelPageHash) opens it on the first
 * character.
 */
export function characterPageHash(key: CharacterKey): string {
  return `${CHARACTER_PAGE_PREFIX}${key}`;
}

/** What a URL fragment selects: a page and, on the editing page, a character. */
export interface PanelTarget {
  readonly page: PanelPageId;
  /** Only on the `character` page, and only when the fragment names one. */
  readonly character?: CharacterKey;
}

/**
 * What a URL fragment selects: `{ page }` for `#/<page id>` (as
 * panelPageFromHash reads it), `{ page: 'character', character }` for
 * `#/character/<packId>/<characterId>` with a valid character key
 * (characterKeySchema), whether or not that character is installed; or
 * undefined for any other fragment (a malformed key included). The answer
 * is frozen.
 */
export function panelTargetFromHash(hash: string): PanelTarget | undefined {
  const page = panelPageFromHash(hash);
  if (page !== undefined) {
    return Object.freeze({ page });
  }
  if (!hash.startsWith(CHARACTER_PAGE_PREFIX)) {
    return undefined;
  }
  const parsed = characterKeySchema.safeParse(
    hash.slice(CHARACTER_PAGE_PREFIX.length),
  );
  return parsed.success
    ? Object.freeze({ page: CHARACTER_PAGE, character: parsed.data })
    : undefined;
}
