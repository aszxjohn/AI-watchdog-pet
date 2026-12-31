/**
 * overlay/world (Story 4.1): the actors of StageView the stage can place,
 * each with what wandering it and drawing it need. Pure, with the looks
 * passed in.
 *
 * - An actor can be placed when its pack is installed and compatible, its
 *   character is in StageView's `characters` and the pack's look (its
 *   manifest at the version installed) has come; one whose character is
 *   missing from `characters` (or from that manifest) is reported in
 *   `missing`, by pack, and placed nowhere.
 * - Whether it is drawn as the placeholder, or its pack is in trouble, does
 *   not matter here.
 */
import type { LocalBox, PackCharacter } from '../../shared/pack-api';
import type { StageCharacter, StageView } from '../../shared/stage-view';
import type { PackLook } from '../looks';
import { packIdOf } from '../pack-host/rules';
import type { WanderMember } from './walker';

/**
 * An actor the stage can place (stageMembers), with what wandering it
 * (wander.ts: `key` is its `actorId`) and drawing it need.
 */
export interface StageMember extends WanderMember {
  readonly bounds: LocalBox;
  /** Its character's `badges` fixed parameter. */
  readonly badges: boolean;
  readonly actor: StageView['actors'][number];
  readonly look: PackLook;
  readonly character: PackCharacter;
}

/** The actors the stage can place, and the packs with one it cannot. */
export interface StageMembers {
  /** In StageView's order. */
  readonly members: readonly StageMember[];
  /**
   * The installed packs with an actor whose character the stage has no
   * values for (StageView's `characters`, or the pack's manifest).
   */
  readonly missing: ReadonlySet<string>;
}

/**
 * The actors of `view` the stage can place (see the module comment): its
 * pack installed and compatible, its character in StageView's `characters`
 * and in the pack's look, which has come at the version installed. Whether
 * it is drawn as the placeholder, or its pack is in trouble, does not
 * matter here. wander-stage.ts hands these to wander.ts each tick (Story
 * 4.1), and renderer/scene.ts's buildScene draws those with a place.
 */
export function stageMembers(
  view: Pick<StageView, 'actors' | 'characters' | 'packs'>,
  look: (packId: string) => PackLook | undefined,
): StageMembers {
  const installed = new Map(
    view.packs.installed.map((pack) => [pack.id, pack]),
  );
  const missing = new Set<string>();
  const members: StageMember[] = [];
  for (const actor of view.actors) {
    const packId = packIdOf(actor.characterKey);
    const pack = installed.get(packId);
    if (pack === undefined || !pack.compatibility.compatible) {
      // pack-host logs these: they get no sandbox.
      continue;
    }
    const values: StageCharacter | undefined =
      view.characters[actor.characterKey];
    if (values === undefined) {
      missing.add(packId);
      continue;
    }
    const packLook = look(packId);
    if (packLook === undefined || packLook.version !== pack.version) {
      continue;
    }
    const character = packLook.character(
      actor.characterKey.slice(packId.length + 1),
    );
    if (character === undefined) {
      missing.add(packId);
      continue;
    }
    members.push({
      key: actor.actorId,
      bounds: character.bounds,
      hitbox: character.hitbox,
      scale: values.fixed.scale,
      badges: values.fixed.badges,
      wander: values.fixed.wander,
      actor,
      look: packLook,
      character,
    });
  }
  return { members, missing };
}
