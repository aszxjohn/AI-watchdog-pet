/**
 * The character editing page's preview (Story 5.3): the page's unsaved
 * draft, as it goes to main/pool's demo mode (`demo:set-draft`), and how
 * the overlay plays it.
 *
 * The draft is kept in main's memory only, never written to settings.json
 * or assignments.json. main works out what saving it would give (StageView
 * `demo.preview`); `characters` stays what is saved, since the page tells
 * its changed fields by it. Only the overlay swaps the preview in, with
 * withDemoPreview, where it receives the view.
 */
import type { ParamValues } from './pack-api';
import { type CharacterKey, characterKeySchema } from './packs';
import {
  SETTINGS_PATCH_MAX_OPS,
  setFixedOpSchema,
  setParamOpSchema,
} from './settings';
import type { StageFixedParams, StageView } from './stage-view';
import { z } from './zod-setup';

/** One op of a draft: a fixed parameter or a pack parameter. */
export const demoDraftOpSchema = z.discriminatedUnion('op', [
  setFixedOpSchema,
  setParamOpSchema,
]);

export type DemoDraftOp = z.infer<typeof demoDraftOpSchema>;

/**
 * The editing page's draft of one character: the ops saving it would send
 * (`settings:patch`), 1 to SETTINGS_PATCH_MAX_OPS, each for `characterKey`.
 * A page with no change sends null, not an empty draft.
 */
export const demoDraftSchema = z
  .strictObject({
    characterKey: characterKeySchema,
    ops: z.array(demoDraftOpSchema).min(1).max(SETTINGS_PATCH_MAX_OPS),
  })
  .refine(
    (draft) => draft.ops.every((op) => op.characterKey === draft.characterKey),
    { message: "every op is for the draft's character", path: ['ops'] },
  );

export type DemoDraft = z.infer<typeof demoDraftSchema>;

/**
 * One character's values as saving a draft would make them: what
 * main/settings' characters work out for `demo.preview`.
 */
export interface DemoPreviewValues {
  readonly fixed: StageFixedParams;
  readonly params: ParamValues;
}

/**
 * `view` with the demo character's `fixed` and `params` swapped for
 * `demo.preview`'s, for the overlay to draw. A new view when there is a
 * preview and `characters` has its character (the other characters and
 * their other fields stay); else `view` itself. Only `fixed` and `params`
 * are swapped: the character's `fixedSources`, `paramSources` and its
 * other fields stay the saved ones, which the overlay never reads.
 */
export function withDemoPreview(view: StageView): StageView {
  const preview = view.demo?.preview ?? null;
  if (preview === null) {
    return view;
  }
  const key: CharacterKey = preview.characterKey;
  const character = Object.hasOwn(view.characters, key)
    ? view.characters[key]
    : undefined;
  if (character === undefined) {
    return view;
  }
  return {
    ...view,
    characters: {
      ...view.characters,
      [key]: { ...character, fixed: preview.fixed, params: preview.params },
    },
  };
}
