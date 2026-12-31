/**
 * The 角色編輯 page's fixed wording: its labels, headings and hints, and the
 * words for where a value comes from. No React and no DOM types, so it is
 * unit-tested under Node.
 */
import {
  WANDER_ACTIVITY_CODES,
  WANDER_SPEED_CODES,
} from '../../shared/pack-api';
import type { FixedSource } from '../../shared/stage-view';

export const CHARACTER_PICKER_LABEL = '角色';
export const NO_CHARACTERS_TEXT = '還沒有可編輯的角色';
export const CHARACTER_NOT_FOUND_TEXT = '找不到這個角色';
export const FIXED_PARAMS_HEADING = '固定參數';
/** The page's lower half: the parameters the pack declares (Story 5.2). */
export const PACK_PARAMS_HEADING = '角色包參數';
/** Under 角色包參數 when the character declares no parameter. */
export const NO_PACK_PARAMS_TEXT = '這個角色沒有可調整的參數';
export const SCALE_LABEL = '大小';
export const BADGES_LABEL = '名牌與標記';
export const WANDER_ENABLED_LABEL = '是否遊走';
export const WANDER_AREAS_LABEL = '偏好區域';
export const WANDER_ACTIVITY_LABEL = '活動量';
export const WANDER_SPEED_LABEL = '速度';
/** Beside 偏好區域 while one cell is left on, which cannot be turned off. */
export const WANDER_AREAS_MIN_HINT = '至少選一格';
export const RESET_LABEL = '還原預設';
export const DISCARD_LABEL = '放棄修改';
export const UNSAVED_MARK = '未儲存';
export const LEAVE_QUESTION = '有未儲存的修改，要放棄嗎？';
export const LEAVE_DISCARD_LABEL = '放棄';
export const LEAVE_STAY_LABEL = '留下';
/** The preview bar (Story 5.3): plays the character on the canvas. */
export const PREVIEW_LABEL = '在畫面上預覽';
/** Beside 在畫面上預覽 while demo mode plays this character. */
export const PREVIEWING_TEXT = '預覽中';
/** The preview's state drop-down. */
export const PREVIEW_STATE_LABEL = '狀態';
export const STOP_PREVIEW_LABEL = '結束預覽';

/**
 * The picker's disabled first option while the URL names a character that
 * is not there (CHARACTER_NOT_FOUND_TEXT is said once, below the picker).
 */
export const CHARACTER_PICKER_PLACEHOLDER = '選擇角色';

/** What a failed save says before its code and message. */
export const CHARACTER_EDIT_PATCH_FAILED = '無法儲存角色設定';

/** How the page words each source code StageView carries. */
export const FIXED_SOURCE_TEXTS: Readonly<Record<FixedSource, string>> =
  Object.freeze({
    user: '我的設定',
    pack: '角色包建議',
    stage: '舞台預設',
  });

/** The line beside a field: `來源：我的設定`, `（未儲存）` added for a draft. */
export function sourceText(source: FixedSource, unsaved: boolean): string {
  return `來源：${FIXED_SOURCE_TEXTS[source]}${unsaved ? `（${UNSAVED_MARK}）` : ''}`;
}

// ---------------------------------------------------------------------------
// The wander preference (Story 5.1's second half).

/** How the page words each activity code. */
export const WANDER_ACTIVITY_TEXTS: Readonly<
  Record<(typeof WANDER_ACTIVITY_CODES)[number], string>
> = Object.freeze({ low: '低', medium: '中', high: '高' });

/** How the page words each speed code. */
export const WANDER_SPEED_TEXTS: Readonly<
  Record<(typeof WANDER_SPEED_CODES)[number], string>
> = Object.freeze({ slow: '慢', medium: '中', fast: '快' });

/**
 * The name of each cell of the 偏好區域 grid, by its number (row by row
 * from the top left, as wanderAreaSchema numbers them): what a screen
 * reader names its button by, and its text.
 */
export const WANDER_AREA_NAMES: readonly string[] = Object.freeze([
  '左上',
  '中上',
  '右上',
  '左中',
  '中央',
  '右中',
  '左下',
  '中下',
  '右下',
]);
