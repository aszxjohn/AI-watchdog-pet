/**
 * The 管理 session page: it lists the detected sessions (each can be
 * released or shown again and locked, and names the character it plays)
 * under a toolbar (全部釋放, 全部顯示, 鎖定展示; SessionToolbarField.tsx), and
 * the running adapters' health. The logic is session-rows.ts; this file
 * only renders it.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SessionKey } from '../shared/detection-events';
import type { PanelsApi } from '../shared/preload-api';
import type { StageViewSnapshot } from '../shared/stage-view';
import {
  adapterRows,
  ADAPTERS_HEADING,
  createSessionActions,
  DEMO_MODE_HINT,
  IDLE_SESSION_ACTIONS,
  INFERRED_LABEL,
  inferredTitle,
  LOCK_LABEL,
  NO_ADAPTERS_TEXT,
  NO_SESSIONS_TEXT,
  SESSION_COLUMNS,
  sessionRowClass,
  sessionRows,
  SESSIONS_HEADING,
  sessionToolbar,
  type SessionActionState,
} from './session-rows';
import { LOCKING_NOTE_ID, SessionToolbarField } from './SessionToolbarField';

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
export function Sessions({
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
    snapshot.view,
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
