import { type SessionKey, sessionKeySchema } from './detection-events';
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
 * builds load URLs with it (through panelTargetHash) and the panel's
 * navigation links use it.
 */
export function panelPageHash(page: PanelPageId): string {
  return `#/${page}`;
}

/**
 * The page a URL fragment selects (`#/packs` -> `packs`), or undefined when
 * the fragment is not `#/<page id>`. A character editing page's fragment
 * (characterPageHash) and 管理 session's naming a session (sessionPageHash)
 * are not: panelTargetFromHash reads those.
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

/** The page whose fragment may also name a session (Story 4.3). */
const SESSIONS_PAGE: PanelPageId = 'sessions';

/** What `#/sessions/` is followed by in sessionPageHash's fragments. */
const SESSIONS_PAGE_PREFIX = `${panelPageHash(SESSIONS_PAGE)}/`;

/**
 * The URL fragment that opens 管理 session with the session `key`'s row
 * marked (`#/sessions/<encodeURIComponent(key)>`): a character's 管理
 * session menu item uses it. A key may hold any character but a control
 * character, hence the encoding.
 */
export function sessionPageHash(key: SessionKey): string {
  return `${SESSIONS_PAGE_PREFIX}${encodeURIComponent(key)}`;
}

/**
 * What a URL fragment selects: a page and, on the editing page, a
 * character, or, on 管理 session, a session.
 */
export interface PanelTarget {
  readonly page: PanelPageId;
  /** Only on the `character` page, and only when the fragment names one. */
  readonly character?: CharacterKey;
  /** Only on the `sessions` page, and only when the fragment names one. */
  readonly session?: SessionKey;
}

/**
 * The URL fragment that selects `target`: characterPageHash on the
 * `character` page with a character, sessionPageHash on the `sessions` page
 * with a session, else panelPageHash (a character or session on any other
 * page is left out). panelTargetFromHash reads it back.
 */
export function panelTargetHash(target: PanelTarget): string {
  if (target.page === CHARACTER_PAGE && target.character !== undefined) {
    return characterPageHash(target.character);
  }
  if (target.page === SESSIONS_PAGE && target.session !== undefined) {
    return sessionPageHash(target.session);
  }
  return panelPageHash(target.page);
}

/**
 * The session `#/sessions/<encoded>` names, or undefined when `encoded`
 * does not decode or is not a valid session key.
 */
function sessionFromHash(encoded: string): SessionKey | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(encoded);
  } catch {
    return undefined;
  }
  const parsed = sessionKeySchema.safeParse(decoded);
  return parsed.success ? parsed.data : undefined;
}

/**
 * What a URL fragment selects: `{ page }` for `#/<page id>` (as
 * panelPageFromHash reads it), `{ page: 'character', character }` for
 * `#/character/<packId>/<characterId>` with a valid character key
 * (characterKeySchema), whether or not that character is installed;
 * `{ page: 'sessions', session }` for `#/sessions/<encoded key>`
 * (sessionPageHash), whether or not that session is listed, and
 * `{ page: 'sessions' }` alone when what follows `#/sessions/` does not
 * decode or is not a valid session key (sessionKeySchema); or undefined
 * for any other fragment (a malformed character key included). The answer
 * is frozen.
 */
export function panelTargetFromHash(hash: string): PanelTarget | undefined {
  const page = panelPageFromHash(hash);
  if (page !== undefined) {
    return Object.freeze({ page });
  }
  if (hash.startsWith(SESSIONS_PAGE_PREFIX)) {
    const session = sessionFromHash(hash.slice(SESSIONS_PAGE_PREFIX.length));
    return Object.freeze(
      session === undefined
        ? { page: SESSIONS_PAGE }
        : { page: SESSIONS_PAGE, session },
    );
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
