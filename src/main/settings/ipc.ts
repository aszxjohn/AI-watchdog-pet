import { settingsGet, settingsPatch } from '../../shared/ipc';
import type { SettingsPatch } from '../../shared/settings';
import type { ChannelRenderers } from '../ipc/origin';
import { registerIpcHandler } from '../ipc/register';
import { logEvent } from '../log/run-log';
import type { CharactersSource } from './characters';
import type { SettingsStore } from './store';

/** Only the panels read or change settings; the overlay gets `sender-rejected`. */
export const SETTINGS_RENDERERS: ChannelRenderers = ['panels'];

/**
 * Runs a change as one StageView delta (main/stage-view's batch(); main.ts
 * hands the hub itself). Synchronous: answers what `run` returns, and
 * throws what it throws.
 */
export interface SettingsPatchBatch {
  batch<T>(run: () => T): T;
}

/**
 * Throws, naming no value, unless each `setParam` of `patch` that is not a
 * reset (`value: null`) fits its character's declaration as the manifests
 * are now (Story 5.2): the store has no manifest, so this is where a pack
 * parameter's value is checked. One that does not fit refuses the whole
 * patch, before any of it is applied.
 */
function checkParams(
  patch: SettingsPatch,
  characters: Pick<CharactersSource, 'isValidParam'>,
): void {
  for (const op of patch.ops) {
    if (
      op.op === 'setParam' &&
      op.value !== null &&
      !characters.isValidParam(op.characterKey, op.key, op.value)
    ) {
      logEvent(
        'settings',
        `patch refused: setParam ${op.characterKey} ${op.key} does not fit the character's declaration; nothing changed`,
        'warn',
      );
      throw new Error('a setParam value does not fit its declaration');
    }
  }
}

/**
 * The only settings channels (AD-23): `settings:get` and `settings:patch`.
 * registerIpcHandler has already validated the patch against the shared
 * schema, so an invalid one never reaches the store; a `setParam` whose
 * value does not fit its character's declaration (`characters`, by the
 * manifests as they are now) refuses the whole patch too (Story 5.2). A
 * patch runs in one StageView batch (Story 3.6, Epic 1 retro R10):
 * everything it changes at once (settings, and through their listeners
 * canvas, sessions, actors, characters) reaches the renderers as one delta.
 */
export function registerSettingsHandlers(
  store: Pick<SettingsStore, 'get' | 'patch'>,
  stageView: SettingsPatchBatch,
  characters: Pick<CharactersSource, 'isValidParam'>,
): void {
  registerIpcHandler(settingsGet, SETTINGS_RENDERERS, () => store.get());
  registerIpcHandler(settingsPatch, SETTINGS_RENDERERS, (_event, patch) => {
    checkParams(patch, characters);
    return stageView.batch(() => store.patch(patch));
  });
}
