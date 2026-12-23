/**
 * main/packs (Epic 4 and 5 retro S5): gives a pack another try once a value
 * its characters play with changed. A value can be what makes a pack's
 * sandbox fail, so the failures counted (runtime-failures.ts) and the mark
 * that took the pack out of the pool say nothing about the new values.
 *
 * - The values of a pack: each of its characters' fixed parameters and pack
 *   parameters, as saved (StageView's `characters` section) and as the
 *   stage plays them now (the same, or the character editing page's
 *   unsaved ones while they show: `demo.preview`). Leaving the preview,
 *   dropping its changes, changing one again and saving are each a change;
 *   a preview that differs in nothing from what is saved is none.
 * - Each change of either section compares every pack's values with the
 *   last ones, and clears the failures of the packs whose values differ
 *   (the store's clearFailures: nothing when there are none), the other
 *   packs' staying as they are. The new values then count from 0.
 * - A pack seen for the first time has changed nothing, and one that left
 *   the `characters` section (removed, or its manifest not readable for
 *   now) is compared with its last values when it is back. Importing or
 *   removing a pack goes by the store's save(), which has cleared its
 *   failures by the time its values are compared here.
 *
 * The values are compared in memory only and never logged.
 */
import { packIdOf } from '../../shared/packs';
import type {
  StageViewCharactersSections,
  StageViewDemoSections,
} from '../../shared/stage-view';
import type { PacksStore } from './store';

export interface PackValuesOptions {
  /** main/settings' characters: every character's saved values. */
  readonly characters: {
    get(): StageViewCharactersSections;
    onChange(listener: () => void): () => void;
  };
  /** main/pool's demo mode's section: the preview's values. */
  readonly demo: {
    get(): StageViewDemoSections;
    onChange(listener: () => void): () => void;
  };
  readonly store: Pick<PacksStore, 'clearFailures'>;
  /**
   * Runs `run` as one change (default: runs it); main.ts: one StageView
   * batch, so a mark gone and the actors that come back are one delta.
   */
  readonly batch?: (run: () => void) => void;
}

/** Each pack's values, by pack id, as one text to compare. */
function valuesByPack(
  { characters }: StageViewCharactersSections,
  { demo: { preview } }: StageViewDemoSections,
): ReadonlyMap<string, string> {
  const byPack = new Map<string, string>();
  for (const [key, { fixed, params }] of Object.entries(characters)) {
    const saved = [fixed, params];
    const played =
      preview?.characterKey === key ? [preview.fixed, preview.params] : saved;
    const packId = packIdOf(key);
    byPack.set(
      packId,
      `${byPack.get(packId) ?? ''}${JSON.stringify([key, saved, played])}`,
    );
  }
  return byPack;
}

/**
 * Follows the values of every pack from now on, clearing in `store` the
 * failures of each one whose values change (see the module comment).
 * main.ts calls it once StageView, the characters and demo mode follow what
 * they do, so each hears a change before the mark it clears goes.
 */
export function watchPackValues({
  characters,
  demo,
  store,
  batch = (run) => {
    run();
  },
}: PackValuesOptions): void {
  const last = new Map(valuesByPack(characters.get(), demo.get()));

  function compare(): void {
    const changed: string[] = [];
    for (const [packId, values] of valuesByPack(characters.get(), demo.get())) {
      const before = last.get(packId);
      // Taken first: clearing a mark is a packs change, which may bring
      // the same sections round again.
      last.set(packId, values);
      if (before !== undefined && before !== values) {
        changed.push(packId);
      }
    }
    if (changed.length === 0) {
      return;
    }
    batch(() => {
      for (const packId of changed) {
        store.clearFailures(packId);
      }
    });
  }

  characters.onChange(compare);
  demo.onChange(compare);
}
