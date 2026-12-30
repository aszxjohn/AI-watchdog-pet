/**
 * What pressing the 角色編輯 page's 儲存 does. No React and no DOM types, so
 * it is unit-tested under Node.
 *
 * 儲存 sends every changed field as a `setFixed` of one `settings:patch`
 * at the StageView settings rev, `value: null` for a reset (the patch is
 * characterEditView's, view.ts); what pressing it does is
 * createCharacterEditActions. Nothing changes on screen until StageView
 * brings the saved values back.
 */
import type { IpcError, IpcResult } from '../../shared/ipc';
import type { SettingsPatch, SettingsPatchResult } from '../../shared/settings';
import { NOT_SAVED_TEXT, patchErrorText } from '../display-options';
import { createOneAtATime } from '../one-at-a-time';
import { SAVED_TEXT } from '../timing-fields';
import { CHARACTER_EDIT_PATCH_FAILED } from './texts';

// ---------------------------------------------------------------------------
// 儲存.

/** What the page shows when saving fails; the draft stays for another try. */
export function saveErrorText(error: IpcError | undefined): string {
  return patchErrorText(error, CHARACTER_EDIT_PATCH_FAILED);
}

/**
 * How the last save ended: `saved` (SAVED_TEXT), `not-saved` (applied, but
 * settings.json is not kept: NOT_SAVED_TEXT) or `error` (nothing applied).
 */
export interface CharacterEditOutcome {
  readonly kind: 'saved' | 'not-saved' | 'error';
  readonly text: string;
}

/** What the page shows around the fields while a save is sent. */
export interface CharacterEditActionState {
  /** A patch is on its way: the fields and buttons are disabled. */
  readonly saving: boolean;
  /** How the last save ended, or null. */
  readonly outcome: CharacterEditOutcome | null;
}

export const IDLE_CHARACTER_EDIT_ACTIONS: CharacterEditActionState =
  Object.freeze({ saving: false, outcome: null });

/** `window.awp.settings`, as far as the page needs it. */
export interface CharacterEditApi {
  patch(patch: SettingsPatch): Promise<IpcResult<SettingsPatchResult>>;
}

export interface CharacterEditActions {
  /**
   * Sends `patch` (characterEditView's), unless a save is still on its
   * way: reports `saving`, sends it, then reports the outcome. Resolves
   * true when main applied it, so the page drops the draft and the fields
   * show StageView's values again; false otherwise, the draft kept. The
   * values shown are never changed here; they come back through StageView
   * (AD-20). Never rejects.
   */
  save(patch: SettingsPatch): Promise<boolean>;
}

/**
 * The page's 儲存 logic. `api` is `window.awp.settings`; `onState` hears
 * every saving / outcome change.
 */
export function createCharacterEditActions(
  api: CharacterEditApi,
  onState: (state: CharacterEditActionState) => void,
  logError: (message: string, ...details: unknown[]) => void = console.error,
): CharacterEditActions {
  const gate = createOneAtATime(logError);
  return {
    async save(patch) {
      if (gate.busy) {
        return false;
      }
      let applied = false;
      let outcome: CharacterEditOutcome = {
        kind: 'error',
        text: saveErrorText(undefined),
      };
      await gate.run('settings:patch', {
        begin() {
          onState({ saving: true, outcome: null });
        },
        async send() {
          const result = await api.patch(patch);
          if (result.ok) {
            applied = true;
            outcome = result.data.saved
              ? { kind: 'saved', text: SAVED_TEXT }
              : { kind: 'not-saved', text: NOT_SAVED_TEXT };
          } else {
            outcome = { kind: 'error', text: saveErrorText(result.error) };
            logError(
              `[panels] settings:patch: ${result.error.code}: ${result.error.message}`,
            );
          }
        },
        end() {
          onState({ saving: false, outcome });
        },
      });
      return applied;
    },
  };
}
