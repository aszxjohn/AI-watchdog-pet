/**
 * A stand-in for the panels' `window.awp.settings.patch` whose replies the
 * test hands out one by one, so it can look at a page's state while a
 * patch is on its way; manualCall is the same for any one-argument call
 * (`window.awp.demo.*`, Story 5.3).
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

/**
 * A one-argument call (`A`; void for none) answering `R`: `call` records
 * each argument in `calls` and stays pending until `answer` resolves (or
 * `fail` rejects) the oldest one.
 */
export function manualCall<A, R>() {
  const calls: A[] = [];
  const pending: {
    resolve: (reply: R) => void;
    reject: (error: unknown) => void;
  }[] = [];
  const call = vi.fn(
    (arg: A) =>
      new Promise<R>((resolve, reject) => {
        calls.push(arg);
        pending.push({ resolve, reject });
      }),
  );
  return {
    call,
    calls,
    answer: (reply: R) => pending.shift()?.resolve(reply),
    fail: (error: unknown) => pending.shift()?.reject(error),
  };
}
