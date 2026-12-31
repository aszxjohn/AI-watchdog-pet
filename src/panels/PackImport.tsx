/**
 * The 角色包 page's import section (匯入). The logic is pack-import.ts; this
 * file only renders it.
 */
import { useMemo, useState } from 'react';
import type { PanelsApi } from '../shared/preload-api';
import type { StageViewSnapshot } from '../shared/stage-view';
import {
  createPackImportActions,
  IDLE_PACK_IMPORT_ACTIONS,
  IMPORT_BUTTON_LABEL,
  PACK_IMPORT_HEADING,
  packImportControls,
  packImportView,
  type PackImportActionState,
} from './pack-import';

/**
 * 角色包 › 匯入: the 匯入角色包… button, the status line (with the manifest
 * problems of a refusal under it) and, while a pack of an installed id
 * waits, the replace confirmation (取代 / 取消, with the downgrade
 * warning). What each shows is packImportView, from StageView's
 * `packImport` section; which buttons are disabled and what each sends is
 * packImportControls; the send logic (a failure shown with the section
 * left as it is) is createPackImportActions. This only renders them.
 */
export function PackImport({
  awp,
  snapshot,
}: {
  awp: PanelsApi | undefined;
  snapshot: StageViewSnapshot;
}) {
  const [state, setState] = useState<PackImportActionState>(
    IDLE_PACK_IMPORT_ACTIONS,
  );
  const actions = useMemo(
    () =>
      awp === undefined
        ? undefined
        : createPackImportActions(
            {
              choose: () => awp.packs.choose(),
              confirm: (replace) => awp.packs.confirm(replace),
            },
            setState,
          ),
    [awp],
  );

  const view = packImportView(snapshot.view.packImport);
  const controls = packImportControls(
    view,
    state.sending,
    actions !== undefined,
  );

  return (
    <section className="pack-import" aria-labelledby="pack-import-heading">
      <h2 id="pack-import-heading">{PACK_IMPORT_HEADING}</h2>
      <button
        type="button"
        disabled={controls.importDisabled}
        onClick={() => {
          void actions?.choose();
        }}
      >
        {IMPORT_BUTTON_LABEL}
      </button>
      {view.status === null ? null : (
        <div
          className={`pack-import-status is-${view.status.tone}`}
          role={view.status.tone === 'error' ? 'alert' : 'status'}
        >
          <p>{view.status.text}</p>
          {view.status.details.length === 0 ? null : (
            <ul>
              {view.status.details.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {view.confirm === null ? null : (
        <div
          className="pack-confirm"
          role="group"
          aria-labelledby="pack-confirm-question"
        >
          <p id="pack-confirm-question">{view.confirm.question}</p>
          {view.confirm.downgradeWarning === null ? null : (
            <p className="pack-confirm-warning">
              {view.confirm.downgradeWarning}
            </p>
          )}
          <div className="pack-confirm-actions">
            {controls.confirmButtons.map((button) => (
              <button
                key={button.key}
                type="button"
                disabled={button.disabled}
                onClick={() => {
                  void actions?.confirm(button.replace);
                }}
              >
                {button.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {state.error === null ? null : (
        <p className="setting-error" role="alert">
          {state.error}
        </p>
      )}
    </section>
  );
}
