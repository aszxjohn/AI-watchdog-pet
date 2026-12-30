/**
 * The 舞台設定 page's 計時 section. The logic is timing-fields.ts; this file
 * keeps the drafts and renders it.
 */
import { useMemo, useState, type FormEvent } from 'react';
import type { PanelsApi } from '../shared/preload-api';
import type { SettingsState } from '../shared/settings';
import {
  createTimingSaver,
  IDLE_TIMING_SAVE,
  SAVE_LABEL,
  TIMING_HEADING,
  timingForm,
  type TimingDrafts,
  type TimingSaveState,
} from './timing-fields';

/**
 * 舞台設定 › 計時: the three timings a user may change, each with its unit
 * and range. The logic (what the fields show, which drafts are changes or
 * invalid, the one patch 儲存 sends, the fields and 儲存 disabled until
 * main answers) is in timing-fields.ts; this keeps the drafts and renders
 * it. The drafts are dropped once main applied them, and whenever the page
 * goes away unsaved (nothing holds the panel open).
 */
export function TimingSettings({
  awp,
  settings,
}: {
  awp: PanelsApi | undefined;
  settings: SettingsState;
}) {
  const [drafts, setDrafts] = useState<TimingDrafts>({});
  const [state, setState] = useState<TimingSaveState>(IDLE_TIMING_SAVE);
  const saver = useMemo(
    () =>
      awp === undefined
        ? undefined
        : createTimingSaver((patch) => awp.settings.patch(patch), setState),
    [awp],
  );
  const form = timingForm(settings, drafts);
  const disabled = state.saving || saver === undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void saver?.save(settings, drafts).then((applied) => {
      if (applied) {
        setDrafts({});
      }
    });
  }

  return (
    <section className="setting timing">
      <form onSubmit={submit} noValidate>
        <fieldset disabled={disabled}>
          <legend>{TIMING_HEADING}</legend>
          {form.fields.map((field) => {
            const id = `timing-${field.field}`;
            return (
              <div key={field.field} className="timing-field">
                <label htmlFor={id}>{field.label}</label>
                <input
                  id={id}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={field.text}
                  aria-invalid={field.error !== null}
                  aria-describedby={`${id}-unit ${id}-range${field.error === null ? '' : ` ${id}-error`}`}
                  onChange={(event) => {
                    const text = event.target.value;
                    setDrafts((previous) => ({
                      ...previous,
                      [field.field]: text,
                    }));
                    // A new edit: the last save's outcome no longer
                    // describes the fields. A save on its way keeps its state.
                    setState((previous) =>
                      previous.saving ? previous : IDLE_TIMING_SAVE,
                    );
                  }}
                />
                <span id={`${id}-unit`} className="timing-unit">
                  {field.unit}
                </span>
                <span id={`${id}-range`} className="hint">
                  {field.range}
                </span>
                {field.error === null ? null : (
                  <p id={`${id}-error`} className="timing-error">
                    {field.error}
                  </p>
                )}
              </div>
            );
          })}
          <button type="submit" disabled={disabled || form.patch === null}>
            {SAVE_LABEL}
          </button>
        </fieldset>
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
