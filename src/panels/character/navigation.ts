/**
 * Whether the panel shows what the URL asks for at once, or the 角色編輯
 * page first asks about its unsaved changes. No React and no DOM types,
 * so it is unit-tested under Node.
 *
 * Unsaved changes: going to another page or character (the navigation,
 * the tray menu, the picker: each one a URL change) first asks 放棄 or
 * 留下 on the page (panelNavigation); 留下 puts the URL back. Closing the
 * panel drops the draft without asking: nothing holds the panel open.
 */
import { characterPageHash, type PanelTarget } from '../../shared/panels';
import type { StageCharacter, StageView } from '../../shared/stage-view';
import { characterOptions, selectedKey } from './characters';
import type { CharacterDraft } from './draft';
import { LEAVE_DISCARD_LABEL, LEAVE_QUESTION, LEAVE_STAY_LABEL } from './texts';
import { draftChanges } from './values';

// ---------------------------------------------------------------------------
// Leaving with unsaved changes.

/** What the panel shows for the URL's target, given the draft. */
export interface PanelNavigation {
  /**
   * The target the panel shows: the URL's, or, while it asks, the editing
   * page of the draft's character.
   */
  readonly shown: PanelTarget;
  /** What the URL asks for while the page asks 放棄 or 留下; else null. */
  readonly leaving: PanelTarget | null;
  /** The fragment 留下 puts back (the draft's character); null unless asking. */
  readonly stayHash: string | null;
  /**
   * The draft is stale (the panel shows another page or character and it
   * changes nothing, or its character is gone): the page drops it.
   */
  readonly dropDraft: boolean;
}

/**
 * Whether the panel shows `urlTarget` at once: yes, unless the draft
 * changes something and `urlTarget` is another page or another character
 * (the first, for `#/character` alone). Then the panel stays on the
 * draft's character and asks; 放棄 drops the draft (and so shows
 * `urlTarget`), 留下 sets the URL to `stayHash`.
 */
export function panelNavigation(
  view: Pick<StageView, 'packs' | 'characters'> | null,
  draft: CharacterDraft | null,
  urlTarget: PanelTarget,
): PanelNavigation {
  const go = (dropDraft: boolean): PanelNavigation => ({
    shown: urlTarget,
    leaving: null,
    stayHash: null,
    dropDraft,
  });
  if (draft === null) {
    return go(false);
  }
  // Gone by the page's own rule: not among the picker's characters.
  const options = view === null ? [] : characterOptions(view);
  if (view === null || !options.some((option) => option.key === draft.key)) {
    return go(true);
  }
  if (selectedKey(options, urlTarget) === draft.key) {
    return go(false);
  }
  const character = view.characters[draft.key] as StageCharacter;
  if (!draftChanges(character, draft)) {
    return go(true);
  }
  return {
    shown: { page: 'character', character: draft.key },
    leaving: urlTarget,
    stayHash: characterPageHash(draft.key),
    dropDraft: false,
  };
}

/** One button of the question, and what a screen reader names it by. */
export interface LeaveButton {
  readonly label: string;
  readonly ariaLabel: string;
}

export interface LeaveConfirm {
  readonly question: string;
  /** 放棄: drops the draft and goes. */
  readonly discard: LeaveButton;
  /** 留下: keeps the draft and puts the URL back. */
  readonly stay: LeaveButton;
}

/** The question about the unsaved changes of the character `label`. */
export function leaveConfirm(label: string): LeaveConfirm {
  return {
    question: LEAVE_QUESTION,
    discard: {
      label: LEAVE_DISCARD_LABEL,
      ariaLabel: `放棄未儲存的修改：${label}`,
    },
    stay: { label: LEAVE_STAY_LABEL, ariaLabel: `留下，繼續編輯：${label}` },
  };
}
