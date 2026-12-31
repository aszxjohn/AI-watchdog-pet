/**
 * Which characters the 角色編輯 page can edit, and which one the URL
 * selects. No React and no DOM types, so it is unit-tested under Node.
 *
 * The characters: every one StageView's `characters` section has (the
 * installed packs that fit this stage's API), packs by id and each
 * pack's in the manifest's order, as the 角色包 page lists them, named
 * characterLabel. The page opens on the one the URL names
 * (`#/character/<packId>/<characterId>`, the 角色包 page's 編輯… links),
 * else on the first. One the URL names that is not there (removed, or
 * its pack does not fit the API) says 找不到這個角色 and the picker still
 * offers the others; with none at all the page says 還沒有可編輯的角色.
 * Choosing another character changes the URL.
 */
import {
  characterKey,
  characterLabel,
  type CharacterKey,
} from '../../shared/packs';
import { characterPageHash, type PanelTarget } from '../../shared/panels';
import type { StageView } from '../../shared/stage-view';
import { isolatedName } from '../pack-import';
import { compareIds } from '../pack-list';

// ---------------------------------------------------------------------------
// The characters.

/** One character of the picker. */
export interface CharacterOption {
  readonly key: CharacterKey;
  /** characterLabel, each name isolated (isolatedName). */
  readonly label: string;
  /** characterPageHash: choosing it sets the URL to this. */
  readonly hash: string;
}

/**
 * Every character the page can edit, in the 角色包 page's order: packs by
 * id, each pack's in the manifest's order; only the ones StageView's
 * `characters` section has.
 */
export function characterOptions(
  view: Pick<StageView, 'packs' | 'characters'>,
): readonly CharacterOption[] {
  return [...view.packs.installed]
    .sort((a, b) => compareIds(a.id, b.id))
    .flatMap((pack) =>
      pack.characters.flatMap((character): CharacterOption[] => {
        const key = characterKey(pack.id, character.id);
        if (!Object.hasOwn(view.characters, key)) {
          return [];
        }
        return [
          {
            key,
            label: characterLabel(
              isolatedName(character.name),
              isolatedName(pack.name),
            ),
            hash: characterPageHash(key),
          },
        ];
      }),
    );
}

/**
 * The character `target` puts on the editing page: the one it names
 * (there or not), else the first of `options`; null for another page or
 * when there is none.
 */
export function selectedKey(
  options: readonly CharacterOption[],
  target: PanelTarget,
): CharacterKey | null {
  if (target.page !== 'character') {
    return null;
  }
  return target.character ?? options[0]?.key ?? null;
}
