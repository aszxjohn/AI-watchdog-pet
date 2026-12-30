/**
 * The 角色包 page's installed list (已安裝). The logic is pack-list.ts; this
 * file only renders it.
 */
import { useMemo, useState } from 'react';
import type { PanelsApi } from '../shared/preload-api';
import type { StageViewSnapshot } from '../shared/stage-view';
import {
  createPackListActions,
  createPackRowActions,
  EDIT_LINK_LABEL,
  ENABLED_LABEL,
  IDLE_PACK_LIST_ACTIONS,
  IDLE_PACK_ROW_ACTIONS,
  IN_POOL_LABEL,
  NO_PACKS_TEXT,
  PACK_LIST_HEADING,
  packExportStatus,
  packListDisabled,
  packListView,
  packRowControls,
  type PackListActionState,
  type PackListCheckbox,
  type PackRowActionState,
  type PackRowButton,
  type PackRowPress,
} from './pack-list';

/**
 * One checkbox of the installed list, labelled `label`; `describedBy` is
 * the id of the element that describes it (the height hint), if any.
 */
function PackListCheckboxField({
  checkbox,
  label,
  disabled,
  onToggle,
  describedBy = null,
}: {
  checkbox: PackListCheckbox;
  label: string;
  disabled: boolean;
  onToggle: (checkbox: PackListCheckbox) => void;
  describedBy?: string | null;
}) {
  return (
    <label className="pack-checkbox">
      <input
        id={checkbox.id}
        type="checkbox"
        checked={checkbox.checked}
        disabled={disabled}
        aria-label={checkbox.ariaLabel}
        aria-describedby={describedBy ?? undefined}
        onChange={() => {
          onToggle(checkbox);
        }}
      />
      <span>{label}</span>
    </label>
  );
}

/** One of a row's buttons (匯出…, 移除…, or 移除 / 取消 on its question). */
function PackRowButtonField({
  button,
  onPress,
}: {
  button: PackRowButton;
  onPress: (press: PackRowPress) => void;
}) {
  return (
    <button
      type="button"
      disabled={button.disabled}
      aria-label={button.ariaLabel}
      onClick={() => {
        onPress(button.press);
      }}
    >
      {button.label}
    </button>
  );
}

/**
 * 角色包 › 已安裝: every installed pack with its name, version, 上場,
 * 匯出… and 移除…, and under it its characters, each with 加入池子 and the
 * height hint; under the list, how the last export went.
 * What each shows and the one op each checkbox sends is packListView,
 * from StageView's `packs` and `settings` sections; when the checkboxes
 * are disabled is packListDisabled; the send logic (a failure or the
 * not-saved notice shown, the checkboxes left as StageView has them) is
 * createPackListActions. A row's buttons and its removal question are
 * packRowControls (from StageView's `packExport` section and which row
 * asks, the page's own state), what pressing one does is
 * createPackRowActions, and the export status line is packExportStatus.
 * This only renders them. A checkbox is controlled by StageView, so a
 * click shows only once main applied it; a removed pack's row goes once
 * StageView's `packs` section drops it.
 */
export function PackList({
  awp,
  snapshot,
}: {
  awp: PanelsApi | undefined;
  snapshot: StageViewSnapshot;
}) {
  const [state, setState] = useState<PackListActionState>(
    IDLE_PACK_LIST_ACTIONS,
  );
  const actions = useMemo(
    () =>
      awp === undefined
        ? undefined
        : createPackListActions(
            { patch: (patch) => awp.settings.patch(patch) },
            setState,
          ),
    [awp],
  );

  const [rowState, setRowState] = useState<PackRowActionState>(
    IDLE_PACK_ROW_ACTIONS,
  );
  const rowActions = useMemo(
    () =>
      awp === undefined
        ? undefined
        : createPackRowActions(
            {
              export: (packId) => awp.packs.export(packId),
              remove: (packId) => awp.packs.remove(packId),
            },
            setRowState,
          ),
    [awp],
  );

  const { settings, packs, packExport } = snapshot.view;
  const list = packListView(packs, settings.values);
  const disabled = packListDisabled(state.saving, actions !== undefined);
  const toggle = (checkbox: PackListCheckbox) => {
    void actions?.toggle(checkbox.toggle, settings.rev);
  };
  const press = (rowPress: PackRowPress) => {
    void rowActions?.press(rowPress);
  };
  const exportStatus = packExportStatus(packExport);

  return (
    <section className="pack-list" aria-labelledby="pack-list-heading">
      <h2 id="pack-list-heading">{PACK_LIST_HEADING}</h2>
      {list.length === 0 ? (
        <p className="coming-soon">{NO_PACKS_TEXT}</p>
      ) : (
        <ul className="pack-list-items">
          {list.map((pack) => {
            const controls = packRowControls(
              pack,
              packExport,
              rowState,
              rowActions !== undefined,
            );
            return (
              <li
                key={pack.id}
                className={
                  pack.enabled.checked ? 'pack-item' : 'pack-item is-benched'
                }
              >
                <div className="pack-item-header">
                  <bdi className="pack-name">{pack.name}</bdi>
                  <span className="pack-version">{pack.version}</span>
                  <PackListCheckboxField
                    checkbox={pack.enabled}
                    label={ENABLED_LABEL}
                    disabled={disabled}
                    onToggle={toggle}
                  />
                  <span className="pack-item-actions">
                    {controls.buttons.map((button) => (
                      <PackRowButtonField
                        key={button.key}
                        button={button}
                        onPress={press}
                      />
                    ))}
                  </span>
                </div>
                {pack.incompatible === null ? null : (
                  <p className="pack-incompatible" role="note">
                    {pack.incompatible}
                  </p>
                )}
                {pack.runtimeFailed === null ? null : (
                  <p className="pack-runtime-failed" role="note">
                    {pack.runtimeFailed}
                  </p>
                )}
                {controls.confirm === null ? null : (
                  <div
                    className="pack-remove-confirm"
                    role="group"
                    aria-labelledby={controls.confirm.id}
                  >
                    <p id={controls.confirm.id}>{controls.confirm.text}</p>
                    <div className="pack-remove-confirm-actions">
                      {controls.confirm.buttons.map((button) => (
                        <PackRowButtonField
                          key={button.key}
                          button={button}
                          onPress={press}
                        />
                      ))}
                    </div>
                  </div>
                )}
                <ul className="pack-characters">
                  {pack.characters.map((character) => (
                    <li key={character.key} className="pack-character">
                      <bdi className="pack-character-name">
                        {character.name}
                      </bdi>
                      <PackListCheckboxField
                        checkbox={character.inPool}
                        label={IN_POOL_LABEL}
                        disabled={disabled}
                        onToggle={toggle}
                        describedBy={character.heightHintId}
                      />
                      {character.editHash === null ? null : (
                        <a
                          className="pack-character-edit"
                          href={character.editHash}
                          aria-label={character.editAriaLabel}
                        >
                          {EDIT_LINK_LABEL}
                        </a>
                      )}
                      {character.heightHint === null ? null : (
                        <span
                          id={character.heightHintId ?? undefined}
                          className="pack-height-hint"
                        >
                          {character.heightHint}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
      {exportStatus === null ? null : (
        <p
          className={`pack-export-status is-${exportStatus.tone}`}
          role={exportStatus.tone === 'error' ? 'alert' : 'status'}
        >
          {exportStatus.text}
        </p>
      )}
      {rowState.error === null ? null : (
        <p className="setting-error" role="alert">
          {rowState.error}
        </p>
      )}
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
  );
}
