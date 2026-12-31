/**
 * What one field of the 角色編輯 page shows: its control, its value and
 * where that comes from. No React and no DOM types, so it is unit-tested
 * under Node.
 *
 * - The fields (the page's upper half): 大小 (a slider over SCALE_GRID in
 *   percent: 50% to 200%, steps of 10%), 加入池子 and 名牌與標記
 *   (checkboxes), and the wander preference (Story 5.1's second half):
 *   是否遊走 (a checkbox), 偏好區域 (a 3 × 3 grid of toggle buttons, at
 *   least one cell on), 活動量 and 速度 (three choices each). Each shows
 *   its value and where it comes from (我的設定, 角色包建議 or 舞台預設);
 *   還原預設 can be pressed while that is 我的設定.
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
 */
import type { ParamDecl } from '../../shared/pack-api';
import type {
  FixedSource,
  ParamSource,
  StageAssetThumbnail,
  StageCharacter,
} from '../../shared/stage-view';
import { isolatedName } from '../pack-import';
import { IN_POOL_LABEL } from '../pack-list';
import { gridOf, type DraftValue, type EditableParam } from './draft';
import {
  BADGES_LABEL,
  RESET_LABEL,
  SCALE_LABEL,
  sourceText,
  WANDER_ACTIVITY_LABEL,
  WANDER_AREA_NAMES,
  WANDER_AREAS_LABEL,
  WANDER_ENABLED_LABEL,
  WANDER_SPEED_LABEL,
} from './texts';
import type { ShownParam } from './values';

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

export const FIELD_LABELS: Readonly<Record<EditableParam, string>> =
  Object.freeze({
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
export function areaCells(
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
export function choiceOptions<V extends string>(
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
export function paramFieldOf(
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
