/**
 * The panel window: page navigation on the left, the selected page on the
 * right, and a status bar with the app version and the StageView line.
 *
 * The page comes from the URL fragment (`#/<page id>`, src/shared/panels.ts):
 * main opens the window on a page by loading that fragment, and the links on
 * the left change it. 管理 session lists the detected sessions (each can be
 * released or shown again and locked, and names the character it plays)
 * under a toolbar (全部釋放, 全部顯示, 鎖定展示), and the running adapters'
 * health; 舞台設定 lists the displays for the canvas and the detection
 * timings (計時);
 * 角色包 lists the installed packs (上場, and 加入池子 and 編輯… per
 * character; 匯出… and 移除… per pack, with how the export went and the
 * removal asked on the pack's row) above the import (匯入角色包…, how it
 * went, the replace confirmation); 角色編輯 (Story 5.1) edits one
 * character's fixed parameters (大小, 加入池子, 名牌與標記, and the wander
 * preference: 是否遊走, 偏好區域, 活動量, 速度) and, under them, the
 * parameters its pack declares (角色包參數, Story 5.2), saved together by
 * 儲存, under a preview bar (Story 5.3): 在畫面上預覽 plays the character on
 * the canvas with demo mode, and while it does, the unsaved changes show
 * on it at once.
 *
 * The 角色編輯 page's fragment may also name the character
 * (`#/character/<packId>/<characterId>`), and 管理 session's a session
 * (`#/sessions/<encoded key>`, Story 4.3: a character's 管理 session menu
 * item), whose row is then marked and scrolled into view; a session not
 * listed marks nothing. While the 角色編輯 page has unsaved
 * changes, a fragment for another page or character is not shown at once:
 * the page asks 放棄 or 留下 first (panelNavigation, character-edit.ts).
 * Closing the panel drops them without asking.
 *
 * Renderer state only ever comes from StageView (AD-20): a setting changes
 * through `settings.patch` (上場 and 加入池子 too), a release through
 * `pool.setReleased` / `pool.setReleasedMany`, a lock through
 * `pool.setLocked` / `pool.setLockOn`, an import through `packs.choose` /
 * `packs.confirm`, an export through `packs.export` and a removal through
 * `packs.remove`, and the page shows the outcome once StageView brings it
 * back, never earlier. A character's fixed and pack parameters change
 * through `settings.patch` too. The preview goes through `demo.*`: the
 * bar's `pickCharacter` / `pickState` / `stop`, and the draft, sent by
 * App itself on every page (`setDraft`, null off the editing page), so
 * leaving the page takes the preview back to the saved values.
 */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
} from 'react';
import { PRELOAD_API_KEY, PRODUCT_NAME } from '../shared/constants';
import type { SessionKey } from '../shared/detection-events';
import type { ParamDecl, ParamValue } from '../shared/pack-api';
import type { CharacterKey } from '../shared/packs';
import { PANEL_PAGES, panelPageHash, type PanelTarget } from '../shared/panels';
import type { PanelsApi } from '../shared/preload-api';
import type { SettingsState } from '../shared/settings';
import type { StageViewSnapshot } from '../shared/stage-view';
import {
  CHARACTER_PICKER_LABEL,
  CHARACTER_PICKER_PLACEHOLDER,
  characterEditView,
  characterPreviewSync,
  createCharacterEditActions,
  createCharacterPreviewActions,
  createPreviewDraftSender,
  DISCARD_LABEL,
  editDraft,
  editParamDraft,
  FIXED_PARAMS_HEADING,
  IDLE_CHARACTER_EDIT_ACTIONS,
  IDLE_CHARACTER_PREVIEW,
  leaveConfirm,
  PACK_PARAMS_HEADING,
  panelNavigation,
  PREVIEW_LABEL,
  PREVIEW_STATE_LABEL,
  PREVIEWING_TEXT,
  RESET_LABEL,
  SCALE_PERCENT,
  scaleFromPercent,
  STOP_PREVIEW_LABEL,
  toggledAreas,
  type AssetThumbnailView,
  type CharacterDraft,
  type CharacterEditActionState,
  type CharacterEditView,
  type CharacterPreviewState,
  type CharacterPreviewView,
  type DraftValue,
  type EditableParam,
  type FixedFieldView,
  type PackParamFieldView,
} from './character-edit';
import {
  createDisplayChooser,
  displayChoices,
  IDLE_DISPLAY_CHOICE,
  stageViewStatusText,
  type DisplayChoiceState,
} from './display-options';
import { currentHashTarget, followHashTarget } from './hash-page';
import {
  createPackImportActions,
  IDLE_PACK_IMPORT_ACTIONS,
  IMPORT_BUTTON_LABEL,
  PACK_IMPORT_HEADING,
  packImportControls,
  packImportView,
  type PackImportActionState,
} from './pack-import';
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
import {
  ADAPTERS_HEADING,
  adapterRows,
  createSessionActions,
  DEMO_MODE_HINT,
  IDLE_SESSION_ACTIONS,
  INFERRED_LABEL,
  inferredTitle,
  LOCK_LABEL,
  LOCK_ON_LABEL,
  NO_ADAPTERS_TEXT,
  NO_SESSIONS_TEXT,
  RELEASE_ALL_CANCEL_LABEL,
  RELEASE_ALL_CONFIRM_LABEL,
  SESSION_COLUMNS,
  SESSIONS_HEADING,
  sessionRowClass,
  sessionRows,
  sessionToolbar,
  type SessionActions,
  type SessionActionState,
  type SessionToolbar,
} from './session-rows';
import {
  createTimingSaver,
  IDLE_TIMING_SAVE,
  SAVE_LABEL,
  TIMING_HEADING,
  timingForm,
  type TimingDrafts,
  type TimingSaveState,
} from './timing-fields';

interface StatusLine {
  readonly text: string;
  readonly error: boolean;
}

const MISSING_PRELOAD = `window.${PRELOAD_API_KEY} 不存在，preload 沒有載入`;

function pending(text: string): StatusLine {
  return { text, error: false };
}

function failure(text: string, ...details: unknown[]): StatusLine {
  console.error(`[panels] ${text}`, ...details);
  return { text: `錯誤：${text}`, error: true };
}

/**
 * What the URL fragment selects (a page, and on 角色編輯 a character),
 * following later fragment changes.
 */
function useHashTarget(): PanelTarget {
  const [target, setTarget] = useState(() => currentHashTarget(window));
  useEffect(() => followHashTarget(window, setTarget), []);
  return target;
}

function useVersionLine(awp: PanelsApi | undefined): StatusLine {
  const [line, setLine] = useState(() => pending('讀取版本中…'));
  useEffect(() => {
    if (awp === undefined) {
      setLine(failure(MISSING_PRELOAD));
      return undefined;
    }
    let active = true;
    awp.app.getVersion().then(
      (result) => {
        if (!active) {
          return;
        }
        setLine(
          result.ok
            ? pending(`版本 ${result.data}`)
            : failure(
                `無法取得版本（${result.error.code}：${result.error.message}）`,
              ),
        );
      },
      (error: unknown) => {
        if (active) {
          setLine(failure('無法取得版本', error));
        }
      },
    );
    return () => {
      active = false;
    };
  }, [awp]);
  return line;
}

interface StageViewState {
  /** The latest StageView, or null until the first snapshot arrives. */
  readonly snapshot: StageViewSnapshot | null;
  readonly line: StatusLine;
}

/** The StageView subscription, shared by the status bar and the pages. */
function useStageView(awp: PanelsApi | undefined): StageViewState {
  const [state, setState] = useState<StageViewState>(() => ({
    snapshot: null,
    line: pending('讀取 StageView 中…'),
  }));
  useEffect(() => {
    if (awp === undefined) {
      setState({ snapshot: null, line: failure(MISSING_PRELOAD) });
      return undefined;
    }
    try {
      return awp.stageView.subscribe(
        (snapshot) => {
          setState({ snapshot, line: pending(stageViewStatusText(snapshot)) });
        },
        (error) => {
          const line = failure(
            `無法取得 StageView（${error.code}：${error.message}）`,
          );
          setState((previous) => ({ snapshot: previous.snapshot, line }));
        },
      );
    } catch (error) {
      setState({ snapshot: null, line: failure('無法訂閱 StageView', error) });
      return undefined;
    }
  }, [awp]);
  return state;
}

function Status({ id, line }: { id: string; line: StatusLine }) {
  return (
    <p id={id} className={line.error ? 'status-line is-error' : 'status-line'}>
      {line.text}
    </p>
  );
}

/**
 * 舞台設定 › 計時: the three timings a user may change, each with its unit
 * and range. The logic (what the fields show, which drafts are changes or
 * invalid, the one patch 儲存 sends, the fields and 儲存 disabled until
 * main answers) is in timing-fields.ts; this keeps the drafts and renders
 * it. The drafts are dropped once main applied them, and whenever the page
 * goes away unsaved (nothing holds the panel open).
 */
function TimingSettings({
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

/**
 * 舞台設定: where the canvas goes, then 計時 (TimingSettings). The choose
 * logic (patch based on the settings rev in StageView, options disabled
 * until main answers, a failure shown with the choice left as it was, a
 * notice when main applied it without keeping settings.json) is
 * createDisplayChooser; this only renders it.
 */
function StageSettings({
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

/** The ids the 管理 session page's toolbar lines are referred to by. */
const LOCKING_NOTE_ID = 'session-locking-note';
const LOCK_NOTE_ID = 'session-lock-note';
const RELEASE_ALL_CONFIRM_ID = 'release-all-confirm';

/**
 * 管理 session's toolbar: 全部釋放（N） (which asks, the question under the
 * buttons), 全部顯示（M）, 鎖定中 beside them while 鎖定展示 is on, and
 * the 鎖定展示 switch with its line. What each shows and when it is
 * disabled is `toolbar` (sessionToolbar); what pressing it does is
 * `actions` (createSessionActions).
 */
function SessionToolbarField({
  toolbar,
  actions,
}: {
  toolbar: SessionToolbar;
  actions: SessionActions | undefined;
}) {
  const lockingNote =
    toolbar.lockingNote === null ? undefined : LOCKING_NOTE_ID;
  const confirm = toolbar.confirm;
  return (
    <div className="session-toolbar">
      <div className="session-toolbar-row">
        <button
          type="button"
          disabled={toolbar.releaseAll.disabled}
          aria-describedby={lockingNote}
          onClick={() => {
            actions?.askReleaseAll();
          }}
        >
          {toolbar.releaseAll.label}
        </button>
        <button
          type="button"
          disabled={toolbar.showAll.disabled}
          aria-describedby={lockingNote}
          onClick={() => {
            void actions?.showAll(toolbar.showAll.keys);
          }}
        >
          {toolbar.showAll.label}
        </button>
        {toolbar.lockingNote === null ? null : (
          <span id={LOCKING_NOTE_ID} className="session-locking-note">
            {toolbar.lockingNote}
          </span>
        )}
        <label className="session-lock-on">
          <input
            type="checkbox"
            checked={toolbar.lockOn.checked}
            disabled={toolbar.lockOn.disabled}
            aria-describedby={LOCK_NOTE_ID}
            onChange={() => {
              void actions?.setLockOn(!toolbar.lockOn.checked);
            }}
          />
          <span>{LOCK_ON_LABEL}</span>
        </label>
      </div>
      <p id={LOCK_NOTE_ID} className="hint session-lock-note">
        {toolbar.lockNote}
      </p>
      {confirm === null ? null : (
        <div
          className="pack-remove-confirm"
          role="group"
          aria-labelledby={RELEASE_ALL_CONFIRM_ID}
        >
          <p id={RELEASE_ALL_CONFIRM_ID}>{confirm.text}</p>
          <div className="pack-remove-confirm-actions">
            <button
              type="button"
              disabled={confirm.disabled}
              onClick={() => {
                void actions?.releaseAll(confirm.keys);
              }}
            >
              {RELEASE_ALL_CONFIRM_LABEL}
            </button>
            <button
              type="button"
              disabled={confirm.disabled}
              onClick={() => {
                actions?.keepAll();
              }}
            >
              {RELEASE_ALL_CANCEL_LABEL}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 管理 session: the sessions main/detection publishes and the health of
 * each running adapter, read from StageView only. Text and order come from
 * session-rows.ts; an inferred state carries a 推測 mark, a session held
 * back is faded and marked 已釋放 (or 未鎖定 while 鎖定展示 is on), and
 * each row names the character the session plays (a pack author's name,
 * isolated with <bdi>) or 沒有角色, with its 鎖定 checkbox first. The
 * toolbar above the list is sessionToolbar. Every button and checkbox
 * (disabled until main answers, a failure shown with the rows left as
 * StageView has them) is createSessionActions; this only renders them.
 * The `selected` session's row (the URL fragment's, Story 4.3) is marked
 * (`is-selected`, `aria-current`) and scrolled into view when it is
 * selected or shows up in the list, not at every StageView change; while
 * the list does not have it, no row is marked.
 */
function Sessions({
  awp,
  snapshot,
  selected,
}: {
  awp: PanelsApi | undefined;
  snapshot: StageViewSnapshot | null;
  selected: SessionKey | undefined;
}) {
  const [actionState, setActionState] =
    useState<SessionActionState>(IDLE_SESSION_ACTIONS);
  const selectedRow = useRef<HTMLTableRowElement | null>(null);
  const selectedListed =
    selected !== undefined &&
    snapshot !== null &&
    snapshot.view.sessions.some((session) => session.sessionKey === selected);
  useEffect(() => {
    if (selectedListed) {
      selectedRow.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [selected, selectedListed]);
  const actions = useMemo(
    () =>
      awp === undefined
        ? undefined
        : createSessionActions(
            {
              setReleased: (sessionKey, released) =>
                awp.pool.setReleased(sessionKey, released),
              setReleasedMany: (sessionKeys, released) =>
                awp.pool.setReleasedMany(sessionKeys, released),
              setLocked: (sessionKey, locked) =>
                awp.pool.setLocked(sessionKey, locked),
              setLockOn: (on) => awp.pool.setLockOn(on),
            },
            setActionState,
          ),
    [awp],
  );

  if (snapshot === null) {
    return <p className="coming-soon">讀取中…</p>;
  }
  const rows = sessionRows(snapshot.view);
  const toolbar = sessionToolbar(
    rows,
    snapshot.view.pool,
    actionState,
    actions !== undefined,
  );
  const adapters = adapterRows(snapshot.view);
  const lockingNote =
    toolbar.lockingNote === null ? undefined : LOCKING_NOTE_ID;

  return (
    <>
      <section className="sessions" aria-labelledby="sessions-heading">
        <h2 id="sessions-heading">{SESSIONS_HEADING}</h2>
        {toolbar.visible ? (
          <SessionToolbarField toolbar={toolbar} actions={actions} />
        ) : null}
        {rows.length === 0 ? (
          <div className="sessions-empty">
            <p>{NO_SESSIONS_TEXT}</p>
            <p className="hint">{DEMO_MODE_HINT}</p>
          </div>
        ) : (
          <table className="session-table">
            <thead>
              <tr>
                {SESSION_COLUMNS.map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.key}
                  ref={row.key === selected ? selectedRow : undefined}
                  data-state={row.stateCode}
                  className={sessionRowClass(row, selected)}
                  aria-current={row.key === selected ? 'true' : undefined}
                >
                  <td className="session-lock">
                    <input
                      type="checkbox"
                      checked={row.locked}
                      disabled={toolbar.rowLockDisabled}
                      aria-label={`${LOCK_LABEL} ${row.name}`}
                      onChange={() => {
                        void actions?.toggleLock(row);
                      }}
                    />
                  </td>
                  <td>{row.source}</td>
                  <td>
                    {row.name}
                    {row.mark === null ? null : (
                      <span className="held-back-mark">{row.mark}</span>
                    )}
                  </td>
                  <td>
                    <span
                      className={
                        row.inferred
                          ? 'session-state is-inferred'
                          : 'session-state'
                      }
                    >
                      {row.state}
                    </span>
                    {row.inferred ? (
                      <span
                        className="inferred-mark"
                        title={inferredTitle(row.stateCode)}
                      >
                        {INFERRED_LABEL}
                      </span>
                    ) : null}
                  </td>
                  <td>
                    {row.characterKey === null ? (
                      <span className="no-character">{row.character}</span>
                    ) : (
                      <bdi>{row.character}</bdi>
                    )}
                  </td>
                  <td className="session-action">
                    <button
                      type="button"
                      aria-label={`${row.action} ${row.name}`}
                      aria-describedby={lockingNote}
                      disabled={toolbar.rowReleaseDisabled}
                      onClick={() => {
                        void actions?.toggle(row);
                      }}
                    >
                      {row.action}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {actionState.error === null ? null : (
          <p className="setting-error" role="alert">
            {actionState.error}
          </p>
        )}
      </section>
      <section className="adapters" aria-labelledby="adapters-heading">
        <h2 id="adapters-heading">{ADAPTERS_HEADING}</h2>
        {adapters.length === 0 ? (
          <p className="coming-soon">{NO_ADAPTERS_TEXT}</p>
        ) : (
          <ul className="adapter-list">
            {adapters.map((adapter) => (
              <li key={adapter.key} data-health={adapter.healthCode}>
                <span>{adapter.source}</span>
                <span className="adapter-health">{adapter.health}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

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
function PackList({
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

/**
 * 角色包 › 匯入: the 匯入角色包… button, the status line (with the manifest
 * problems of a refusal under it) and, while a pack of an installed id
 * waits, the replace confirmation (取代 / 取消, with the downgrade
 * warning). What each shows is packImportView, from StageView's
 * `packImport` section; which buttons are disabled and what each sends is
 * packImportControls; the send logic (a failure shown with the section
 * left as it is) is createPackImportActions. This only renders them.
 */
function PackImport({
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

/** 角色包: the installed list (PackList), then the import (PackImport). */
function Packs({
  awp,
  snapshot,
}: {
  awp: PanelsApi | undefined;
  snapshot: StageViewSnapshot | null;
}) {
  if (snapshot === null) {
    return <p className="coming-soon">讀取中…</p>;
  }
  return (
    <>
      <PackList awp={awp} snapshot={snapshot} />
      <PackImport awp={awp} snapshot={snapshot} />
    </>
  );
}

/** Changes the page's draft; given the draft as it is now. */
type DraftUpdate = (
  update: (draft: CharacterDraft | null) => CharacterDraft | null,
) => void;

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
function CharacterEditForm({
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

  /** The field's label and input; `sourceId` is its source line's id. */
  function control(entry: FixedFieldView, sourceId: string): ReactElement {
    switch (entry.param) {
      case 'scale':
        return (
          <>
            <label htmlFor={entry.id}>{entry.label}</label>
            <span className="character-scale">
              <input
                id={entry.id}
                type="range"
                min={SCALE_PERCENT.min}
                max={SCALE_PERCENT.max}
                step={SCALE_PERCENT.step}
                value={entry.percent}
                aria-label={entry.ariaLabel}
                aria-valuetext={entry.valueText}
                aria-describedby={sourceId}
                onChange={(event) => {
                  edit('scale', scaleFromPercent(Number(event.target.value)));
                }}
              />
              {/* The slider's aria-valuetext says it already. */}
              <output htmlFor={entry.id} aria-hidden="true">
                {entry.valueText}
              </output>
            </span>
          </>
        );
      case 'inPool':
      case 'badges':
      case 'wanderEnabled':
        return (
          <label className="pack-checkbox character-toggle">
            <input
              id={entry.id}
              type="checkbox"
              checked={entry.checked}
              aria-label={entry.ariaLabel}
              aria-describedby={sourceId}
              onChange={() => {
                edit(entry.param, !entry.checked);
              }}
            />
            <span>{entry.label}</span>
          </label>
        );
      case 'wanderAreas': {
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
                      edit('wanderAreas', toggledAreas(entry.areas, cell.cell));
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
      case 'wanderActivity':
      case 'wanderSpeed':
        return (
          <>
            {/* The group's aria-label names the field and character. */}
            <span aria-hidden="true">{entry.label}</span>
            <span
              id={entry.id}
              role="radiogroup"
              className="character-choices"
              aria-label={entry.ariaLabel}
              aria-describedby={sourceId}
            >
              {entry.options.map((option) => (
                <label key={option.code} className="character-choice">
                  <input
                    type="radio"
                    name={entry.id}
                    value={option.code}
                    checked={option.checked}
                    aria-label={option.ariaLabel}
                    onChange={() => {
                      edit(entry.param, option.code);
                    }}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </span>
          </>
        );
      default: {
        // A field added to FixedFieldView must be handled above.
        const unreachable: never = entry;
        return unreachable;
      }
    }
  }

  /** A pack parameter's label and input; `sourceId` is its source line's id. */
  function paramControl(
    entry: PackParamFieldView,
    sourceId: string,
  ): ReactElement {
    switch (entry.control) {
      case 'toggle':
        return (
          <label className="pack-checkbox character-toggle">
            <input
              id={entry.id}
              type="checkbox"
              checked={entry.checked}
              aria-label={entry.ariaLabel}
              aria-describedby={sourceId}
              onChange={() => {
                editParam(entry.decl, !entry.checked);
              }}
            />
            <span>{entry.label}</span>
          </label>
        );
      case 'range':
        return (
          <>
            <label htmlFor={entry.id}>{entry.label}</label>
            <span className="character-scale">
              <input
                id={entry.id}
                type="range"
                min={entry.min}
                max={entry.max}
                step={entry.step}
                value={entry.value}
                aria-label={entry.ariaLabel}
                aria-valuetext={entry.valueText}
                aria-describedby={sourceId}
                onChange={(event) => {
                  editParam(entry.decl, Number(event.target.value));
                }}
              />
              {/* The slider's aria-valuetext says it already. */}
              <output htmlFor={entry.id} aria-hidden="true">
                {entry.valueText}
              </output>
            </span>
          </>
        );
      case 'select':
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
                editParam(entry.decl, event.target.value);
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
      case 'asset':
        return (
          <>
            {/* The group's aria-label names the field and character. */}
            <span aria-hidden="true">{entry.label}</span>
            <span
              id={entry.id}
              role="radiogroup"
              className="character-assets"
              aria-label={entry.ariaLabel}
              aria-describedby={sourceId}
            >
              {entry.options.map((option) => (
                <label key={option.key} className="character-asset">
                  <input
                    type="radio"
                    name={entry.id}
                    value={option.key}
                    checked={option.checked}
                    aria-label={option.ariaLabel}
                    onChange={() => {
                      editParam(entry.decl, option.key);
                    }}
                  />
                  {option.thumbnail === null ? null : (
                    <AssetThumbnail thumbnail={option.thumbnail} />
                  )}
                  <span>{option.key}</span>
                </label>
              ))}
            </span>
          </>
        );
      default: {
        // A field added to PackParamFieldView must be handled above.
        const unreachable: never = entry;
        return unreachable;
      }
    }
  }

  /**
   * One field's line: its control, where its value comes from and
   * 還原預設 (`reset`).
   */
  function fieldLine(
    entry: FixedFieldView | PackParamFieldView,
    controlOf: (sourceId: string) => ReactElement,
    reset: () => void,
  ) {
    // `_` is not in ID_PATTERN: no pack parameter key can make a field id
    // (`character-param-<key>`) equal to another field's source line id.
    const sourceId = `${entry.id}_source`;
    return (
      <div key={entry.id} className="character-field">
        {controlOf(sourceId)}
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
          onClick={reset}
        >
          {RESET_LABEL}
        </button>
      </div>
    );
  }

  return (
    <section className="setting character-fixed">
      <form onSubmit={submit} noValidate>
        <fieldset disabled={disabled}>
          <legend>{FIXED_PARAMS_HEADING}</legend>
          {view.fields.map((entry) =>
            fieldLine(
              entry,
              (sourceId) => control(entry, sourceId),
              () => {
                edit(entry.param, null);
              },
            ),
          )}
        </fieldset>
        <fieldset disabled={disabled} className="character-pack-params">
          <legend>{PACK_PARAMS_HEADING}</legend>
          {view.paramsEmptyText === null ? null : (
            <p className="coming-soon">{view.paramsEmptyText}</p>
          )}
          {view.paramFields.map((entry) =>
            fieldLine(
              entry,
              (sourceId) => paramControl(entry, sourceId),
              () => {
                editParam(entry.decl, null);
              },
            ),
          )}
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

/**
 * 角色編輯's preview bar (Story 5.3), above the form: 在畫面上預覽 always;
 * while demo mode plays this character, 預覽中, the state drop-down and
 * 結束預覽 too. What it shows is characterEditView's `preview`, from
 * StageView's `demo`; its requests are createCharacterPreviewActions (each
 * control disabled while one is on its way). The draft is not sent here:
 * App sends it (createPreviewDraftSender). Keyed by the character, so a
 * failure does not carry over to another one.
 */
function CharacterPreviewBar({
  awp,
  characterKey,
  view,
  asking,
}: {
  awp: PanelsApi | undefined;
  characterKey: CharacterKey;
  view: CharacterPreviewView;
  asking: boolean;
}) {
  const [state, setState] = useState<CharacterPreviewState>(
    IDLE_CHARACTER_PREVIEW,
  );
  const actions = useMemo(
    () =>
      awp === undefined
        ? undefined
        : createCharacterPreviewActions(awp.demo, setState),
    [awp],
  );
  const disabled = state.sending || actions === undefined || asking;

  return (
    <div className="character-preview">
      <div className="character-preview-controls">
        <button
          type="button"
          disabled={disabled}
          aria-label={view.previewAriaLabel}
          onClick={() => {
            void actions?.preview(characterKey);
          }}
        >
          {PREVIEW_LABEL}
        </button>
        {/* Always there, so a screen reader hears it turn 預覽中. */}
        <span className="character-preview-status" role="status">
          {view.kind === 'previewing' ? PREVIEWING_TEXT : ''}
        </span>
        {view.kind === 'previewing' ? (
          <>
            <label htmlFor="character-preview-state">
              {PREVIEW_STATE_LABEL}
            </label>
            <select
              id="character-preview-state"
              value={view.state}
              disabled={disabled}
              aria-label={view.stateAriaLabel}
              onChange={(event) => {
                const option = view.states.find(
                  (entry) => entry.code === event.target.value,
                );
                if (option !== undefined) {
                  void actions?.pickState(option.code);
                }
              }}
            >
              {view.states.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={disabled}
              aria-label={view.stopAriaLabel}
              onClick={() => {
                void actions?.stop();
              }}
            >
              {STOP_PREVIEW_LABEL}
            </button>
          </>
        ) : null}
      </div>
      {state.error === null ? null : (
        <p className="setting-error" role="alert">
          {state.error}
        </p>
      )}
    </div>
  );
}

/**
 * 角色編輯: the character picker, then that character's preview bar
 * (CharacterPreviewBar) and fixed and pack parameters (CharacterEditForm);
 * 找不到這個角色 for one the URL names that is not there, 還沒有可編輯的角色
 * with none. What each shows is characterEditView, from StageView's
 * `packs`, `characters`, `demo` and `settings` sections. Choosing
 * a character sets the URL. While the page asks about unsaved changes
 * (`asking`, panelNavigation), the question is on top and the rest is
 * disabled until it is answered: 放棄 drops the draft, so the panel shows
 * what the URL asks for; 留下 sets the URL back to `stayHash`.
 */
function CharacterEdit({
  awp,
  snapshot,
  requested,
  draft,
  onDraft,
  asking,
  stayHash,
}: {
  awp: PanelsApi | undefined;
  snapshot: StageViewSnapshot | null;
  requested: PanelTarget['character'];
  draft: CharacterDraft | null;
  onDraft: DraftUpdate;
  asking: boolean;
  stayHash: string | null;
}) {
  if (snapshot === null) {
    return <p className="coming-soon">讀取中…</p>;
  }
  const view = characterEditView(snapshot.view, requested, draft);
  if (view.kind === 'empty') {
    return <p className="coming-soon">{view.text}</p>;
  }
  const question =
    asking && view.kind === 'ready' ? leaveConfirm(view.label) : null;

  return (
    <div className="character-edit">
      {question === null ? null : (
        <div
          className="character-leave-confirm"
          role="group"
          aria-labelledby="character-leave-question"
        >
          <p id="character-leave-question" role="alert">
            {question.question}
          </p>
          <div className="character-leave-actions">
            <button
              type="button"
              aria-label={question.discard.ariaLabel}
              onClick={() => {
                onDraft(() => null);
              }}
            >
              {question.discard.label}
            </button>
            <button
              type="button"
              // The rest of the page is disabled until this is answered.
              autoFocus
              aria-label={question.stay.ariaLabel}
              onClick={() => {
                if (stayHash !== null) {
                  window.location.hash = stayHash;
                }
              }}
            >
              {question.stay.label}
            </button>
          </div>
        </div>
      )}
      <div className="character-picker">
        <label htmlFor="character-picker">{CHARACTER_PICKER_LABEL}</label>
        <select
          id="character-picker"
          value={view.picker.selected ?? ''}
          disabled={asking}
          onChange={(event) => {
            const option = view.picker.options.find(
              (entry) => entry.key === event.target.value,
            );
            if (option !== undefined) {
              window.location.hash = option.hash;
            }
          }}
        >
          {view.picker.selected === null ? (
            <option value="" disabled>
              {CHARACTER_PICKER_PLACEHOLDER}
            </option>
          ) : null}
          {view.picker.options.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      {view.kind === 'missing' ? (
        <p className="coming-soon" role="status">
          {view.text}
        </p>
      ) : (
        <>
          <CharacterPreviewBar
            key={`preview-${view.key}`}
            awp={awp}
            characterKey={view.key}
            view={view.preview}
            asking={asking}
          />
          <CharacterEditForm
            key={view.key}
            awp={awp}
            view={view}
            draft={draft}
            onDraft={onDraft}
            asking={asking}
          />
        </>
      )}
    </div>
  );
}

export function App({ awp }: { awp: PanelsApi | undefined }) {
  const urlTarget = useHashTarget();
  const version = useVersionLine(awp);
  const stageView = useStageView(awp);
  // The 角色編輯 page's unsaved changes live here, so a URL change can be
  // held back (and asked about) before that page goes away.
  const [draft, setDraft] = useState<CharacterDraft | null>(null);
  const navigation = panelNavigation(
    stageView.snapshot?.view ?? null,
    draft,
    urlTarget,
  );
  const { dropDraft } = navigation;
  useEffect(() => {
    if (dropDraft) {
      setDraft(null);
    }
  }, [dropDraft]);
  // The preview's draft (Story 5.3) is sent from here, whatever the page:
  // leaving the editing page sends null.
  const previewSender = useMemo(
    () => (awp === undefined ? undefined : createPreviewDraftSender(awp.demo)),
    [awp],
  );
  const previewSync = characterPreviewSync(
    stageView.snapshot?.view ?? null,
    navigation.shown,
    draft,
  );
  // After every render: follow sends only what changed.
  useEffect(() => {
    previewSender?.follow(previewSync);
  });
  const page = navigation.shown.page;
  const current = PANEL_PAGES.find((entry) => entry.id === page);

  return (
    <div className="panel">
      <nav className="panel-nav" aria-label="面板頁面">
        <p className="panel-brand">{PRODUCT_NAME}</p>
        <ul>
          {PANEL_PAGES.map((entry) => (
            <li key={entry.id}>
              <a
                href={panelPageHash(entry.id)}
                aria-current={entry.id === page ? 'page' : undefined}
              >
                {entry.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <main className="panel-page" data-page={page}>
        <h1>{current?.label}</h1>
        {page === 'settings' ? (
          <StageSettings awp={awp} snapshot={stageView.snapshot} />
        ) : page === 'sessions' ? (
          <Sessions
            awp={awp}
            snapshot={stageView.snapshot}
            selected={navigation.shown.session}
          />
        ) : page === 'character' ? (
          <CharacterEdit
            awp={awp}
            snapshot={stageView.snapshot}
            requested={navigation.shown.character}
            draft={draft}
            onDraft={setDraft}
            asking={navigation.leaving !== null}
            stayHash={navigation.stayHash}
          />
        ) : (
          <Packs awp={awp} snapshot={stageView.snapshot} />
        )}
      </main>
      <footer className="panel-status">
        <Status id="app-version" line={version} />
        <Status id="stage-view" line={stageView.line} />
      </footer>
    </div>
  );
}
