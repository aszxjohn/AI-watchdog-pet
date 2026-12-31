/**
 * The 角色編輯 page (Story 5.1): it edits one character's fixed parameters
 * (大小, 加入池子, 名牌與標記, and the wander preference: 是否遊走, 偏好區域,
 * 活動量, 速度) and, under them, the parameters its pack declares
 * (角色包參數, Story 5.2), saved together by 儲存 (CharacterEditForm.tsx),
 * under a preview bar (Story 5.3, CharacterPreviewBar.tsx): 在畫面上預覽
 * plays the character on the canvas with demo mode, and while it does, the
 * unsaved changes show on it at once. This file is the page's frame: the
 * question before leaving, the character picker, and which of the two
 * goes under it. The logic is this folder's .ts files.
 */
import type { PanelTarget } from '../../shared/panels';
import type { PanelsApi } from '../../shared/preload-api';
import type { StageViewSnapshot } from '../../shared/stage-view';
import { CharacterEditForm, type DraftUpdate } from './CharacterEditForm';
import { CharacterPreviewBar } from './CharacterPreviewBar';
import type { CharacterDraft } from './draft';
import { leaveConfirm } from './navigation';
import { CHARACTER_PICKER_LABEL, CHARACTER_PICKER_PLACEHOLDER } from './texts';
import { characterEditView } from './view';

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
export function CharacterEdit({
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
