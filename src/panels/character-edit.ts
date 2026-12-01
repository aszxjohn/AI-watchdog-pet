/**
 * The 角色編輯 page (Story 5.1's first half), built from StageView alone
 * (AD-20): the `packs` section (which characters, and their names), the
 * `characters` section (each one's effective fixed parameters, where each
 * comes from and what 還原預設 brings `scale` back to, all worked out by
 * main/settings) and the settings rev. No React and no DOM types, so it is
 * unit-tested under Node.
 *
 * - The characters: every one StageView's `characters` section has (the
 *   installed packs that fit this stage's API), packs by id and each
 *   pack's in the manifest's order, as the 角色包 page lists them, named
 *   characterLabel. The page opens on the one the URL names
 *   (`#/character/<packId>/<characterId>`, the 角色包 page's 編輯… links),
 *   else on the first. One the URL names that is not there (removed, or
 *   its pack does not fit the API) says 找不到這個角色 and the picker still
 *   offers the others; with none at all the page says 還沒有可編輯的角色.
 *   Choosing another character changes the URL.
 * - The fields (the page's upper half): 大小 (a slider over SCALE_GRID in
 *   percent: 50% to 200%, steps of 10%), 加入池子 and 名牌與標記
 *   (checkboxes). Each shows its value and where it comes from (我的設定,
 *   角色包建議 or 舞台預設); 還原預設 can be pressed while that is 我的設定.
 * - What the user changes, 還原預設 included, is a draft the page keeps for
 *   one character (CharacterDraft) until 儲存 or 放棄修改. A field shows its
 *   draft and where the value will come from once saved; a reset shows what
 *   it resets to (scaleDefault for 大小, FIXED_PARAM_DEFAULTS for the
 *   others, which a manifest cannot give) and its source. 儲存 sends every
 *   changed field as a `setFixed` of one `settings:patch` at the StageView
 *   settings rev, `value: null` for a reset; what pressing it does is
 *   createCharacterEditActions. Nothing changes on screen until StageView
 *   brings the saved values back. 加入池子 is the value the 角色包 page
 *   shows: with no draft, each page shows what the other saved.
 * - Unsaved changes: going to another page or character (the navigation,
 *   the tray menu, the picker: each one a URL change) first asks 放棄 or
 *   留下 on the page (panelNavigation); 留下 puts the URL back. Closing the
 *   panel drops the draft without asking: nothing holds the panel open.
 */
import type { IpcError, IpcResult } from '../shared/ipc';
import { FIXED_PARAM_DEFAULTS, SCALE_GRID } from '../shared/pack-api';
import {
  characterKey,
  characterLabel,
  type CharacterKey,
} from '../shared/packs';
import { characterPageHash, type PanelTarget } from '../shared/panels';
import type {
  SetFixedOp,
  SettingsPatch,
  SettingsPatchResult,
  SettingsState,
} from '../shared/settings';
import type {
  FixedSource,
  StageCharacter,
  StageView,
} from '../shared/stage-view';
import { NOT_SAVED_TEXT, patchErrorText } from './display-options';
import { isolatedName } from './pack-import';
import { compareIds, IN_POOL_LABEL } from './pack-list';
import { SAVED_TEXT } from './timing-fields';

export const CHARACTER_PICKER_LABEL = '角色';
export const NO_CHARACTERS_TEXT = '還沒有可編輯的角色';
export const CHARACTER_NOT_FOUND_TEXT = '找不到這個角色';
export const FIXED_PARAMS_HEADING = '固定參數';
export const SCALE_LABEL = '大小';
export const BADGES_LABEL = '名牌與標記';
export const RESET_LABEL = '還原預設';
export const DISCARD_LABEL = '放棄修改';
export const UNSAVED_MARK = '未儲存';
export const LEAVE_QUESTION = '有未儲存的修改，要放棄嗎？';
export const LEAVE_DISCARD_LABEL = '放棄';
export const LEAVE_STAY_LABEL = '留下';

/**
 * The picker's disabled first option while the URL names a character that
 * is not there (CHARACTER_NOT_FOUND_TEXT is said once, below the picker).
 */
export const CHARACTER_PICKER_PLACEHOLDER = '選擇角色';

/** What a failed save says before its code and message. */
export const CHARACTER_EDIT_PATCH_FAILED = '無法儲存角色設定';

/** How the page words each source code StageView carries. */
export const FIXED_SOURCE_TEXTS: Readonly<Record<FixedSource, string>> =
  Object.freeze({
    user: '我的設定',
    pack: '角色包建議',
    stage: '舞台預設',
  });

/** The line beside a field: `來源：我的設定`, `（未儲存）` added for a draft. */
export function sourceText(source: FixedSource, unsaved: boolean): string {
  return `來源：${FIXED_SOURCE_TEXTS[source]}${unsaved ? `（${UNSAVED_MARK}）` : ''}`;
}

// ---------------------------------------------------------------------------
// 大小 in percent.

/** The 大小 slider in whole percent: SCALE_GRID × 100 (50 to 200, step 10). */
export const SCALE_PERCENT = Object.freeze({
  min: Math.round(SCALE_GRID.min * 100),
  max: Math.round(SCALE_GRID.max * 100),
  step: Math.round(SCALE_GRID.step * 100),
});

/** A scale in whole percent: 1.2 is 120. */
export function scalePercent(scale: number): number {
  return Math.round(scale * 100);
}

/** A percent as the page shows it: `120%`. */
export function scalePercentText(percent: number): string {
  return `${percent}%`;
}

/**
 * The scale a slider position stands for, on SCALE_GRID: the percent
 * rounded to the nearest step and kept within the range, then divided by
 * 100, so 120 is exactly 1.2. The store keeps a scale as it is sent (the
 * schema allows a little float error), so a sum like 1.2000000000000002
 * would go into settings.json and never equal what the page compares it
 * with. Anything that is not a number is the stage default.
 */
export function scaleFromPercent(percent: number): number {
  if (!Number.isFinite(percent)) {
    return FIXED_PARAM_DEFAULTS.scale;
  }
  const { min, max, step } = SCALE_PERCENT;
  const snapped = min + Math.round((percent - min) / step) * step;
  return Math.min(max, Math.max(min, snapped)) / 100;
}

// ---------------------------------------------------------------------------
// The characters.

/** One character of the picker. */
export interface CharacterOption {
  readonly key: CharacterKey;
  /** characterLabel, each name isolated (isolatedName). */
  readonly label: string;
  /** characterPageHash: choosing it sets the URL to this. */
  readonly hash: string;
}

/**
 * Every character the page can edit, in the 角色包 page's order: packs by
 * id, each pack's in the manifest's order; only the ones StageView's
 * `characters` section has.
 */
export function characterOptions(
  view: Pick<StageView, 'packs' | 'characters'>,
): readonly CharacterOption[] {
  return [...view.packs.installed]
    .sort((a, b) => compareIds(a.id, b.id))
    .flatMap((pack) =>
      pack.characters.flatMap((character): CharacterOption[] => {
        const key = characterKey(pack.id, character.id);
        if (!Object.hasOwn(view.characters, key)) {
          return [];
        }
        return [
          {
            key,
            label: characterLabel(
              isolatedName(character.name),
              isolatedName(pack.name),
            ),
            hash: characterPageHash(key),
          },
        ];
      }),
    );
}

/**
 * The character `target` puts on the editing page: the one it names
 * (there or not), else the first of `options`; null for another page or
 * when there is none.
 */
function selectedKey(
  options: readonly CharacterOption[],
  target: PanelTarget,
): CharacterKey | null {
  if (target.page !== 'character') {
    return null;
  }
  return target.character ?? options[0]?.key ?? null;
}

// ---------------------------------------------------------------------------
// The draft.

/** The fixed parameters the page edits: the params of `setFixed`. */
export type EditableParam = SetFixedOp['param'];

/** In page order. */
export const EDITABLE_PARAMS: readonly EditableParam[] = Object.freeze([
  'scale',
  'inPool',
  'badges',
]);

/** What a draft holds for `param`: the value to save, or null to reset it. */
export type DraftValue<P extends EditableParam> = Extract<
  SetFixedOp,
  { param: P }
>['value'];

/** What the user changed of one character and has not saved. */
export interface CharacterDraft {
  /** The character it belongs to; it never carries over to another. */
  readonly key: CharacterKey;
  /** A param not here is unchanged. */
  readonly values: { readonly [P in EditableParam]?: DraftValue<P> };
}

/**
 * `draft` with `param` of character `key` set to `value` (null: 還原預設),
 * a scale snapped onto SCALE_GRID (scaleFromPercent). A draft of another
 * character is not carried over.
 */
export function editDraft<P extends EditableParam>(
  draft: CharacterDraft | null,
  key: CharacterKey,
  param: P,
  value: DraftValue<P>,
): CharacterDraft {
  const values = draft !== null && draft.key === key ? draft.values : {};
  const kept =
    typeof value === 'number' ? scaleFromPercent(scalePercent(value)) : value;
  return { key, values: { ...values, [param]: kept } };
}

/** One param of a character as StageView has it. */
interface Saved {
  readonly value: number | boolean;
  readonly source: FixedSource;
  /** What 還原預設 brings it back to, and where that comes from. */
  readonly reset: {
    readonly value: number | boolean;
    readonly source: FixedSource;
  };
}

/**
 * `param` of `character`. main/settings always sends `fixedSources` and
 * `scaleDefault`; without them a value counts as the stage's.
 */
function savedOf(character: StageCharacter, param: EditableParam): Saved {
  const source = character.fixedSources?.[param] ?? 'stage';
  if (param === 'scale') {
    return {
      value: character.fixed.scale,
      source,
      reset: character.scaleDefault ?? {
        value: FIXED_PARAM_DEFAULTS.scale,
        source: 'stage',
      },
    };
  }
  return {
    value: character.fixed[param],
    source,
    reset: { value: FIXED_PARAM_DEFAULTS[param], source: 'stage' },
  };
}

/** Two values of `param` alike: scales by whole percent. */
function sameValue(
  param: EditableParam,
  a: number | boolean,
  b: number | boolean,
): boolean {
  return param === 'scale' && typeof a === 'number' && typeof b === 'number'
    ? scalePercent(a) === scalePercent(b)
    : a === b;
}

/** What a field shows: the saved value, or its draft once saved. */
interface Shown {
  readonly value: number | boolean;
  readonly source: FixedSource;
  /** Whether saving the draft changes what is kept. */
  readonly changed: boolean;
}

/**
 * `param` as the page shows it with `draft` (undefined: none). A reset
 * shows what it resets to, and changes something only when the saved value
 * is the user's. A value comes from the user once saved: a `scale` always
 * (the store keeps it whatever it is), an `inPool` or `badges` unless it
 * is the stage default (the store drops it). A `scale` that is the user's
 * already changes nothing at the same percent; one from the pack or the
 * stage becomes the user's even at the same value.
 */
function shownOf(
  param: EditableParam,
  saved: Saved,
  draft: number | boolean | null | undefined,
): Shown {
  if (draft === undefined) {
    return { value: saved.value, source: saved.source, changed: false };
  }
  if (draft === null) {
    return { ...saved.reset, changed: saved.source === 'user' };
  }
  if (param === 'scale') {
    return {
      value: draft,
      source: 'user',
      changed: saved.source !== 'user' || !sameValue(param, draft, saved.value),
    };
  }
  return {
    value: draft,
    source: sameValue(param, draft, saved.reset.value)
      ? saved.reset.source
      : 'user',
    changed: !sameValue(param, draft, saved.value),
  };
}

/**
 * The `setFixed` that saves `value` (null: reset). A scale is sent as the
 * draft has it, already on the grid (editDraft).
 */
function setFixedOp(
  key: CharacterKey,
  param: EditableParam,
  value: number | boolean | null,
): SetFixedOp {
  if (param === 'scale') {
    return {
      op: 'setFixed',
      characterKey: key,
      param,
      value: typeof value === 'number' ? value : null,
    };
  }
  return {
    op: 'setFixed',
    characterKey: key,
    param,
    value: typeof value === 'boolean' ? value : null,
  };
}

/** Whether `draft` changes anything of `character`. */
function draftChanges(
  character: StageCharacter,
  draft: CharacterDraft,
): boolean {
  return EDITABLE_PARAMS.some(
    (param) =>
      shownOf(param, savedOf(character, param), draft.values[param]).changed,
  );
}

// ---------------------------------------------------------------------------
// The page.

interface FixedFieldBase {
  readonly param: EditableParam;
  /** Unique on the page: the input's id (its source line's id builds on it). */
  readonly id: string;
  readonly label: string;
  /** What a screen reader names it by, the character included. */
  readonly ariaLabel: string;
  /** Where the shown value comes from. */
  readonly source: FixedSource;
  /** sourceText. */
  readonly sourceText: string;
  /** The draft changes what is kept: 儲存 saves it. */
  readonly unsaved: boolean;
  /** 還原預設 can be pressed: the shown value is the user's. */
  readonly canReset: boolean;
  /** What a screen reader names 還原預設 by, the field and character included. */
  readonly resetAriaLabel: string;
}

/** 大小: a slider in percent. */
export interface ScaleFieldView extends FixedFieldBase {
  readonly param: 'scale';
  readonly percent: number;
  /** scalePercentText. */
  readonly valueText: string;
}

/** 加入池子 or 名牌與標記: a checkbox. */
export interface ToggleFieldView extends FixedFieldBase {
  readonly param: 'inPool' | 'badges';
  readonly checked: boolean;
}

export type FixedFieldView = ScaleFieldView | ToggleFieldView;

/** The picker: every character, and the one on the page (null: not there). */
export interface CharacterPicker {
  readonly options: readonly CharacterOption[];
  readonly selected: CharacterKey | null;
}

export type CharacterEditView =
  /** No character at all: NO_CHARACTERS_TEXT. */
  | { readonly kind: 'empty'; readonly text: string }
  /** The URL names a character that is not there: CHARACTER_NOT_FOUND_TEXT. */
  | {
      readonly kind: 'missing';
      readonly picker: CharacterPicker;
      readonly text: string;
    }
  | {
      readonly kind: 'ready';
      readonly picker: CharacterPicker;
      readonly key: CharacterKey;
      /** The character's option label. */
      readonly label: string;
      /** 大小, 加入池子, 名牌與標記. */
      readonly fields: readonly FixedFieldView[];
      /** The draft changes something: 放棄修改 can be pressed. */
      readonly unsaved: boolean;
      /**
       * What 儲存 sends: one `setFixed` per changed field, at the settings
       * rev; null when nothing changed, and then 儲存 is disabled.
       */
      readonly patch: SettingsPatch | null;
    };

const FIELD_LABELS: Readonly<Record<EditableParam, string>> = Object.freeze({
  scale: SCALE_LABEL,
  inPool: IN_POOL_LABEL,
  badges: BADGES_LABEL,
});

/**
 * The page for StageView, the character the URL names (`requested`,
 * undefined for the first) and the draft (used only when it is that
 * character's). With no character at all it is `empty`, whatever the URL
 * names.
 */
export function characterEditView(
  view: Pick<StageView, 'packs' | 'characters'> & {
    readonly settings: Pick<SettingsState, 'rev'>;
  },
  requested: CharacterKey | undefined,
  draft: CharacterDraft | null,
): CharacterEditView {
  const options = characterOptions(view);
  if (options.length === 0) {
    return { kind: 'empty', text: NO_CHARACTERS_TEXT };
  }
  const key = selectedKey(options, { page: 'character', character: requested });
  const option = options.find((entry) => entry.key === key);
  if (option === undefined) {
    return {
      kind: 'missing',
      picker: { options, selected: null },
      text: CHARACTER_NOT_FOUND_TEXT,
    };
  }
  const character = view.characters[option.key] as StageCharacter;
  const values = draft?.key === option.key ? draft.values : {};
  const ops: SetFixedOp[] = [];
  const fields = EDITABLE_PARAMS.map((param): FixedFieldView => {
    const shown = shownOf(param, savedOf(character, param), values[param]);
    if (shown.changed) {
      ops.push(setFixedOp(option.key, param, values[param] ?? null));
    }
    const label = FIELD_LABELS[param];
    const base = {
      id: `character-${param}`,
      label,
      ariaLabel: `${label}：${option.label}`,
      source: shown.source,
      sourceText: sourceText(shown.source, shown.changed),
      unsaved: shown.changed,
      canReset: shown.source === 'user',
      resetAriaLabel: `${RESET_LABEL}：${label}，${option.label}`,
    };
    if (param === 'scale') {
      const percent = scalePercent(shown.value as number);
      return {
        ...base,
        param,
        percent,
        valueText: scalePercentText(percent),
      };
    }
    return { ...base, param, checked: shown.value as boolean };
  });
  return {
    kind: 'ready',
    picker: { options, selected: option.key },
    key: option.key,
    label: option.label,
    fields,
    unsaved: ops.length > 0,
    patch: ops.length === 0 ? null : { baseRev: view.settings.rev, ops },
  };
}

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

// ---------------------------------------------------------------------------
// 儲存.

/** What the page shows when saving fails; the draft stays for another try. */
export function saveErrorText(error: IpcError | undefined): string {
  return patchErrorText(error, CHARACTER_EDIT_PATCH_FAILED);
}

/**
 * How the last save ended: `saved` (SAVED_TEXT), `not-saved` (applied, but
 * settings.json is not kept: NOT_SAVED_TEXT) or `error` (nothing applied).
 */
export interface CharacterEditOutcome {
  readonly kind: 'saved' | 'not-saved' | 'error';
  readonly text: string;
}

/** What the page shows around the fields while a save is sent. */
export interface CharacterEditActionState {
  /** A patch is on its way: the fields and buttons are disabled. */
  readonly saving: boolean;
  /** How the last save ended, or null. */
  readonly outcome: CharacterEditOutcome | null;
}

export const IDLE_CHARACTER_EDIT_ACTIONS: CharacterEditActionState =
  Object.freeze({ saving: false, outcome: null });

/** `window.awp.settings`, as far as the page needs it. */
export interface CharacterEditApi {
  patch(patch: SettingsPatch): Promise<IpcResult<SettingsPatchResult>>;
}

export interface CharacterEditActions {
  /**
   * Sends `patch` (characterEditView's), unless a save is still on its
   * way: reports `saving`, sends it, then reports the outcome. Resolves
   * true when main applied it, so the page drops the draft and the fields
   * show StageView's values again; false otherwise, the draft kept. The
   * values shown are never changed here; they come back through StageView
   * (AD-20). Never rejects.
   */
  save(patch: SettingsPatch): Promise<boolean>;
}

/**
 * The page's 儲存 logic. `api` is `window.awp.settings`; `onState` hears
 * every saving / outcome change.
 */
export function createCharacterEditActions(
  api: CharacterEditApi,
  onState: (state: CharacterEditActionState) => void,
  logError: (message: string, ...details: unknown[]) => void = console.error,
): CharacterEditActions {
  let saving = false;
  return {
    async save(patch) {
      if (saving) {
        return false;
      }
      saving = true;
      let applied = false;
      let outcome: CharacterEditOutcome = {
        kind: 'error',
        text: saveErrorText(undefined),
      };
      try {
        onState({ saving: true, outcome: null });
        const result = await api.patch(patch);
        if (result.ok) {
          applied = true;
          outcome = result.data.saved
            ? { kind: 'saved', text: SAVED_TEXT }
            : { kind: 'not-saved', text: NOT_SAVED_TEXT };
        } else {
          outcome = { kind: 'error', text: saveErrorText(result.error) };
          logError(
            `[panels] settings:patch: ${result.error.code}: ${result.error.message}`,
          );
        }
      } catch (thrown) {
        // patch rejected, or onState or logError threw.
        try {
          logError('[panels] settings:patch failed', thrown);
        } catch {
          // Nowhere left to report it; the outcome still goes to onState.
        }
      } finally {
        // Whatever threw above, the next save must not be ignored.
        saving = false;
        try {
          onState({ saving: false, outcome });
        } catch {
          // The page could not take the outcome; save still resolves.
        }
      }
      return applied;
    },
  };
}
