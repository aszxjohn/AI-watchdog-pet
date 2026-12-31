/**
 * The 角色編輯 page's preview bar (Story 5.3). What it shows is view.ts's and
 * its requests are preview.ts's; this file only renders them.
 */
import { useMemo, useState } from 'react';
import type { CharacterKey } from '../../shared/packs';
import type { PanelsApi } from '../../shared/preload-api';
import {
  createCharacterPreviewActions,
  IDLE_CHARACTER_PREVIEW,
  type CharacterPreviewState,
} from './preview';
import {
  PREVIEW_LABEL,
  PREVIEW_STATE_LABEL,
  PREVIEWING_TEXT,
  STOP_PREVIEW_LABEL,
} from './texts';
import type { CharacterPreviewView } from './view';

/**
 * 角色編輯's preview bar (Story 5.3), above the form: 在畫面上預覽 always;
 * while demo mode plays this character, 預覽中, the state drop-down and
 * 結束預覽 too. What it shows is characterEditView's `preview`, from
 * StageView's `demo`; its requests are createCharacterPreviewActions (each
 * control disabled while one is on its way). The draft is not sent here:
 * App sends it (createPreviewDraftSender). Keyed by the character, so a
 * failure does not carry over to another one.
 */
export function CharacterPreviewBar({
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
