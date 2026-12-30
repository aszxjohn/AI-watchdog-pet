/**
 * The 角色編輯 page's draft, and how what the user enters becomes a value
 * in it: 大小 in percent, the 偏好區域 cells in order, a slider's value
 * kept on its parameter's grid. No React and no DOM types, so it is
 * unit-tested under Node.
 *
 * What the user changes, 還原預設 included, is a draft the page keeps for
 * one character (CharacterDraft) until 儲存 or 放棄修改. 偏好區域 is kept in
 * cell order, and a draft with the saved cells in another order changes
 * nothing.
 */
import {
  FIXED_PARAM_DEFAULTS,
  FLOAT_TOLERANCE,
  INT_PARAM_DEFAULT_STEP,
  SCALE_GRID,
  type ParamDecl,
  type ParamValue,
} from '../../shared/pack-api';
import type { CharacterKey } from '../../shared/packs';
import type { SetFixedOp } from '../../shared/settings';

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

/** `areas` in cell order, each cell once, as a new list. */
export function sortedAreas(areas: readonly number[]): number[] {
  return [...new Set(areas)].sort((a, b) => a - b);
}

/** Whether `a` and `b` hold the same cells, whatever their order. */
export function sameAreas(a: readonly number[], b: readonly number[]): boolean {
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
export function gridOf(decl: Extract<ParamDecl, { type: 'int' | 'number' }>): {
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
