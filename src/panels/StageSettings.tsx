/**
 * The 舞台設定 page: it lists the displays for the canvas and the detection
 * timings (計時, TimingSettings.tsx). The logic is display-options.ts; this
 * file only renders it.
 */
import { useMemo, useState } from 'react';
import type { PanelsApi } from '../shared/preload-api';
import type { StageViewSnapshot } from '../shared/stage-view';
import {
  createDisplayChooser,
  displayChoices,
  IDLE_DISPLAY_CHOICE,
  type DisplayChoiceState,
} from './display-options';
import { TimingSettings } from './TimingSettings';

/**
 * 舞台設定: where the canvas goes, then 計時 (TimingSettings). The choose
 * logic (patch based on the settings rev in StageView, options disabled
 * until main answers, a failure shown with the choice left as it was, a
 * notice when main applied it without keeping settings.json) is
 * createDisplayChooser; this only renders it.
 */
export function StageSettings({
  awp,
  snapshot,
}: {
  awp: PanelsApi | undefined;
  snapshot: StageViewSnapshot | null;
}) {
  const [state, setState] = useState<DisplayChoiceState>(IDLE_DISPLAY_CHOICE);
  const chooser = useMemo(
    () =>
      awp === undefined
        ? undefined
        : createDisplayChooser((patch) => awp.settings.patch(patch), setState),
    [awp],
  );

  if (snapshot === null) {
    return <p className="coming-soon">讀取中…</p>;
  }
  const { options, selected } = displayChoices(snapshot.view);
  const current = { selected, settingsRev: snapshot.view.settings.rev };

  return (
    <>
      <section className="setting">
        <fieldset disabled={state.saving || chooser === undefined}>
          <legend>畫布所在螢幕</legend>
          {options.map((option) => (
            <label key={option.key} className="setting-option">
              <input
                type="radio"
                name="canvas-display"
                value={option.key}
                checked={option.key === selected}
                onChange={() => {
                  void chooser?.choose(option, current);
                }}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </fieldset>
        {state.error === null ? null : (
          <p className="setting-error" role="alert">
            {state.error}
          </p>
        )}
        {state.notice === null ? null : (
          <p className="setting-status is-warning" role="status">
            {state.notice}
          </p>
        )}
      </section>
      <TimingSettings awp={awp} settings={snapshot.view.settings} />
    </>
  );
}
