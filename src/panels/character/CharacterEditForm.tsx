/**
 * The 角色編輯 page's form: the fixed parameters, the pack's parameters and
 * the 儲存 they share. What it shows is view.ts's, what an edit does to
 * the draft is draft.ts's and what 儲存 does is save.ts's; this file keeps
 * the save's state, says which control each field gets (fields.tsx draws
 * them) and what a change to it does.
 */
import { useMemo, useState, type FormEvent, type ReactElement } from 'react';
import type { ParamDecl, ParamValue } from '../../shared/pack-api';
import type { PanelsApi } from '../../shared/preload-api';
import { SAVE_LABEL } from '../timing-fields';
import {
  editDraft,
  editParamDraft,
  SCALE_PERCENT,
  scaleFromPercent,
  type CharacterDraft,
  type DraftValue,
  type EditableParam,
} from './draft';
import type { FixedFieldView, PackParamFieldView } from './field-views';
import {
  AreasControl,
  FieldLine,
  RadioControl,
  RangeControl,
  SelectControl,
  ToggleControl,
} from './fields';
import {
  createCharacterEditActions,
  IDLE_CHARACTER_EDIT_ACTIONS,
  type CharacterEditActionState,
} from './save';
import {
  DISCARD_LABEL,
  FIXED_PARAMS_HEADING,
  PACK_PARAMS_HEADING,
} from './texts';
import type { CharacterEditView } from './view';

/** Changes the page's draft; given the draft as it is now. */
export type DraftUpdate = (
  update: (draft: CharacterDraft | null) => CharacterDraft | null,
) => void;

/**
 * 角色編輯's form, both halves and their shared 儲存: 固定參數 (大小, 加入池子,
 * 名牌與標記, 是否遊走, 偏好區域 (a 3 × 3 grid of toggle buttons), 活動量 and
 * 速度 (radio buttons)) of the character on the page, and under them
 * 角色包參數 (Story 5.2): one field per
 * parameter the manifest declares, by type (a checkbox, a slider with its
 * value, a drop-down, or radio buttons of asset keys with thumbnails), or
 * 這個角色沒有可調整的參數. Each field has where its value comes from and
 * 還原預設; then 儲存 and 放棄修改 for both halves. What each shows, which
 * draft is a change and the one patch 儲存 sends is characterEditView; the
 * 儲存 logic (everything disabled until main answers, a failure or the
 * not-saved notice shown, the draft kept unless main applied it) is
 * createCharacterEditActions. Keyed by the character, so a save's outcome
 * does not carry over to another one.
 */
export function CharacterEditForm({
  awp,
  view,
  draft,
  onDraft,
  asking,
}: {
  awp: PanelsApi | undefined;
  view: Extract<CharacterEditView, { kind: 'ready' }>;
  draft: CharacterDraft | null;
  onDraft: DraftUpdate;
  asking: boolean;
}) {
  const [state, setState] = useState<CharacterEditActionState>(
    IDLE_CHARACTER_EDIT_ACTIONS,
  );
  const actions = useMemo(
    () =>
      awp === undefined
        ? undefined
        : createCharacterEditActions(
            { patch: (patch) => awp.settings.patch(patch) },
            setState,
          ),
    [awp],
  );
  const disabled = state.saving || actions === undefined || asking;
  const { key, patch } = view;

  /** A new edit: the last save's outcome no longer describes the fields. */
  function forgetOutcome() {
    // A save on its way keeps its state.
    setState((previous) =>
      previous.saving ? previous : IDLE_CHARACTER_EDIT_ACTIONS,
    );
  }

  function edit<P extends EditableParam>(param: P, value: DraftValue<P>) {
    onDraft((previous) => editDraft(previous, key, param, value));
    forgetOutcome();
  }

  /** A pack parameter changed (null: 還原預設). */
  function editParam(decl: ParamDecl, value: ParamValue | null) {
    onDraft((previous) => editParamDraft(previous, key, decl, value));
    forgetOutcome();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (patch === null) {
      return;
    }
    const sent = draft;
    void actions?.save(patch).then((applied) => {
      if (applied) {
        // Only the draft sent: by now it may have been dropped and a new
        // one started, for this character or another.
        onDraft((previous) => (previous === sent ? null : previous));
      }
    });
  }

  /** The field's control; `sourceId` is its source line's id. */
  function control(entry: FixedFieldView, sourceId: string): ReactElement {
    switch (entry.param) {
      case 'scale':
        return (
          <RangeControl
            id={entry.id}
            label={entry.label}
            ariaLabel={entry.ariaLabel}
            min={SCALE_PERCENT.min}
            max={SCALE_PERCENT.max}
            step={SCALE_PERCENT.step}
            value={entry.percent}
            valueText={entry.valueText}
            sourceId={sourceId}
            onChange={(percent) => {
              edit('scale', scaleFromPercent(percent));
            }}
          />
        );
      case 'inPool':
      case 'badges':
      case 'wanderEnabled':
        return (
          <ToggleControl
            id={entry.id}
            label={entry.label}
            ariaLabel={entry.ariaLabel}
            checked={entry.checked}
            sourceId={sourceId}
            onChange={(checked) => {
              edit(entry.param, checked);
            }}
          />
        );
      case 'wanderAreas':
        return (
          <AreasControl
            entry={entry}
            sourceId={sourceId}
            onChange={(areas) => {
              edit('wanderAreas', areas);
            }}
          />
        );
      case 'wanderActivity':
      case 'wanderSpeed':
        return (
          <RadioControl
            id={entry.id}
            label={entry.label}
            ariaLabel={entry.ariaLabel}
            sourceId={sourceId}
            groupClass="character-choices"
            optionClass="character-choice"
            options={entry.options.map((option) => ({
              value: option.code,
              text: option.label,
              ariaLabel: option.ariaLabel,
              checked: option.checked,
            }))}
            onChange={(code) => {
              edit(entry.param, code);
            }}
          />
        );
      default: {
        // A field added to FixedFieldView must be handled above.
        const unreachable: never = entry;
        return unreachable;
      }
    }
  }

  /** A pack parameter's control; `sourceId` is its source line's id. */
  function paramControl(
    entry: PackParamFieldView,
    sourceId: string,
  ): ReactElement {
    switch (entry.control) {
      case 'toggle':
        return (
          <ToggleControl
            id={entry.id}
            label={entry.label}
            ariaLabel={entry.ariaLabel}
            checked={entry.checked}
            sourceId={sourceId}
            onChange={(checked) => {
              editParam(entry.decl, checked);
            }}
          />
        );
      case 'range':
        return (
          <RangeControl
            id={entry.id}
            label={entry.label}
            ariaLabel={entry.ariaLabel}
            min={entry.min}
            max={entry.max}
            step={entry.step}
            value={entry.value}
            valueText={entry.valueText}
            sourceId={sourceId}
            onChange={(value) => {
              editParam(entry.decl, value);
            }}
          />
        );
      case 'select':
        return (
          <SelectControl
            entry={entry}
            sourceId={sourceId}
            onChange={(value) => {
              editParam(entry.decl, value);
            }}
          />
        );
      case 'asset':
        return (
          <RadioControl
            id={entry.id}
            label={entry.label}
            ariaLabel={entry.ariaLabel}
            sourceId={sourceId}
            groupClass="character-assets"
            optionClass="character-asset"
            options={entry.options.map((option) => ({
              value: option.key,
              text: option.key,
              ariaLabel: option.ariaLabel,
              checked: option.checked,
              thumbnail: option.thumbnail,
            }))}
            onChange={(key) => {
              editParam(entry.decl, key);
            }}
          />
        );
      default: {
        // A field added to PackParamFieldView must be handled above.
        const unreachable: never = entry;
        return unreachable;
      }
    }
  }

  return (
    <section className="setting character-fixed">
      <form onSubmit={submit} noValidate>
        <fieldset disabled={disabled}>
          <legend>{FIXED_PARAMS_HEADING}</legend>
          {view.fields.map((entry) => (
            <FieldLine
              key={entry.id}
              entry={entry}
              onReset={() => {
                edit(entry.param, null);
              }}
            >
              {(sourceId) => control(entry, sourceId)}
            </FieldLine>
          ))}
        </fieldset>
        <fieldset disabled={disabled} className="character-pack-params">
          <legend>{PACK_PARAMS_HEADING}</legend>
          {view.paramsEmptyText === null ? null : (
            <p className="coming-soon">{view.paramsEmptyText}</p>
          )}
          {view.paramFields.map((entry) => (
            <FieldLine
              key={entry.id}
              entry={entry}
              onReset={() => {
                editParam(entry.decl, null);
              }}
            >
              {(sourceId) => paramControl(entry, sourceId)}
            </FieldLine>
          ))}
        </fieldset>
        <div className="character-edit-actions">
          <button type="submit" disabled={disabled || patch === null}>
            {SAVE_LABEL}
          </button>
          <button
            type="button"
            disabled={disabled || !view.unsaved}
            onClick={() => {
              onDraft((previous) => (previous?.key === key ? null : previous));
              forgetOutcome();
            }}
          >
            {DISCARD_LABEL}
          </button>
        </div>
      </form>
      {state.outcome === null ? null : state.outcome.kind === 'error' ? (
        <p className="setting-error" role="alert">
          {state.outcome.text}
        </p>
      ) : (
        <p
          className={
            state.outcome.kind === 'saved'
              ? 'setting-status'
              : 'setting-status is-warning'
          }
          role="status"
        >
          {state.outcome.text}
        </p>
      )}
    </section>
  );
}
