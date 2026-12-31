/**
 * What the URL fragment selects, following later changes: a panel page
 * and, on the character editing page (Story 5.1), the character, or, on
 * 管理 session, the session whose row is marked (Story 4.3)
 * (panelTargetFromHash). Main opens or switches the panel by loading the
 * target's fragment (panelTargetHash: `#/<page id>`, or with the
 * character or session a character's canvas menu names), and the side
 * navigation links, the 角色包 page's 編輯… links and the editing page's
 * character picker change it, so this listener is what makes a tray or
 * canvas menu choice show up on screen. Whether the
 * panel shows the target at once or first asks about unsaved changes is
 * panelNavigation's (character/navigation.ts). No React and no DOM types,
 * so it is unit-tested under Node.
 */
import {
  MAIN_PANEL_PAGE,
  panelTargetFromHash,
  type PanelTarget,
} from '../shared/panels';

/** The parts of `window` this reads. */
export interface HashTarget {
  readonly location: { readonly hash: string };
  addEventListener(type: 'hashchange', listener: () => void): void;
  removeEventListener(type: 'hashchange', listener: () => void): void;
}

/** What any fragment panelTargetFromHash does not read selects. */
const MAIN_TARGET: PanelTarget = Object.freeze({ page: MAIN_PANEL_PAGE });

/** What `target`'s fragment selects; the main page for any other. */
export function currentHashTarget(target: HashTarget): PanelTarget {
  return panelTargetFromHash(target.location.hash) ?? MAIN_TARGET;
}

/**
 * Calls `onTarget` with the current target, then again on every
 * `hashchange`. Returns a function that stops listening.
 */
export function followHashTarget(
  target: HashTarget,
  onTarget: (next: PanelTarget) => void,
): () => void {
  const listener = (): void => {
    onTarget(currentHashTarget(target));
  };
  target.addEventListener('hashchange', listener);
  listener();
  return () => {
    target.removeEventListener('hashchange', listener);
  };
}
