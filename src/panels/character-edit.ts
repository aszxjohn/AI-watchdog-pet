/**
 * The names this file exported while it held all of the 角色編輯 page's
 * logic, re-exported one by one from where each lives now (retro D7), so
 * test/panels/character-edit.test.ts and test/e2e/character-edit.spec.ts
 * keep importing from here. Code under src/ imports the files in
 * src/panels/character/ directly. This file goes once those tests are
 * split the same way.
 *
 * The page's logic, by job (each file says more):
 * - texts.ts: the page's fixed wording.
 * - characters.ts: which characters can be edited, and which one the URL
 *   selects.
 * - draft.ts: the draft, and how what the user enters becomes a value in
 *   it.
 * - values.ts: what is saved for each parameter, what a field shows given
 *   the draft, and which drafts are changes.
 * - field-views.ts: what one field shows.
 * - view.ts: what the whole page shows, and the patch 儲存 sends.
 * - navigation.ts: the question before leaving with unsaved changes.
 * - save.ts: what pressing 儲存 does.
 * - preview.ts: 在畫面上預覽.
 */
export {
  BADGES_LABEL,
  CHARACTER_EDIT_PATCH_FAILED,
  CHARACTER_NOT_FOUND_TEXT,
  CHARACTER_PICKER_LABEL,
  CHARACTER_PICKER_PLACEHOLDER,
  DISCARD_LABEL,
  FIXED_PARAMS_HEADING,
  FIXED_SOURCE_TEXTS,
  LEAVE_DISCARD_LABEL,
  LEAVE_QUESTION,
  LEAVE_STAY_LABEL,
  NO_CHARACTERS_TEXT,
  NO_PACK_PARAMS_TEXT,
  PACK_PARAMS_HEADING,
  PREVIEW_LABEL,
  PREVIEW_STATE_LABEL,
  PREVIEWING_TEXT,
  RESET_LABEL,
  SCALE_LABEL,
  sourceText,
  STOP_PREVIEW_LABEL,
  UNSAVED_MARK,
  WANDER_ACTIVITY_LABEL,
  WANDER_ACTIVITY_TEXTS,
  WANDER_AREA_NAMES,
  WANDER_AREAS_LABEL,
  WANDER_AREAS_MIN_HINT,
  WANDER_ENABLED_LABEL,
  WANDER_SPEED_LABEL,
  WANDER_SPEED_TEXTS,
} from './character/texts';
export { characterOptions } from './character/characters';
export type { CharacterOption } from './character/characters';
export {
  EDITABLE_PARAMS,
  editDraft,
  editParamDraft,
  SCALE_PERCENT,
  scaleFromPercent,
  scalePercent,
  scalePercentText,
  toggledAreas,
} from './character/draft';
export type {
  CharacterDraft,
  DraftValue,
  EditableParam,
} from './character/draft';
export { ASSET_THUMBNAIL_SIZE, paramValueText } from './character/field-views';
export type {
  AreaCellView,
  AreasFieldView,
  AssetOptionView,
  AssetThumbnailView,
  ChoiceFieldView,
  ChoiceOptionView,
  FixedFieldView,
  PackParamFieldView,
  ParamAssetView,
  ParamRangeView,
  ParamSelectOptionView,
  ParamSelectView,
  ParamToggleView,
  ScaleFieldView,
  ThumbnailCrop,
  ToggleFieldView,
} from './character/field-views';
export { characterEditView, PREVIEW_STATE_OPTIONS } from './character/view';
export type {
  CharacterEditView,
  CharacterPicker,
  CharacterPreviewView,
  PreviewStateOption,
} from './character/view';
export { leaveConfirm, panelNavigation } from './character/navigation';
export type {
  LeaveButton,
  LeaveConfirm,
  PanelNavigation,
} from './character/navigation';
export {
  createCharacterEditActions,
  IDLE_CHARACTER_EDIT_ACTIONS,
  saveErrorText,
} from './character/save';
export type {
  CharacterEditActions,
  CharacterEditActionState,
  CharacterEditApi,
  CharacterEditOutcome,
} from './character/save';
export {
  CHARACTER_PREVIEW_FAILURES,
  characterPreviewSync,
  createCharacterPreviewActions,
  createPreviewDraftSender,
  IDLE_CHARACTER_PREVIEW,
  previewErrorText,
} from './character/preview';
export type {
  CharacterPreviewActions,
  CharacterPreviewApi,
  CharacterPreviewKind,
  CharacterPreviewState,
  PreviewDraftSender,
  PreviewDraftSync,
} from './character/preview';
