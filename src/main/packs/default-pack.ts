/**
 * main/packs (Story 3.10): installs the character pack the app ships with,
 * once. The build puts it next to main.cjs (DEFAULT_PACK_FILE, from
 * scripts/default-pack-plugin.ts); main.ts calls this once ready, after the
 * steps the app cannot do without.
 *
 * - `default-pack.json` in the packs folder is the mark that it was done:
 *   while that file exists nothing happens, so a pack the user removed does
 *   not come back. Only whether it exists counts, never what it holds (a
 *   damaged one is still the mark). It holds the pack's id and the version
 *   installed then, for a later story that may update the pack. The store's
 *   start-up cleanup leaves the file alone.
 * - Without it, the pack goes through the same check and install as an
 *   import (inspect.ts, install.ts), but not through the importer, so the
 *   角色包 page shows no import result. A pack of that id the user has
 *   installed already, any version, is left as it is.
 * - The mark is written last, once the pack is installed (or was already).
 *   Anything that fails before leaves no mark, and the next start tries
 *   again; when only the mark cannot be written, the pack stays, and the
 *   next start finds it installed and writes the mark.
 *
 * Never throws or rejects. A failure is one error line, with codes and the
 * pack id only, never a path: installPack logs its own.
 */
import nodeFs from 'node:fs';
import path from 'node:path';
import { errorCode, logEvent, type ConsoleLevel } from '../log/run-log';
import {
  writeFileAtomic,
  type AtomicWriteFs,
  type BrokenFileFs,
} from '../persist/files';
import type { inspectPack, PackInstallPlan } from './inspect';
import type { PackInstallResult } from './install';
import type { PacksStore } from './store';

/** The mark's file name inside the packs folder. */
export const DEFAULT_PACK_MARK_FILE = 'default-pack.json';

/** The mark's `schemaVersion` (AD-3: every file main writes has one). */
const MARK_SCHEMA_VERSION = 1;

/** The parts of node:fs the mark needs; tests inject failures. */
export type DefaultPackFs = AtomicWriteFs & Pick<BrokenFileFs, 'existsSync'>;

export interface DefaultPackOptions {
  readonly store: PacksStore;
  /** The `.awpet` the app ships with. */
  readonly file: string;
  /** inspectPack. */
  readonly inspect: typeof inspectPack;
  /** installPack, in one StageView batch (main.ts). */
  readonly install: (
    store: PacksStore,
    plan: PackInstallPlan,
  ) => PackInstallResult;
  readonly fs?: DefaultPackFs;
}

function log(message: string, level: ConsoleLevel = 'info'): void {
  logEvent('packs', message, level);
}

/** Installs the pack in `file` unless that was done before (see above). */
export async function installDefaultPack({
  store,
  file,
  inspect,
  install,
  fs = nodeFs,
}: DefaultPackOptions): Promise<void> {
  const mark = path.join(store.dir, DEFAULT_PACK_MARK_FILE);
  try {
    if (fs.existsSync(mark)) {
      return;
    }
    const inspection = await inspect(file, store);
    if (!inspection.ok) {
      log(
        `could not install the pack the app ships with: ${inspection.rejection.code}`,
        'error',
      );
      return;
    }
    const { plan } = inspection;
    // The user's own copy: installed when the file was checked, or by an
    // import since.
    const own = store.find(plan.packId) ?? plan.previous;
    if (own !== null) {
      log(
        `pack ${plan.packId}, which the app ships with, is installed already; left as it is`,
      );
    } else if (!install(store, plan).ok) {
      // installPack logged why.
      return;
    }
    const text = JSON.stringify(
      {
        schemaVersion: MARK_SCHEMA_VERSION,
        packId: plan.packId,
        version: own?.version ?? plan.version,
      },
      null,
      2,
    );
    try {
      writeFileAtomic(fs, mark, `${text}\n`);
    } catch (error) {
      log(
        `pack ${plan.packId} is installed, but ${DEFAULT_PACK_MARK_FILE} could not be written (${errorCode(error)}); the next start writes it`,
        'error',
      );
    }
  } catch (error) {
    log(
      `could not install the pack the app ships with: ${errorCode(error)}`,
      'error',
    );
  }
}
