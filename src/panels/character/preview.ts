/**
 * The 角色編輯 page's preview: the bar's three requests, and keeping main's
 * copy of the draft in step with the page's. No React and no DOM types,
 * so it is unit-tested under Node.
 *
 * 在畫面上預覽 (Story 5.3), above the fields: main/pool's demo mode (the
 * tray's 示範模式) plays the character on the canvas, from 休息中
 * (createCharacterPreviewActions). While StageView's `demo` says it plays
 * this character, the bar also shows 預覽中, a drop-down of the 8 states
 * and 結束預覽 (the tray's 關閉); else 在畫面上預覽 alone, which takes
 * demo mode over from another character. While it plays this character,
 * the draft goes to main as it changes (`demo:set-draft`, one request at
 * a time, always the latest: createPreviewDraftSender), null for no
 * change, so the canvas shows what 儲存 would give while `characters`
 * and settings.json keep the saved values. Saving, 放棄修改, another
 * character or page send null: the preview goes back to the saved
 * values. 結束預覽 keeps the page's draft (main drops its copy).
 */
import type { DemoDraft } from '../../shared/demo';
import type { IpcError, IpcResult } from '../../shared/ipc';
import type { CharacterKey } from '../../shared/packs';
import type { PanelTarget } from '../../shared/panels';
import type { SettingsState } from '../../shared/settings';
import type { StageView } from '../../shared/stage-view';
import type { StateCode } from '../../shared/states';
import { patchErrorText } from '../display-options';
import { createOneAtATime } from '../one-at-a-time';
import type { CharacterDraft } from './draft';
import { characterEditView } from './view';

// ---------------------------------------------------------------------------
// 在畫面上預覽 (Story 5.3).

/** What the panel wants main's demo mode to hold, worked out at each render. */
export interface PreviewDraftSync {
  /**
   * The editing page's previewDraft; null off that page, or while demo
   * mode does not play its character.
   */
  readonly draft: DemoDraft | null;
  /**
   * StageView disagrees with `draft` while demo mode plays the page's
   * character: no `demo.preview` for a draft (main dropped it, as it does
   * when demo mode goes off), or one for none.
   */
  readonly stale: boolean;
}

const NO_PREVIEW_DRAFT: PreviewDraftSync = Object.freeze({
  draft: null,
  stale: false,
});

/**
 * The draft main's demo mode is to hold for the panel showing `target`
 * (panelNavigation's `shown`) with `draft`: the editing page's previewDraft
 * (characterEditView); null on another page, with no StageView yet, or
 * while demo mode does not play the page's character.
 */
export function characterPreviewSync(
  view:
    | (Pick<StageView, 'packs' | 'characters' | 'demo'> & {
        readonly settings: Pick<SettingsState, 'rev'>;
      })
    | null,
  target: PanelTarget,
  draft: CharacterDraft | null,
): PreviewDraftSync {
  if (view === null || target.page !== 'character') {
    return NO_PREVIEW_DRAFT;
  }
  const page = characterEditView(view, target.character, draft);
  if (page.kind !== 'ready' || page.preview.kind !== 'previewing') {
    return NO_PREVIEW_DRAFT;
  }
  const shown = view.demo?.preview ?? null;
  return {
    draft: page.previewDraft,
    stale: (page.previewDraft === null) !== (shown === null),
  };
}

/** `window.awp.demo`, as far as the page needs it. */
export interface CharacterPreviewApi {
  pickCharacter(characterKey: CharacterKey): Promise<IpcResult<null>>;
  pickState(state: StateCode): Promise<IpcResult<null>>;
  stop(): Promise<IpcResult<null>>;
  setDraft(draft: DemoDraft | null): Promise<IpcResult<null>>;
}

export interface PreviewDraftSender {
  /**
   * Follows the panel (characterPreviewSync, after each render): sends
   * `draft` when it differs from the last one sent, and again when
   * StageView starts to disagree with it (`stale`). One request at a time:
   * what is asked for meanwhile goes once it is answered, only the latest.
   * A failure is logged, not retried; the next change sends again.
   */
  follow(sync: PreviewDraftSync): void;
}

/**
 * The panel's sender of the editing page's draft to main (`demo:set-draft`).
 * At the start main is taken to hold none: it drops the draft when the
 * panel closes. Never rejects, whatever `api` or `logError` do.
 */
export function createPreviewDraftSender(
  api: Pick<CharacterPreviewApi, 'setDraft'>,
  logError: (message: string, ...details: unknown[]) => void = console.error,
): PreviewDraftSender {
  let wanted: DemoDraft | null = null;
  let wantedText = 'null';
  let sentText = 'null';
  /** Send `wanted` even if it was sent last: StageView lost it. */
  let again = false;
  let wasStale = false;
  let sending = false;

  async function pump(): Promise<void> {
    sending = true;
    try {
      while (again || wantedText !== sentText) {
        again = false;
        const draft = wanted;
        sentText = wantedText;
        try {
          const result = await api.setDraft(draft);
          if (!result.ok) {
            logError(
              `[panels] demo:set-draft: ${result.error.code}: ${result.error.message}`,
            );
          }
        } catch (thrown) {
          // setDraft rejected or threw, or logError threw.
          try {
            logError('[panels] demo:set-draft failed', thrown);
          } catch {
            // Nowhere left to report it; the next draft still goes.
          }
        }
      }
    } finally {
      sending = false;
    }
  }

  return {
    follow({ draft, stale }) {
      wanted = draft;
      wantedText = JSON.stringify(draft);
      if (stale && !wasStale) {
        again = true;
      }
      wasStale = stale;
      if (!sending && (again || wantedText !== sentText)) {
        void pump();
      }
    },
  };
}

/** Which of the preview bar's requests failed. */
export type CharacterPreviewKind = 'preview' | 'state' | 'stop';

/** What the bar says when a request fails, before its code and message. */
export const CHARACTER_PREVIEW_FAILURES: Readonly<
  Record<CharacterPreviewKind, string>
> = Object.freeze({
  preview: '無法在畫面上預覽',
  state: '無法切換預覽的狀態',
  stop: '無法結束預覽',
});

/** What the bar shows when `kind` fails (`error` undefined: the call threw). */
export function previewErrorText(
  kind: CharacterPreviewKind,
  error: IpcError | undefined,
): string {
  return patchErrorText(error, CHARACTER_PREVIEW_FAILURES[kind]);
}

/** What the preview bar shows around its controls. */
export interface CharacterPreviewState {
  /** A request is on its way: the bar's controls are disabled. */
  readonly sending: boolean;
  /** Why the last request failed, or null. */
  readonly error: string | null;
}

export const IDLE_CHARACTER_PREVIEW: CharacterPreviewState = Object.freeze({
  sending: false,
  error: null,
});

export interface CharacterPreviewActions {
  /**
   * 在畫面上預覽: demo mode plays `key` from 休息中, turned on (the stage
   * cleared) if it is off, in place of another character if it plays one.
   */
  preview(key: CharacterKey): Promise<void>;
  /** The drop-down: the demo session shows `state`. */
  pickState(state: StateCode): Promise<void>;
  /** 結束預覽: demo mode off, as the tray's 關閉. */
  stop(): Promise<void>;
}

/**
 * The preview bar's logic. `api` is `window.awp.demo`; `onState` hears
 * `sending`, then the outcome. A request is sent unless one is still on
 * its way. What the bar shows comes back through StageView's `demo`
 * (AD-20), never from the reply. Never rejects.
 */
export function createCharacterPreviewActions(
  api: Pick<CharacterPreviewApi, 'pickCharacter' | 'pickState' | 'stop'>,
  onState: (state: CharacterPreviewState) => void,
  logError: (message: string, ...details: unknown[]) => void = console.error,
): CharacterPreviewActions {
  const gate = createOneAtATime(logError);

  function send(
    kind: CharacterPreviewKind,
    channel: string,
    call: () => Promise<IpcResult<null>>,
  ): Promise<void> {
    let error: string | null = null;
    return gate.run(channel, {
      begin() {
        onState({ sending: true, error: null });
      },
      async send() {
        const result = await call();
        if (!result.ok) {
          error = previewErrorText(kind, result.error);
          logError(
            `[panels] ${channel}: ${result.error.code}: ${result.error.message}`,
          );
        }
      },
      failed() {
        error ??= previewErrorText(kind, undefined);
      },
      end() {
        onState({ sending: false, error });
      },
    });
  }

  return {
    preview: (key) =>
      send('preview', 'demo:pick-character', () => api.pickCharacter(key)),
    pickState: (state) =>
      send('state', 'demo:pick-state', () => api.pickState(state)),
    stop: () => send('stop', 'demo:stop', () => api.stop()),
  };
}
