/**
 * What the whole 角色編輯 page shows (characterEditView): the picker, the
 * preview bar, every field, and the one patch 儲存 sends.
 *
 * The 角色編輯 page (Story 5.1), built from StageView alone (AD-20): the
 * `packs` section (which characters, and their names), the `characters`
 * section (each one's effective fixed parameters, where each comes from and
 * what 還原預設 brings `scale` and each `wander` field back to, all worked
 * out by main/settings) and the settings rev. No React and no DOM types, so
 * it is unit-tested under Node.
 */
import type { DemoDraft } from '../../shared/demo';
import {
  WANDER_ACTIVITY_CODES,
  WANDER_SPEED_CODES,
} from '../../shared/pack-api';
import type { CharacterKey } from '../../shared/packs';
import type {
  SetFixedOp,
  SetParamOp,
  SettingsPatch,
  SettingsState,
} from '../../shared/settings';
import type {
  StageCharacter,
  StageDemo,
  StageView,
} from '../../shared/stage-view';
import {
  STATE_CODES,
  STATE_DISPLAY_NAMES,
  type StateCode,
} from '../../shared/states';
import {
  characterOptions,
  selectedKey,
  type CharacterOption,
} from './characters';
import {
  EDITABLE_PARAMS,
  scalePercent,
  scalePercentText,
  sortedAreas,
  type CharacterDraft,
} from './draft';
import {
  areaCells,
  choiceOptions,
  FIELD_LABELS,
  paramFieldOf,
  type FixedFieldView,
  type PackParamFieldView,
} from './field-views';
import {
  CHARACTER_NOT_FOUND_TEXT,
  NO_CHARACTERS_TEXT,
  NO_PACK_PARAMS_TEXT,
  PREVIEW_LABEL,
  PREVIEW_STATE_LABEL,
  RESET_LABEL,
  sourceText,
  STOP_PREVIEW_LABEL,
  WANDER_ACTIVITY_TEXTS,
  WANDER_AREAS_MIN_HINT,
  WANDER_SPEED_TEXTS,
} from './texts';
import {
  paramDeclsOf,
  paramDraftOf,
  savedOf,
  savedParamOf,
  setFixedOp,
  shownOf,
  shownParamOf,
} from './values';

/** The picker: every character, and the one on the page (null: not there). */
export interface CharacterPicker {
  readonly options: readonly CharacterOption[];
  readonly selected: CharacterKey | null;
}

/** One state of the preview's drop-down. */
export interface PreviewStateOption {
  readonly code: StateCode;
  /** STATE_DISPLAY_NAMES. */
  readonly label: string;
}

/** The preview's drop-down: the 8 states in STATE_CODES' order. */
export const PREVIEW_STATE_OPTIONS: readonly PreviewStateOption[] =
  Object.freeze(
    STATE_CODES.map((code) => ({ code, label: STATE_DISPLAY_NAMES[code] })),
  );

/**
 * The preview bar above the fields (Story 5.3), from StageView's `demo`.
 * 在畫面上預覽 is always there.
 */
export type CharacterPreviewView =
  /** Demo mode is off, or plays another character. */
  | { readonly kind: 'idle'; readonly previewAriaLabel: string }
  /** Demo mode plays this character: 預覽中, the states, 結束預覽. */
  | {
      readonly kind: 'previewing';
      readonly previewAriaLabel: string;
      /** The state the demo session shows: the drop-down's value. */
      readonly state: StateCode;
      readonly states: readonly PreviewStateOption[];
      readonly stateAriaLabel: string;
      readonly stopAriaLabel: string;
    };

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
      /** 大小, 加入池子, 名牌與標記, 是否遊走, 偏好區域, 活動量, 速度. */
      readonly fields: readonly FixedFieldView[];
      /** 角色包參數: one per declared parameter, in the manifest's order. */
      readonly paramFields: readonly PackParamFieldView[];
      /** NO_PACK_PARAMS_TEXT when the character declares none; else null. */
      readonly paramsEmptyText: string | null;
      /** The draft changes something: 放棄修改 can be pressed. */
      readonly unsaved: boolean;
      /**
       * What 儲存 sends: one `setFixed` per changed fixed field, then one
       * `setParam` per changed pack parameter, at the settings rev; null
       * when nothing changed, and then 儲存 is disabled.
       */
      readonly patch: SettingsPatch | null;
      /** The preview bar (Story 5.3). */
      readonly preview: CharacterPreviewView;
      /**
       * What main's demo mode is to hold (`demo:set-draft`): the ops of
       * `patch` for this character while demo mode plays it; null while it
       * does not, or with nothing changed.
       */
      readonly previewDraft: DemoDraft | null;
    };

/**
 * The preview bar of character `key` (option label `label`): `previewing`
 * while StageView's `demo` (left out: off) plays it, else `idle`.
 */
function characterPreviewView(
  demo: StageDemo | undefined,
  key: CharacterKey,
  label: string,
): CharacterPreviewView {
  const previewAriaLabel = `${PREVIEW_LABEL}：${label}`;
  if (demo?.on !== true || demo.character !== key || demo.state === null) {
    return { kind: 'idle', previewAriaLabel };
  }
  return {
    kind: 'previewing',
    previewAriaLabel,
    state: demo.state,
    states: PREVIEW_STATE_OPTIONS,
    stateAriaLabel: `${PREVIEW_STATE_LABEL}：${label}`,
    stopAriaLabel: `${STOP_PREVIEW_LABEL}：${label}`,
  };
}

/**
 * The page for StageView, the character the URL names (`requested`,
 * undefined for the first) and the draft (used only when it is that
 * character's). With no character at all it is `empty`, whatever the URL
 * names. StageView's `demo` (Story 5.3) may be left out: demo mode off.
 */
export function characterEditView(
  view: Pick<StageView, 'packs' | 'characters' | 'demo'> & {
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
  const own = draft?.key === option.key ? draft : null;
  const values = own?.values ?? {};
  const ops: (SetFixedOp | SetParamOp)[] = [];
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
    switch (param) {
      case 'scale': {
        const percent = scalePercent(shown.value as number);
        return {
          ...base,
          param,
          percent,
          valueText: scalePercentText(percent),
        };
      }
      case 'inPool':
      case 'badges':
      case 'wanderEnabled':
        return { ...base, param, checked: shown.value as boolean };
      case 'wanderAreas': {
        const areas = sortedAreas(shown.value as readonly number[]);
        return {
          ...base,
          param,
          areas,
          cells: areaCells(areas, option.label),
          hint: areas.length === 1 ? WANDER_AREAS_MIN_HINT : null,
        };
      }
      case 'wanderActivity':
        return {
          ...base,
          param,
          options: choiceOptions(
            WANDER_ACTIVITY_CODES,
            WANDER_ACTIVITY_TEXTS,
            shown.value,
            label,
            option.label,
          ),
        };
      case 'wanderSpeed':
        return {
          ...base,
          param,
          options: choiceOptions(
            WANDER_SPEED_CODES,
            WANDER_SPEED_TEXTS,
            shown.value,
            label,
            option.label,
          ),
        };
    }
  });
  const decls = paramDeclsOf(character);
  const paramFields = decls.map((decl) => {
    const shown = shownParamOf(
      decl,
      savedParamOf(character, decl),
      paramDraftOf(own?.params, decl),
    );
    if (shown.changed) {
      ops.push({
        op: 'setParam',
        characterKey: option.key,
        key: decl.key,
        // A reset shows the default, but saves null.
        value: paramDraftOf(own?.params, decl) ?? null,
      });
    }
    return paramFieldOf(decl, shown, character, option.label);
  });
  const preview = characterPreviewView(view.demo, option.key, option.label);
  return {
    kind: 'ready',
    picker: { options, selected: option.key },
    key: option.key,
    label: option.label,
    fields,
    paramFields,
    paramsEmptyText: decls.length === 0 ? NO_PACK_PARAMS_TEXT : null,
    unsaved: ops.length > 0,
    patch: ops.length === 0 ? null : { baseRev: view.settings.rev, ops },
    preview,
    previewDraft:
      preview.kind === 'previewing' && ops.length > 0
        ? { characterKey: option.key, ops }
        : null,
  };
}
