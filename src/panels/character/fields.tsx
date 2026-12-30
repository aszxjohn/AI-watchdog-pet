/**
 * What a field of the 角色編輯 page is drawn with: a checkbox, a slider with
 * its value beside it, radio buttons, the 偏好區域 grid, a drop-down, and
 * the line that puts one of them beside where its value comes from and
 * 還原預設. Each only draws what it is given; which field gets which, and
 * what a change does to the draft, is CharacterEditForm.tsx's.
 *
 * They are components of this module and not functions inside the form:
 * a component made inside another's render is a new one every time, so
 * React would take its input out of the page and put another in, and a
 * slider would let go of the pointer in the middle of a drag.
 */
import type { ReactElement } from 'react';
import { toggledAreas } from './draft';
import type {
  AreasFieldView,
  AssetThumbnailView,
  FixedFieldView,
  ParamSelectView,
} from './field-views';
import { RESET_LABEL } from './texts';

/**
 * An asset option's thumbnail: the whole image fit in its box, or only
 * the frame `crop` names (the image at its own size, moved and scaled
 * inside a box that clips it). Decorative: the radio button names the
 * option.
 */
function AssetThumbnail({ thumbnail }: { thumbnail: AssetThumbnailView }) {
  const { crop } = thumbnail;
  if (crop === null) {
    return (
      <img className="character-asset-thumbnail" src={thumbnail.url} alt="" />
    );
  }
  return (
    <span className="character-asset-thumbnail">
      <span
        className="character-asset-crop"
        style={{ width: crop.width, height: crop.height }}
      >
        <img
          src={thumbnail.url}
          alt=""
          style={{
            transform: `scale(${crop.scale}) translate(${-crop.x}px, ${-crop.y}px)`,
          }}
        />
      </span>
    </span>
  );
}

/**
 * A checkbox with its label: 加入池子, 名牌與標記, 是否遊走, or a pack's
 * `bool` parameter. `onChange` is given the value a click asks for.
 */
export function ToggleControl({
  id,
  label,
  ariaLabel,
  checked,
  sourceId,
  onChange,
}: {
  id: string;
  label: string;
  ariaLabel: string;
  checked: boolean;
  /** The id of the field's source line. */
  sourceId: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="pack-checkbox character-toggle">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        aria-label={ariaLabel}
        aria-describedby={sourceId}
        onChange={() => {
          onChange(!checked);
        }}
      />
      <span>{label}</span>
    </label>
  );
}

/**
 * A slider under its label, its value beside it: 大小, or a pack's `int`
 * or `number` parameter. `onChange` is given where the slider was put.
 */
export function RangeControl({
  id,
  label,
  ariaLabel,
  min,
  max,
  step,
  value,
  valueText,
  sourceId,
  onChange,
}: {
  id: string;
  label: string;
  ariaLabel: string;
  min: number;
  max: number;
  /** `any`: the slider moves freely. */
  step: number | 'any';
  value: number;
  /** The value as the page words it, beside the slider and to a screen reader. */
  valueText: string;
  /** The id of the field's source line. */
  sourceId: string;
  onChange: (value: number) => void;
}) {
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <span className="character-scale">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={ariaLabel}
          aria-valuetext={valueText}
          aria-describedby={sourceId}
          onChange={(event) => {
            onChange(Number(event.target.value));
          }}
        />
        {/* The slider's aria-valuetext says it already. */}
        <output htmlFor={id} aria-hidden="true">
          {valueText}
        </output>
      </span>
    </>
  );
}

/** One radio button of a RadioControl. */
interface RadioOption<V extends string> {
  /** What choosing it gives `onChange`. */
  readonly value: V;
  /** The text beside the button. */
  readonly text: string;
  /** What a screen reader names it by, the field and character included. */
  readonly ariaLabel: string;
  readonly checked: boolean;
  /** An asset option's picture, when there is one. */
  readonly thumbnail?: AssetThumbnailView | null;
}

/**
 * Radio buttons in one group: 活動量 or 速度 (`character-choices`), or a
 * pack's `asset` parameter, each option with its thumbnail when it has
 * one (`character-assets`). `onChange` is given the option chosen.
 */
export function RadioControl<V extends string>({
  id,
  label,
  ariaLabel,
  sourceId,
  groupClass,
  optionClass,
  options,
  onChange,
}: {
  /** The group's id, and the name its buttons share. */
  id: string;
  label: string;
  ariaLabel: string;
  /** The id of the field's source line. */
  sourceId: string;
  groupClass: 'character-choices' | 'character-assets';
  optionClass: 'character-choice' | 'character-asset';
  options: readonly RadioOption<V>[];
  onChange: (value: V) => void;
}) {
  return (
    <>
      {/* The group's aria-label names the field and character. */}
      <span aria-hidden="true">{label}</span>
      <span
        id={id}
        role="radiogroup"
        className={groupClass}
        aria-label={ariaLabel}
        aria-describedby={sourceId}
      >
        {options.map((option) => (
          <label key={option.value} className={optionClass}>
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={option.checked}
              aria-label={option.ariaLabel}
              onChange={() => {
                onChange(option.value);
              }}
            />
            {option.thumbnail === undefined ||
            option.thumbnail === null ? null : (
              <AssetThumbnail thumbnail={option.thumbnail} />
            )}
            <span>{option.text}</span>
          </label>
        ))}
      </span>
    </>
  );
}

/**
 * 偏好區域: the 3 × 3 grid of toggle buttons, with its hint while one cell
 * is left on. `onChange` is given the cells on after a press
 * (toggledAreas).
 */
export function AreasControl({
  entry,
  sourceId,
  onChange,
}: {
  entry: AreasFieldView;
  /** The id of the field's source line. */
  sourceId: string;
  onChange: (areas: number[]) => void;
}) {
  const hintId = `${entry.id}-hint`;
  return (
    <>
      {/* The group's aria-label names the field and character. */}
      <span aria-hidden="true">{entry.label}</span>
      <span className="character-areas-cell">
        <span
          id={entry.id}
          role="group"
          className="character-areas"
          aria-label={entry.ariaLabel}
          aria-describedby={
            entry.hint === null ? sourceId : `${sourceId} ${hintId}`
          }
        >
          {entry.cells.map((cell) => (
            <button
              key={cell.cell}
              type="button"
              aria-pressed={cell.pressed}
              aria-label={cell.ariaLabel}
              disabled={cell.disabled}
              onClick={() => {
                onChange(toggledAreas(entry.areas, cell.cell));
              }}
            >
              {cell.name}
            </button>
          ))}
        </span>
        {entry.hint === null ? null : (
          <span id={hintId} className="character-hint">
            {entry.hint}
          </span>
        )}
      </span>
    </>
  );
}

/**
 * A drop-down under its label: a pack's `choice` parameter. `onChange` is
 * given the `value` of the option picked.
 */
export function SelectControl({
  entry,
  sourceId,
  onChange,
}: {
  entry: ParamSelectView;
  /** The id of the field's source line. */
  sourceId: string;
  onChange: (value: string) => void;
}) {
  return (
    <>
      <label htmlFor={entry.id}>{entry.label}</label>
      <select
        id={entry.id}
        className="character-select"
        value={entry.value}
        aria-label={entry.ariaLabel}
        aria-describedby={sourceId}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        {entry.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </>
  );
}

/**
 * One field's line: its control (`children`, given the id of the source
 * line so the control can point at it), where its value comes from, and
 * 還原預設 (`onReset`). A pack parameter's field has the same five of
 * `entry` as a fixed one.
 */
export function FieldLine({
  entry,
  onReset,
  children,
}: {
  entry: Pick<
    FixedFieldView,
    'id' | 'unsaved' | 'sourceText' | 'canReset' | 'resetAriaLabel'
  >;
  onReset: () => void;
  children: (sourceId: string) => ReactElement;
}) {
  // `_` is not in ID_PATTERN: no pack parameter key can make a field id
  // (`character-param-<key>`) equal to another field's source line id.
  const sourceId = `${entry.id}_source`;
  return (
    <div className="character-field">
      {children(sourceId)}
      <span
        id={sourceId}
        className={
          entry.unsaved ? 'character-source is-unsaved' : 'character-source'
        }
      >
        {entry.sourceText}
      </span>
      <button
        type="button"
        disabled={!entry.canReset}
        aria-label={entry.resetAriaLabel}
        onClick={onReset}
      >
        {RESET_LABEL}
      </button>
    </div>
  );
}
