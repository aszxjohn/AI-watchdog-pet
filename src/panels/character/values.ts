/**
 * The values behind the 角色編輯 page's fields: what StageView has saved
 * for each parameter, what the field shows given the draft, and which
 * drafts are changes. No React and no DOM types, so it is unit-tested
 * under Node.
 *
 * A field shows its draft and where the value will come from once saved;
 * a reset shows what it resets to (scaleDefault for 大小, wanderDefault
 * for the wander fields, FIXED_PARAM_DEFAULTS for the others, which a
 * manifest cannot give) and its source. 加入池子 is the value the 角色包
 * page shows: with no draft, each page shows what the other saved.
 */
import {
  FIXED_PARAM_DEFAULTS,
  isValidParamValue,
  wanderActivitySchema,
  wanderSpeedSchema,
  type ParamDecl,
  type ParamValue,
  type Wander,
} from '../../shared/pack-api';
import type { CharacterKey } from '../../shared/packs';
import {
  WANDER_PARAM_FIELDS,
  type SetFixedOp,
  type WanderParam,
} from '../../shared/settings';
import type {
  FixedSource,
  ParamSource,
  StageCharacter,
} from '../../shared/stage-view';
import {
  EDITABLE_PARAMS,
  sameAreas,
  scalePercent,
  type CharacterDraft,
  type EditableParam,
} from './draft';

/** A value of an editable param, as StageView or a draft has it. */
type EditableValue = number | boolean | string | readonly number[];

/** One param of a character as StageView has it. */
interface Saved {
  readonly value: EditableValue;
  readonly source: FixedSource;
  /** What 還原預設 brings it back to, and where that comes from. */
  readonly reset: {
    readonly value: EditableValue;
    readonly source: FixedSource;
  };
}

/** Whether `param` is one field of `wander`. */
function isWanderParam(param: EditableParam): param is WanderParam {
  return Object.hasOwn(WANDER_PARAM_FIELDS, param);
}

/**
 * `param` of `character`. main/settings always sends `fixedSources`,
 * `scaleDefault` and `wanderDefault`; without them a value counts as the
 * stage's.
 */
export function savedOf(
  character: StageCharacter,
  param: EditableParam,
): Saved {
  if (isWanderParam(param)) {
    const field = WANDER_PARAM_FIELDS[param];
    return {
      value: character.fixed.wander[field],
      source: character.fixedSources?.wander?.[field] ?? 'stage',
      reset: character.wanderDefault?.[field] ?? {
        value: FIXED_PARAM_DEFAULTS.wander[field],
        source: 'stage',
      },
    };
  }
  const source = character.fixedSources?.[param] ?? 'stage';
  if (param === 'scale') {
    return {
      value: character.fixed.scale,
      source,
      reset: character.scaleDefault ?? {
        value: FIXED_PARAM_DEFAULTS.scale,
        source: 'stage',
      },
    };
  }
  return {
    value: character.fixed[param],
    source,
    reset: { value: FIXED_PARAM_DEFAULTS[param], source: 'stage' },
  };
}

/**
 * Two values of `param` alike: scales by whole percent, 偏好區域 by the
 * cells they hold (whatever their order).
 */
function sameValue(
  param: EditableParam,
  a: EditableValue,
  b: EditableValue,
): boolean {
  if (param === 'scale' && typeof a === 'number' && typeof b === 'number') {
    return scalePercent(a) === scalePercent(b);
  }
  if (typeof a === 'object' && typeof b === 'object') {
    return sameAreas(a, b);
  }
  return a === b;
}

/** What a field shows: the saved value, or its draft once saved. */
interface Shown {
  readonly value: EditableValue;
  readonly source: FixedSource;
  /** Whether saving the draft changes what is kept. */
  readonly changed: boolean;
}

/**
 * `param` as the page shows it with `draft` (undefined: none). A reset
 * shows what it resets to, and changes something only when the saved value
 * is the user's. A value comes from the user once saved: a `scale` or a
 * `wander` field always (the store keeps it whatever it is), an `inPool`
 * or `badges` unless it is the stage default (the store drops it). A
 * `scale` that is the user's already changes nothing at the same percent;
 * one from the pack or the stage becomes the user's even at the same
 * value. A `wander` field the same as saved changes nothing, whatever its
 * source, as a checkbox turned off and on again changes nothing.
 */
export function shownOf(
  param: EditableParam,
  saved: Saved,
  draft: EditableValue | null | undefined,
): Shown {
  if (draft === undefined) {
    return { value: saved.value, source: saved.source, changed: false };
  }
  if (draft === null) {
    return { ...saved.reset, changed: saved.source === 'user' };
  }
  if (param === 'scale') {
    return {
      value: draft,
      source: 'user',
      changed: saved.source !== 'user' || !sameValue(param, draft, saved.value),
    };
  }
  if (isWanderParam(param)) {
    const changed = !sameValue(param, draft, saved.value);
    return { value: draft, source: changed ? 'user' : saved.source, changed };
  }
  return {
    value: draft,
    source: sameValue(param, draft, saved.reset.value)
      ? saved.reset.source
      : 'user',
    changed: !sameValue(param, draft, saved.value),
  };
}

function isActivityCode(value: unknown): value is Wander['activity'] {
  return wanderActivitySchema.safeParse(value).success;
}

function isSpeedCode(value: unknown): value is Wander['speed'] {
  return wanderSpeedSchema.safeParse(value).success;
}

/**
 * The `setFixed` that saves `value` (null: reset). A scale is sent as the
 * draft has it, already on the grid, and 偏好區域 in cell order (editDraft).
 */
export function setFixedOp(
  key: CharacterKey,
  param: EditableParam,
  value: EditableValue | null,
): SetFixedOp {
  const base = { op: 'setFixed', characterKey: key } as const;
  switch (param) {
    case 'scale':
      return {
        ...base,
        param,
        value: typeof value === 'number' ? value : null,
      };
    case 'inPool':
    case 'badges':
    case 'wanderEnabled':
      return {
        ...base,
        param,
        value: typeof value === 'boolean' ? value : null,
      };
    case 'wanderAreas':
      return {
        ...base,
        param,
        value: typeof value === 'object' && value !== null ? [...value] : null,
      };
    case 'wanderActivity':
      return { ...base, param, value: isActivityCode(value) ? value : null };
    case 'wanderSpeed':
      return { ...base, param, value: isSpeedCode(value) ? value : null };
  }
}

// ---------------------------------------------------------------------------
// The pack's parameters (Story 5.2).

/** One pack parameter of a character as StageView has it. */
interface SavedParam {
  readonly value: ParamValue;
  readonly source: ParamSource;
}

/**
 * The pack parameter `decl` of `character`: its effective value and
 * where it comes from. main/settings always sends `params` with every
 * declared key and `paramSources`; without them it is the declaration's
 * `default`, from the pack.
 */
export function savedParamOf(
  character: StageCharacter,
  decl: ParamDecl,
): SavedParam {
  const value = Object.hasOwn(character.params, decl.key)
    ? character.params[decl.key]
    : undefined;
  const sources = character.paramSources;
  const source =
    sources !== undefined && Object.hasOwn(sources, decl.key)
      ? sources[decl.key]
      : undefined;
  return {
    value: value ?? decl.default,
    source: source ?? 'pack',
  };
}

/** The draft of the pack parameter `decl`, or undefined: none. */
export function paramDraftOf(
  draft: CharacterDraft['params'],
  decl: ParamDecl,
): ParamValue | null | undefined {
  if (draft === undefined || !Object.hasOwn(draft, decl.key)) {
    return undefined;
  }
  return draft[decl.key];
}

/** What a pack parameter's field shows: its saved value, or its draft. */
export interface ShownParam {
  readonly value: ParamValue;
  readonly source: ParamSource;
  /** Whether saving the draft changes what is kept. */
  readonly changed: boolean;
}

/**
 * The pack parameter `decl` as the page shows it with `draft` (undefined:
 * none). A reset shows the declaration's `default`, from the pack, and
 * changes something only when the saved value is the user's. A value the
 * same as saved changes nothing, whatever its source, as for the wander
 * fields; any other becomes the user's. A draft that is not a valid value
 * of the declaration as it is now (the pack changed under it) is passed
 * over: main would refuse it.
 */
export function shownParamOf(
  decl: ParamDecl,
  saved: SavedParam,
  draft: ParamValue | null | undefined,
): ShownParam {
  if (draft === null) {
    return {
      value: decl.default,
      source: 'pack',
      changed: saved.source === 'user',
    };
  }
  if (draft === undefined || !isValidParamValue(decl, draft)) {
    return { ...saved, changed: false };
  }
  const changed = draft !== saved.value;
  return { value: draft, source: changed ? 'user' : saved.source, changed };
}

/** The declarations of `character`'s pack parameters, in manifest order. */
export function paramDeclsOf(character: StageCharacter): readonly ParamDecl[] {
  return character.paramDecls ?? [];
}

/** Whether `draft` changes anything of `character`. */
export function draftChanges(
  character: StageCharacter,
  draft: CharacterDraft,
): boolean {
  return (
    EDITABLE_PARAMS.some(
      (param) =>
        shownOf(param, savedOf(character, param), draft.values[param]).changed,
    ) ||
    paramDeclsOf(character).some(
      (decl) =>
        shownParamOf(
          decl,
          savedParamOf(character, decl),
          paramDraftOf(draft.params, decl),
        ).changed,
    )
  );
}
