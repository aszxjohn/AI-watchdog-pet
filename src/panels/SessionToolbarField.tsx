/**
 * The 管理 session page's toolbar (全部釋放, 全部顯示, 鎖定展示). What it shows
 * and what a press does are session-rows.ts's; this file only renders it.
 */
import {
  LOCK_ON_LABEL,
  RELEASE_ALL_CANCEL_LABEL,
  RELEASE_ALL_CONFIRM_LABEL,
  type SessionActions,
  type SessionToolbar,
} from './session-rows';

/** The ids the 管理 session page's toolbar lines are referred to by. */
export const LOCKING_NOTE_ID = 'session-locking-note';
const LOCK_NOTE_ID = 'session-lock-note';
const RELEASE_ALL_CONFIRM_ID = 'release-all-confirm';

/**
 * 管理 session's toolbar: 全部釋放（N） (which asks, the question under the
 * buttons), 全部顯示（M）, 鎖定中 beside them while 鎖定展示 is on, and
 * the 鎖定展示 switch with its line. What each shows and when it is
 * disabled is `toolbar` (sessionToolbar); what pressing it does is
 * `actions` (createSessionActions).
 */
export function SessionToolbarField({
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
