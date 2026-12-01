/**
 * A stand-in for the panels' `window.awp.settings.patch` whose replies the
 * test hands out one by one, so it can look at a page's state while a
 * patch is on its way.
 */
import { vi } from 'vitest';
import type { IpcResult } from '../../src/shared/ipc';
import type {
  SettingsPatch,
  SettingsPatchResult,
} from '../../src/shared/settings';

export type PatchReply = IpcResult<SettingsPatchResult>;

/**
 * `patch` records each call in `calls` and stays pending until `answer`
 * resolves (or `fail` rejects) the oldest one.
 */
export function manualPatch() {
  const calls: SettingsPatch[] = [];
  const pending: {
    resolve: (reply: PatchReply) => void;
    reject: (error: unknown) => void;
  }[] = [];
  const patch = vi.fn(
    (next: SettingsPatch) =>
      new Promise<PatchReply>((resolve, reject) => {
        calls.push(next);
        pending.push({ resolve, reject });
      }),
  );
  return {
    patch,
    calls,
    answer: (reply: PatchReply) => pending.shift()?.resolve(reply),
    fail: (error: unknown) => pending.shift()?.reject(error),
  };
}
