/**
 * The 角色編輯 page (Story 5.1), built from StageView alone (AD-20): the
 * `packs` section (which characters, and their names), the `characters`
 * section (each one's effective fixed parameters, where each comes from and
 * what 還原預設 brings `scale` and each `wander` field back to, all worked
 * out by main/settings) and the settings rev. No React and no DOM types, so
 * it is unit-tested under Node.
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
 *   (checkboxes), and the wander preference (Story 5.1's second half):
 *   是否遊走 (a checkbox), 偏好區域 (a 3 × 3 grid of toggle buttons, at
 *   least one cell on), 活動量 and 速度 (three choices each). Each shows
 *   its value and where it comes from (我的設定, 角色包建議 or 舞台預設);
 *   還原預設 can be pressed while that is 我的設定.
 * - What the user changes, 還原預設 included, is a draft the page keeps for
 *   one character (CharacterDraft) until 儲存 or 放棄修改. A field shows its
 *   draft and where the value will come from once saved; a reset shows what
 *   it resets to (scaleDefault for 大小, wanderDefault for the wander
 *   fields, FIXED_PARAM_DEFAULTS for the others, which a manifest cannot
 *   give) and its source. 偏好區域 is kept in cell order, and a draft with
 *   the saved cells in another order changes nothing. 儲存 sends every
 *   changed field as a `setFixed` of one `settings:patch` at the StageView
 *   settings rev, `value: null` for a reset; what pressing it does is
 *   createCharacterEditActions. Nothing changes on screen until StageView
 *   brings the saved values back. 加入池子 is the value the 角色包 page
 *   shows: with no draft, each page shows what the other saved.
 * - The pack's parameters (the page's lower half, 角色包參數, Story 5.2):
 *   one field per parameter the character's manifest declares
 *   (StageView's `paramDecls`), in the manifest's order, by type: a
 *   checkbox (`bool`), a slider over the declared min, max and step with
 *   the value beside it (`int`, `number`; a `number` with no step slides
 *   freely), a drop-down of the options' labels (`choice`), radio buttons
 *   of the declared asset keys, each with its thumbnail when main could
 *   make one (`asset`). Each shows its effective value and where it comes
 *   from (我的設定 or 角色包建議, `paramSources`); 還原預設 brings it back to
 *   the declaration's `default`. A character that declares none says
 *   這個角色沒有可調整的參數. They share the draft, 儲存 (one `setParam` per
 *   changed parameter in the same patch as the `setFixed`s), 放棄修改 and
 *   the question before leaving with the upper half.
 * - Unsaved changes: going to another page or character (the navigation,
 *   the tray menu, the picker: each one a URL change) first asks 放棄 or
 *   留下 on the page (panelNavigation); 留下 puts the URL back. Closing the
 *   panel drops the draft without asking: nothing holds the panel open.
 * - 在畫面上預覽 (Story 5.3), above the fields: main/pool's demo mode (the
 *   tray's 示範模式) plays the character on the canvas, from 休息中
 *   (createCharacterPreviewActions). While StageView's `demo` says it plays
 *   this character, the bar also shows 預覽中, a drop-down of the 8 states
 *   and 結束預覽 (the tray's 關閉); else 在畫面上預覽 alone, which takes
 *   demo mode over from another character. While it plays this character,
 *   the draft goes to main as it changes (`demo:set-draft`, one request at
 *   a time, always the latest: createPreviewDraftSender), null for no
 *   change, so the canvas shows what 儲存 would give while `characters`
 *   and settings.json keep the saved values. Saving, 放棄修改, another
 *   character or page send null: the preview goes back to the saved
 *   values. 結束預覽 keeps the page's draft (main drops its copy).
 */
import type { DemoDraft } from '../shared/demo';
import type { IpcError, IpcResult } from '../shared/ipc';
import {
  FIXED_PARAM_DEFAULTS,
  FLOAT_TOLERANCE,
  INT_PARAM_DEFAULT_STEP,
  isValidParamValue,
  type ParamDecl,
  type ParamValue,
  SCALE_GRID,
  type Wander,
  WANDER_ACTIVITY_CODES,
  WANDER_SPEED_CODES,
  wanderActivitySchema,
  wanderSpeedSchema,
} from '../shared/pack-api';
import {
  characterKey,
  characterLabel,
  type CharacterKey,
} from '../shared/packs';
import { characterPageHash, type PanelTarget } from '../shared/panels';
import {
  WANDER_PARAM_FIELDS,
  type SetFixedOp,
  type SetParamOp,
  type SettingsPatch,
  type SettingsPatchResult,
  type SettingsState,
  type WanderParam,
} from '../shared/settings';
import type {
  FixedSource,
  ParamSource,
  StageAssetThumbnail,
  StageCharacter,
  StageDemo,
  StageView,
} from '../shared/stage-view';
import {
  STATE_CODES,
  STATE_DISPLAY_NAMES,
  type StateCode,
} from '../shared/states';
import { NOT_SAVED_TEXT, patchErrorText } from './display-options';
import { isolatedName } from './pack-import';
import { compareIds, IN_POOL_LABEL } from './pack-list';
import { SAVED_TEXT } from './timing-fields';

export const CHARACTER_PICKER_LABEL = '角色';
export const NO_CHARACTERS_TEXT = '還沒有可編輯的角色';
export const CHARACTER_NOT_FOUND_TEXT = '找不到這個角色';
export const FIXED_PARAMS_HEADING = '固定參數';
/** The page's lower half: the parameters the pack declares (Story 5.2). */
export const PACK_PARAMS_HEADING = '角色包參數';
/** Under 角色包參數 when the character declares no parameter. */
export const NO_PACK_PARAMS_TEXT = '這個角色沒有可調整的參數';
export const SCALE_LABEL = '大小';
export const BADGES_LABEL = '名牌與標記';
export const WANDER_ENABLED_LABEL = '是否遊走';
export const WANDER_AREAS_LABEL = '偏好區域';
export const WANDER_ACTIVITY_LABEL = '活動量';
export const WANDER_SPEED_LABEL = '速度';
/** Beside 偏好區域 while one cell is left on, which cannot be turned off. */
export const WANDER_AREAS_MIN_HINT = '至少選一格';
export const RESET_LABEL = '還原預設';
export const DISCARD_LABEL = '放棄修改';
export const UNSAVED_MARK = '未儲存';
export const LEAVE_QUESTION = '有未儲存的修改，要放棄嗎？';
export const LEAVE_DISCARD_LABEL = '放棄';
export const LEAVE_STAY_LABEL = '留下';
/** The preview bar (Story 5.3): plays the character on the canvas. */
export const PREVIEW_LABEL = '在畫面上預覽';
/** Beside 在畫面上預覽 while demo mode plays this character. */
export const PREVIEWING_TEXT = '預覽中';
/** The preview's state drop-down. */
export const PREVIEW_STATE_LABEL = '狀態';
export const STOP_PREVIEW_LABEL = '結束預覽';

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
// The wander preference (Story 5.1's second half).

/** How the page words each activity code. */
export const WANDER_ACTIVITY_TEXTS: Readonly<
  Record<(typeof WANDER_ACTIVITY_CODES)[number], string>
> = Object.freeze({ low: '低', medium: '中', high: '高' });

/** How the page words each speed code. */
export const WANDER_SPEED_TEXTS: Readonly<
  Record<(typeof WANDER_SPEED_CODES)[number], string>
> = Object.freeze({ slow: '慢', medium: '中', fast: '快' });

/**
 * The name of each cell of the 偏好區域 grid, by its number (row by row
 * from the top left, as wanderAreaSchema numbers them): what a screen
 * reader names its button by, and its text.
 */
export const WANDER_AREA_NAMES: readonly string[] = Object.freeze([
  '左上',
  '中上',
  '右上',
  '左中',
  '中央',
  '右中',
  '左下',
  '中下',
  '右下',
]);

/** `areas` in cell order, each cell once, as a new list. */
function sortedAreas(areas: readonly number[]): number[] {
  return [...new Set(areas)].sort((a, b) => a - b);
}

/** Whether `a` and `b` hold the same cells, whatever their order. */
function sameAreas(a: readonly number[], b: readonly number[]): boolean {
  const left = sortedAreas(a);
  const right = sortedAreas(b);
  return (
    left.length === right.length &&
    left.every((cell, index) => cell === right[index])
  );
}

/**
 * `areas` with `cell` turned on or off, in cell order: the cell the
 * pressed grid button stands for. The last cell left on stays on (the
 * schema wants at least one).
 */
export function toggledAreas(areas: readonly number[], cell: number): number[] {
  if (!areas.includes(cell)) {
    return sortedAreas([...areas, cell]);
  }
  const rest = areas.filter((other) => other !== cell);
  return rest.length === 0 ? sortedAreas(areas) : sortedAreas(rest);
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
  'wanderEnabled',
  'wanderAreas',
  'wanderActivity',
  'wanderSpeed',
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
  /**
   * The pack's parameters (Story 5.2), by declared key: the value to save,
   * or null to reset it. A key not here is unchanged.
   */
  readonly params?: { readonly [key: string]: ParamValue | null };
}

/**
 * `draft` with `param` of character `key` set to `value` (null: 還原預設),
 * a scale snapped onto SCALE_GRID (scaleFromPercent), 偏好區域 in cell
 * order, each cell once. A draft of another character is not carried over.
 */
export function editDraft<P extends EditableParam>(
  draft: CharacterDraft | null,
  key: CharacterKey,
  param: P,
  value: DraftValue<P>,
): CharacterDraft {
  const own = draft !== null && draft.key === key ? draft : null;
  const kept =
    typeof value === 'number'
      ? scaleFromPercent(scalePercent(value))
      : Array.isArray(value)
        ? sortedAreas(value)
        : value;
  const values = { ...own?.values, [param]: kept };
  return own?.params === undefined
    ? { key, values }
    : { key, values, params: own.params };
}

/** How many decimals `value` is written with: 0.25 has 2, 1e-7 has 7. */
function decimalsOf(value: number): number {
  const [digits = '', exponent] = String(value).split(/e/i);
  const dot = digits.indexOf('.');
  const fraction = dot === -1 ? 0 : digits.length - dot - 1;
  return Math.max(0, fraction - Number(exponent ?? 0));
}

/** The grid an `int` or `number` declaration's slider moves on. */
function gridOf(decl: Extract<ParamDecl, { type: 'int' | 'number' }>): {
  readonly min: number;
  readonly max: number;
  /** undefined: a `number` with no step, which takes any value in range. */
  readonly step: number | undefined;
} {
  return {
    min: decl.min,
    max: decl.max,
    step:
      decl.type === 'int' ? (decl.step ?? INT_PARAM_DEFAULT_STEP) : decl.step,
  };
}

/**
 * `value` on `decl`'s grid: the nearest step from `min` that is not past
 * `max` (a `number`'s `max` need not be on a step), written with no more
 * decimals than `min` and the step have, so 0.1 × 3 is 0.3 and not
 * 0.30000000000000004. A `number` with no step is only kept within range.
 * Anything that is not a number is the declaration's `default`.
 */
function snappedNumber(
  decl: Extract<ParamDecl, { type: 'int' | 'number' }>,
  value: number,
): number {
  if (!Number.isFinite(value)) {
    return decl.default;
  }
  const { min, max, step } = gridOf(decl);
  if (step === undefined) {
    return Math.min(max, Math.max(min, value));
  }
  const lastStep = Math.floor((max - min) / step + FLOAT_TOLERANCE);
  const steps = Math.min(
    lastStep,
    Math.max(0, Math.round((value - min) / step)),
  );
  const decimals = Math.min(100, Math.max(decimalsOf(min), decimalsOf(step)));
  return Number((min + steps * step).toFixed(decimals));
}

/**
 * `draft` with the pack parameter `decl` of character `key` set to `value`
 * (null: 還原預設), a number snapped onto the declared grid (snappedNumber)
 * so what is sent is what main checks against. The fixed parameters'
 * editDraft is not used: it takes any number for a scale. A draft of
 * another character is not carried over.
 */
export function editParamDraft(
  draft: CharacterDraft | null,
  key: CharacterKey,
  decl: ParamDecl,
  value: ParamValue | null,
): CharacterDraft {
  const own = draft !== null && draft.key === key ? draft : null;
  const kept =
    typeof value === 'number' && (decl.type === 'int' || decl.type === 'number')
      ? snappedNumber(decl, value)
      : value;
  return {
    key,
    values: own?.values ?? {},
    params: { ...own?.params, [decl.key]: kept },
  };
}

/** A value of an editable param, as StageView or a draft has it. */
type EditableValue = number | boolean | string | readonly number[];

/** One param of a character as StageView has it. */
interface Saved {
  readonly value: EditableValue;
  readonly source: FixedSource;
  /** What 還原預設 brings it back to, and where that comes from. */
  readonly reset: {
    readonly value: EditableValue;
    readonly source: FixedSource;
  };
}

/** Whether `param` is one field of `wander`. */
function isWanderParam(param: EditableParam): param is WanderParam {
  return Object.hasOwn(WANDER_PARAM_FIELDS, param);
}

/**
 * `param` of `character`. main/settings always sends `fixedSources`,
 * `scaleDefault` and `wanderDefault`; without them a value counts as the
 * stage's.
 */
function savedOf(character: StageCharacter, param: EditableParam): Saved {
  if (isWanderParam(param)) {
    const field = WANDER_PARAM_FIELDS[param];
    return {
      value: character.fixed.wander[field],
      source: character.fixedSources?.wander?.[field] ?? 'stage',
      reset: character.wanderDefault?.[field] ?? {
        value: FIXED_PARAM_DEFAULTS.wander[field],
        source: 'stage',
      },
    };
  }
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

/**
 * Two values of `param` alike: scales by whole percent, 偏好區域 by the
 * cells they hold (whatever their order).
 */
function sameValue(
  param: EditableParam,
  a: EditableValue,
  b: EditableValue,
): boolean {
  if (param === 'scale' && typeof a === 'number' && typeof b === 'number') {
    return scalePercent(a) === scalePercent(b);
  }
  if (typeof a === 'object' && typeof b === 'object') {
    return sameAreas(a, b);
  }
  return a === b;
}

/** What a field shows: the saved value, or its draft once saved. */
interface Shown {
  readonly value: EditableValue;
  readonly source: FixedSource;
  /** Whether saving the draft changes what is kept. */
  readonly changed: boolean;
}

/**
 * `param` as the page shows it with `draft` (undefined: none). A reset
 * shows what it resets to, and changes something only when the saved value
 * is the user's. A value comes from the user once saved: a `scale` or a
 * `wander` field always (the store keeps it whatever it is), an `inPool`
 * or `badges` unless it is the stage default (the store drops it). A
 * `scale` that is the user's already changes nothing at the same percent;
 * one from the pack or the stage becomes the user's even at the same
 * value. A `wander` field the same as saved changes nothing, whatever its
 * source, as a checkbox turned off and on again changes nothing.
 */
function shownOf(
  param: EditableParam,
  saved: Saved,
  draft: EditableValue | null | undefined,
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
  if (isWanderParam(param)) {
    const changed = !sameValue(param, draft, saved.value);
    return { value: draft, source: changed ? 'user' : saved.source, changed };
  }
  return {
    value: draft,
    source: sameValue(param, draft, saved.reset.value)
      ? saved.reset.source
      : 'user',
    changed: !sameValue(param, draft, saved.value),
  };
}

function isActivityCode(value: unknown): value is Wander['activity'] {
  return wanderActivitySchema.safeParse(value).success;
}

function isSpeedCode(value: unknown): value is Wander['speed'] {
  return wanderSpeedSchema.safeParse(value).success;
}

/**
 * The `setFixed` that saves `value` (null: reset). A scale is sent as the
 * draft has it, already on the grid, and 偏好區域 in cell order (editDraft).
 */
function setFixedOp(
  key: CharacterKey,
  param: EditableParam,
  value: EditableValue | null,
): SetFixedOp {
  const base = { op: 'setFixed', characterKey: key } as const;
  switch (param) {
    case 'scale':
      return {
        ...base,
        param,
        value: typeof value === 'number' ? value : null,
      };
    case 'inPool':
    case 'badges':
    case 'wanderEnabled':
      return {
        ...base,
        param,
        value: typeof value === 'boolean' ? value : null,
      };
    case 'wanderAreas':
      return {
        ...base,
        param,
        value: typeof value === 'object' && value !== null ? [...value] : null,
      };
    case 'wanderActivity':
      return { ...base, param, value: isActivityCode(value) ? value : null };
    case 'wanderSpeed':
      return { ...base, param, value: isSpeedCode(value) ? value : null };
  }
}

// ---------------------------------------------------------------------------
// The pack's parameters (Story 5.2).

/** One pack parameter of a character as StageView has it. */
interface SavedParam {
  readonly value: ParamValue;
  readonly source: ParamSource;
}

/**
 * The pack parameter `decl` of `character`: its effective value and
 * where it comes from. main/settings always sends `params` with every
 * declared key and `paramSources`; without them it is the declaration's
 * `default`, from the pack.
 */
function savedParamOf(character: StageCharacter, decl: ParamDecl): SavedParam {
  const value = Object.hasOwn(character.params, decl.key)
    ? character.params[decl.key]
    : undefined;
  const sources = character.paramSources;
  const source =
    sources !== undefined && Object.hasOwn(sources, decl.key)
      ? sources[decl.key]
      : undefined;
  return {
    value: value ?? decl.default,
    source: source ?? 'pack',
  };
}

/** The draft of the pack parameter `decl`, or undefined: none. */
function paramDraftOf(
  draft: CharacterDraft['params'],
  decl: ParamDecl,
): ParamValue | null | undefined {
  if (draft === undefined || !Object.hasOwn(draft, decl.key)) {
    return undefined;
  }
  return draft[decl.key];
}

/** What a pack parameter's field shows: its saved value, or its draft. */
interface ShownParam {
  readonly value: ParamValue;
  readonly source: ParamSource;
  /** Whether saving the draft changes what is kept. */
  readonly changed: boolean;
}

/**
 * The pack parameter `decl` as the page shows it with `draft` (undefined:
 * none). A reset shows the declaration's `default`, from the pack, and
 * changes something only when the saved value is the user's. A value the
 * same as saved changes nothing, whatever its source, as for the wander
 * fields; any other becomes the user's. A draft that is not a valid value
 * of the declaration as it is now (the pack changed under it) is passed
 * over: main would refuse it.
 */
function shownParamOf(
  decl: ParamDecl,
  saved: SavedParam,
  draft: ParamValue | null | undefined,
): ShownParam {
  if (draft === null) {
    return {
      value: decl.default,
      source: 'pack',
      changed: saved.source === 'user',
    };
  }
  if (draft === undefined || !isValidParamValue(decl, draft)) {
    return { ...saved, changed: false };
  }
  const changed = draft !== saved.value;
  return { value: draft, source: changed ? 'user' : saved.source, changed };
}

/** The declarations of `character`'s pack parameters, in manifest order. */
function paramDeclsOf(character: StageCharacter): readonly ParamDecl[] {
  return character.paramDecls ?? [];
}

/** Whether `draft` changes anything of `character`. */
function draftChanges(
  character: StageCharacter,
  draft: CharacterDraft,
): boolean {
  return (
    EDITABLE_PARAMS.some(
      (param) =>
        shownOf(param, savedOf(character, param), draft.values[param]).changed,
    ) ||
    paramDeclsOf(character).some(
      (decl) =>
        shownParamOf(
          decl,
          savedParamOf(character, decl),
          paramDraftOf(draft.params, decl),
        ).changed,
    )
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

/** 加入池子, 名牌與標記 or 是否遊走: a checkbox. */
export interface ToggleFieldView extends FixedFieldBase {
  readonly param: 'inPool' | 'badges' | 'wanderEnabled';
  readonly checked: boolean;
}

/** One cell of the 偏好區域 grid: a toggle button. */
export interface AreaCellView {
  /** Its number, 0 to 8, row by row from the top left. */
  readonly cell: number;
  /** WANDER_AREA_NAMES. */
  readonly name: string;
  /** What a screen reader names it by, the field and character included. */
  readonly ariaLabel: string;
  /** On (aria-pressed). */
  readonly pressed: boolean;
  /** The last cell left on: it cannot be turned off. */
  readonly disabled: boolean;
}

/** 偏好區域: a 3 × 3 grid of toggle buttons. */
export interface AreasFieldView extends FixedFieldBase {
  readonly param: 'wanderAreas';
  /** The cells on, in cell order. */
  readonly areas: readonly number[];
  /** All nine, in cell order. */
  readonly cells: readonly AreaCellView[];
  /** WANDER_AREAS_MIN_HINT while one cell is left on; else null. */
  readonly hint: string | null;
}

/** One choice of 活動量 or 速度: a radio button. */
export interface ChoiceOptionView<V extends string> {
  /** The English code it saves. */
  readonly code: V;
  /** How the page words it. */
  readonly label: string;
  /** What a screen reader names it by, the field and character included. */
  readonly ariaLabel: string;
  readonly checked: boolean;
}

/** 活動量 or 速度: three radio buttons. */
interface ChoiceFieldOf<
  P extends 'wanderActivity' | 'wanderSpeed',
> extends FixedFieldBase {
  readonly param: P;
  readonly options: readonly ChoiceOptionView<NonNullable<DraftValue<P>>>[];
}

export type ChoiceFieldView =
  | ChoiceFieldOf<'wanderActivity'>
  | ChoiceFieldOf<'wanderSpeed'>;

export type FixedFieldView =
  | ScaleFieldView
  | ToggleFieldView
  | AreasFieldView
  | ChoiceFieldView;

/** Fields every pack parameter's field has (Story 5.2). */
interface ParamFieldBase {
  /** Its declaration: editParamDraft snaps a number onto its grid. */
  readonly decl: ParamDecl;
  /** Unique on the page: the input's id (its source line's id builds on it). */
  readonly id: string;
  /** The declared label, isolated (isolatedName). */
  readonly label: string;
  /** What a screen reader names it by, the character included. */
  readonly ariaLabel: string;
  /** Where the shown value comes from: 我的設定 or 角色包建議. */
  readonly source: ParamSource;
  /** sourceText. */
  readonly sourceText: string;
  /** The draft changes what is kept: 儲存 saves it. */
  readonly unsaved: boolean;
  /** 還原預設 can be pressed: the shown value is the user's. */
  readonly canReset: boolean;
  /** What a screen reader names 還原預設 by, the field and character included. */
  readonly resetAriaLabel: string;
}

/** A `bool` parameter: a checkbox. */
export interface ParamToggleView extends ParamFieldBase {
  readonly control: 'toggle';
  readonly checked: boolean;
}

/** An `int` or `number` parameter: a slider, its value beside it. */
export interface ParamRangeView extends ParamFieldBase {
  readonly control: 'range';
  readonly min: number;
  readonly max: number;
  /** The declared step (an `int`'s defaults to 1); `any` for a `number` with none. */
  readonly step: number | 'any';
  readonly value: number;
  /** The value as the page shows it, beside the slider and to a screen reader. */
  readonly valueText: string;
}

/** One option of a `choice` parameter's drop-down. */
export interface ParamSelectOptionView {
  /** The option's `value`, which is saved. */
  readonly value: string;
  /** Its declared label, isolated (isolatedName). */
  readonly label: string;
}

/** A `choice` parameter: a drop-down of its options, in declared order. */
export interface ParamSelectView extends ParamFieldBase {
  readonly control: 'select';
  /** The `value` of the option shown. */
  readonly value: string;
  readonly options: readonly ParamSelectOptionView[];
}

/** The pixel size of the box an asset option's thumbnail fits in. */
export const ASSET_THUMBNAIL_SIZE = 48;

/**
 * How to show only `frame` of an image (a spritesheet's first frame) in a
 * box of ASSET_THUMBNAIL_SIZE: a box `width` × `height` pixels, clipping
 * the image at its own size moved by −x, −y and then scaled by `scale`.
 * StageView carries no image size, so it cannot be done with the image's
 * width and height.
 */
export interface ThumbnailCrop {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/** What an asset option is shown with. */
export interface AssetThumbnailView {
  /** The `pack://` URL of its image. */
  readonly url: string;
  /** null: the whole image, fit in the box. */
  readonly crop: ThumbnailCrop | null;
}

/** One option of an `asset` parameter: a radio button. */
export interface AssetOptionView {
  /** The asset key, which is saved and shown as its text. */
  readonly key: string;
  /** What a screen reader names it by, the field and character included. */
  readonly ariaLabel: string;
  readonly checked: boolean;
  /** null: main could not make one (the key is shown alone). */
  readonly thumbnail: AssetThumbnailView | null;
}

/** An `asset` parameter: radio buttons of its declared options, in order. */
export interface ParamAssetView extends ParamFieldBase {
  readonly control: 'asset';
  readonly options: readonly AssetOptionView[];
}

/** One field of 角色包參數, by the declaration's type. */
export type PackParamFieldView =
  | ParamToggleView
  | ParamRangeView
  | ParamSelectView
  | ParamAssetView;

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

const FIELD_LABELS: Readonly<Record<EditableParam, string>> = Object.freeze({
  scale: SCALE_LABEL,
  inPool: IN_POOL_LABEL,
  badges: BADGES_LABEL,
  wanderEnabled: WANDER_ENABLED_LABEL,
  wanderAreas: WANDER_AREAS_LABEL,
  wanderActivity: WANDER_ACTIVITY_LABEL,
  wanderSpeed: WANDER_SPEED_LABEL,
});

/** What a screen reader names a choice or cell by: `活動量：高，<character>`. */
function choiceAriaLabel(
  label: string,
  choice: string,
  character: string,
): string {
  return `${label}：${choice}，${character}`;
}

/** The 偏好區域 grid with `areas` on, for the character `character`. */
function areaCells(
  areas: readonly number[],
  character: string,
): readonly AreaCellView[] {
  return WANDER_AREA_NAMES.map((name, cell) => {
    const pressed = areas.includes(cell);
    return {
      cell,
      name,
      ariaLabel: choiceAriaLabel(WANDER_AREAS_LABEL, name, character),
      pressed,
      disabled: pressed && areas.length === 1,
    };
  });
}

/** The radio buttons of `codes`, worded by `texts`, `value` checked. */
function choiceOptions<V extends string>(
  codes: readonly V[],
  texts: Readonly<Record<V, string>>,
  value: unknown,
  label: string,
  character: string,
): readonly ChoiceOptionView<V>[] {
  return codes.map((code) => ({
    code,
    label: texts[code],
    ariaLabel: choiceAriaLabel(label, texts[code], character),
    checked: code === value,
  }));
}

/** A slider's value as the page shows it: `4`, `0.3`. */
export function paramValueText(value: number): string {
  return String(value);
}

/**
 * How to show `thumbnail`: whole (no frame), or only its frame, scaled to
 * fit ASSET_THUMBNAIL_SIZE.
 */
function thumbnailView(thumbnail: StageAssetThumbnail): AssetThumbnailView {
  const { frame } = thumbnail;
  if (frame === null) {
    return { url: thumbnail.url, crop: null };
  }
  const scale = ASSET_THUMBNAIL_SIZE / Math.max(frame.w, frame.h);
  return {
    url: thumbnail.url,
    crop: {
      width: frame.w * scale,
      height: frame.h * scale,
      scale,
      x: frame.x,
      y: frame.y,
    },
  };
}

/** The thumbnail main made for asset `key` of `character`, if any. */
function thumbnailOf(
  character: StageCharacter,
  key: string,
): AssetThumbnailView | null {
  const thumbnails = character.assetThumbnails;
  if (thumbnails === undefined || !Object.hasOwn(thumbnails, key)) {
    return null;
  }
  return thumbnailView(thumbnails[key] as StageAssetThumbnail);
}

/** The field of the pack parameter `decl`, showing `shown`. */
function paramFieldOf(
  decl: ParamDecl,
  shown: ShownParam,
  character: StageCharacter,
  characterName: string,
): PackParamFieldView {
  const label = isolatedName(decl.label);
  const base = {
    decl,
    id: `character-param-${decl.key}`,
    label,
    ariaLabel: `${label}：${characterName}`,
    source: shown.source,
    sourceText: sourceText(shown.source, shown.changed),
    unsaved: shown.changed,
    canReset: shown.source === 'user',
    resetAriaLabel: `${RESET_LABEL}：${label}，${characterName}`,
  };
  switch (decl.type) {
    case 'bool':
      return { ...base, control: 'toggle', checked: shown.value === true };
    case 'int':
    case 'number': {
      const { min, max, step } = gridOf(decl);
      const value =
        typeof shown.value === 'number' ? shown.value : decl.default;
      return {
        ...base,
        control: 'range',
        min,
        max,
        step: step ?? 'any',
        value,
        valueText: paramValueText(value),
      };
    }
    case 'choice':
      return {
        ...base,
        control: 'select',
        value: String(shown.value),
        options: decl.options.map((option) => ({
          value: option.value,
          label: isolatedName(option.label),
        })),
      };
    case 'asset':
      return {
        ...base,
        control: 'asset',
        options: decl.options.map((key) => ({
          key,
          ariaLabel: choiceAriaLabel(label, key, characterName),
          checked: key === shown.value,
          thumbnail: thumbnailOf(character, key),
        })),
      };
  }
}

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

// ---------------------------------------------------------------------------
// 在畫面上預覽 (Story 5.3).

/** What the panel wants main's demo mode to hold, worked out at each render. */
export interface PreviewDraftSync {
  /**
   * The editing page's previewDraft; null off that page, or while demo
   * mode does not play its character.
   */
  readonly draft: DemoDraft | null;
  /**
   * StageView disagrees with `draft` while demo mode plays the page's
   * character: no `demo.preview` for a draft (main dropped it, as it does
   * when demo mode goes off), or one for none.
   */
  readonly stale: boolean;
}

const NO_PREVIEW_DRAFT: PreviewDraftSync = Object.freeze({
  draft: null,
  stale: false,
});

/**
 * The draft main's demo mode is to hold for the panel showing `target`
 * (panelNavigation's `shown`) with `draft`: the editing page's previewDraft
 * (characterEditView); null on another page, with no StageView yet, or
 * while demo mode does not play the page's character.
 */
export function characterPreviewSync(
  view:
    | (Pick<StageView, 'packs' | 'characters' | 'demo'> & {
        readonly settings: Pick<SettingsState, 'rev'>;
      })
    | null,
  target: PanelTarget,
  draft: CharacterDraft | null,
): PreviewDraftSync {
  if (view === null || target.page !== 'character') {
    return NO_PREVIEW_DRAFT;
  }
  const page = characterEditView(view, target.character, draft);
  if (page.kind !== 'ready' || page.preview.kind !== 'previewing') {
    return NO_PREVIEW_DRAFT;
  }
  const shown = view.demo?.preview ?? null;
  return {
    draft: page.previewDraft,
    stale: (page.previewDraft === null) !== (shown === null),
  };
}

/** `window.awp.demo`, as far as the page needs it. */
export interface CharacterPreviewApi {
  pickCharacter(characterKey: CharacterKey): Promise<IpcResult<null>>;
  pickState(state: StateCode): Promise<IpcResult<null>>;
  stop(): Promise<IpcResult<null>>;
  setDraft(draft: DemoDraft | null): Promise<IpcResult<null>>;
}

export interface PreviewDraftSender {
  /**
   * Follows the panel (characterPreviewSync, after each render): sends
   * `draft` when it differs from the last one sent, and again when
   * StageView starts to disagree with it (`stale`). One request at a time:
   * what is asked for meanwhile goes once it is answered, only the latest.
   * A failure is logged, not retried; the next change sends again.
   */
  follow(sync: PreviewDraftSync): void;
}

/**
 * The panel's sender of the editing page's draft to main (`demo:set-draft`).
 * At the start main is taken to hold none: it drops the draft when the
 * panel closes. Never rejects, whatever `api` or `logError` do.
 */
export function createPreviewDraftSender(
  api: Pick<CharacterPreviewApi, 'setDraft'>,
  logError: (message: string, ...details: unknown[]) => void = console.error,
): PreviewDraftSender {
  let wanted: DemoDraft | null = null;
  let wantedText = 'null';
  let sentText = 'null';
  /** Send `wanted` even if it was sent last: StageView lost it. */
  let again = false;
  let wasStale = false;
  let sending = false;

  async function pump(): Promise<void> {
    sending = true;
    try {
      while (again || wantedText !== sentText) {
        again = false;
        const draft = wanted;
        sentText = wantedText;
        try {
          const result = await api.setDraft(draft);
          if (!result.ok) {
            logError(
              `[panels] demo:set-draft: ${result.error.code}: ${result.error.message}`,
            );
          }
        } catch (thrown) {
          // setDraft rejected or threw, or logError threw.
          try {
            logError('[panels] demo:set-draft failed', thrown);
          } catch {
            // Nowhere left to report it; the next draft still goes.
          }
        }
      }
    } finally {
      sending = false;
    }
  }

  return {
    follow({ draft, stale }) {
      wanted = draft;
      wantedText = JSON.stringify(draft);
      if (stale && !wasStale) {
        again = true;
      }
      wasStale = stale;
      if (!sending && (again || wantedText !== sentText)) {
        void pump();
      }
    },
  };
}

/** Which of the preview bar's requests failed. */
export type CharacterPreviewKind = 'preview' | 'state' | 'stop';

/** What the bar says when a request fails, before its code and message. */
export const CHARACTER_PREVIEW_FAILURES: Readonly<
  Record<CharacterPreviewKind, string>
> = Object.freeze({
  preview: '無法在畫面上預覽',
  state: '無法切換預覽的狀態',
  stop: '無法結束預覽',
});

/** What the bar shows when `kind` fails (`error` undefined: the call threw). */
export function previewErrorText(
  kind: CharacterPreviewKind,
  error: IpcError | undefined,
): string {
  return patchErrorText(error, CHARACTER_PREVIEW_FAILURES[kind]);
}

/** What the preview bar shows around its controls. */
export interface CharacterPreviewState {
  /** A request is on its way: the bar's controls are disabled. */
  readonly sending: boolean;
  /** Why the last request failed, or null. */
  readonly error: string | null;
}

export const IDLE_CHARACTER_PREVIEW: CharacterPreviewState = Object.freeze({
  sending: false,
  error: null,
});

export interface CharacterPreviewActions {
  /**
   * 在畫面上預覽: demo mode plays `key` from 休息中, turned on (the stage
   * cleared) if it is off, in place of another character if it plays one.
   */
  preview(key: CharacterKey): Promise<void>;
  /** The drop-down: the demo session shows `state`. */
  pickState(state: StateCode): Promise<void>;
  /** 結束預覽: demo mode off, as the tray's 關閉. */
  stop(): Promise<void>;
}

/**
 * The preview bar's logic. `api` is `window.awp.demo`; `onState` hears
 * `sending`, then the outcome. A request is sent unless one is still on
 * its way. What the bar shows comes back through StageView's `demo`
 * (AD-20), never from the reply. Never rejects.
 */
export function createCharacterPreviewActions(
  api: Pick<CharacterPreviewApi, 'pickCharacter' | 'pickState' | 'stop'>,
  onState: (state: CharacterPreviewState) => void,
  logError: (message: string, ...details: unknown[]) => void = console.error,
): CharacterPreviewActions {
  let sending = false;

  async function send(
    kind: CharacterPreviewKind,
    channel: string,
    call: () => Promise<IpcResult<null>>,
  ): Promise<void> {
    if (sending) {
      return;
    }
    sending = true;
    let error: string | null = null;
    try {
      onState({ sending: true, error: null });
      const result = await call();
      if (!result.ok) {
        error = previewErrorText(kind, result.error);
        logError(
          `[panels] ${channel}: ${result.error.code}: ${result.error.message}`,
        );
      }
    } catch (thrown) {
      // The call rejected, or onState or logError threw.
      error ??= previewErrorText(kind, undefined);
      try {
        logError(`[panels] ${channel} failed`, thrown);
      } catch {
        // Nowhere left to report it; the outcome still goes to onState.
      }
    } finally {
      // Whatever threw above, the next press must not be ignored.
      sending = false;
      try {
        onState({ sending: false, error });
      } catch {
        // The page could not take the outcome; the press still resolves.
      }
    }
  }

  return {
    preview: (key) =>
      send('preview', 'demo:pick-character', () => api.pickCharacter(key)),
    pickState: (state) =>
      send('state', 'demo:pick-state', () => api.pickState(state)),
    stop: () => send('stop', 'demo:stop', () => api.stop()),
  };
}
