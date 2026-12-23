/**
 * main/packs (Story 3.2, AD-23): the only owner and writer of
 * `userData/packs/`: `index.json` lists the installed packs (each pack id
 * once, with one version), and each one's files are in
 * `packs/<packId>/<version>/`. The store offers StageView its `packs`
 * section the way main/pool offers `pool` (get() and onChange()); it
 * depends on neither main/detection nor main/pool. Each pack in the section
 * says whether its `apiVersion` fits this stage (Story 3.5): one installed
 * before the app changed its API version may not.
 *
 * Loading follows main/pool's rules and never loses the user's file:
 * - no index.json: no packs installed; nothing is created;
 * - unreadable (e.g. EACCES): no packs installed, and this run never
 *   writes index.json (so nothing can be installed);
 * - unusable (not JSON, not an object, bad `schemaVersion`, newer than
 *   this build, a migration that fails, or content that fails the shared
 *   schema): renamed to `index.json.broken-<YYYYMMDD-HHmmss>` and no packs
 *   installed; if the rename fails, this run never writes.
 * The entries read are sorted by pack id.
 *
 * Then, once, the start-up cleanup of what an install left behind (a crash,
 * a failed rollback). Always: the `.staging-…` folders and a leftover
 * `index.json.tmp` go. Only when index.json was read is it the truth:
 * - a `.backup-<packId>@<version>@…` folder of the version index.json
 *   names, whose folder is missing, goes back in place (an install that
 *   stopped halfway through replacing the same version); other backups go;
 * - the version folders of an installed pack other than its installed
 *   version go, and so do the folders of pack ids it does not list.
 * With no index.json, or one unreadable or set aside, pack folders and
 * backups stay (nothing says which are still wanted) and one line counts
 * them. Only names this module could have made are touched (a pack id, a
 * version, its own prefixes); one line counts what went.
 *
 * Last, a pack whose folder (`packs/<id>/<version>/`) is missing is left
 * out of the list, with an error line each; index.json is not rewritten
 * for it (the next save drops it).
 *
 * Changes come only through save() (install.ts): index.json is written
 * through main/persist (temp file, fsync, rename) and only then does the
 * store take the new entries and tell its listeners. fs is synchronous on
 * purpose, as in main/settings and main/pool. Log lines carry counts,
 * reasons, error codes and pack ids only, never a path or file contents.
 *
 * The packs' sandbox failures (Story 3.9) are kept here too, in memory
 * only (never in index.json; the next run starts without them), by pack
 * id: the version they are of, how many there were (countFailure), and,
 * once runtime-failures.ts marks that version failed (markFailed), the
 * reason. Only the version installed now counts. The mark is in the
 * pack's StagePack (`runtimeFailed`), so marking tells the listeners;
 * nothing is written. A save() that replaces a pack's entry (importing it
 * again, any version, the same one included) or leaves it out (removing
 * it) clears its count and mark before the listeners hear the change. So
 * does clearFailures(), which value-changes.ts calls when a value of one of
 * the pack's characters changed.
 */
import nodeFs from 'node:fs';
import path from 'node:path';
import {
  checkApiCompatibility,
  packIdSchema,
  packVersionSchema,
} from '../../shared/pack-api';
import {
  PACKS_SCHEMA_VERSION,
  packIndexFileSchema,
  type PackIndexEntry,
  type StagePack,
} from '../../shared/packs';
import type { SandboxFailureReason } from '../../shared/sandbox';
import type { StageViewPacksSections } from '../../shared/stage-view';
import type { z } from '../../shared/zod-setup';
import { errorCode, logEvent, type ConsoleLevel } from '../log/run-log';
import {
  renameBroken,
  writeFileAtomic,
  type AtomicWriteFs,
  type BrokenFileFs,
} from '../persist/files';
import type { FileMigrations } from '../persist/migrate';
import {
  readVersionedFile,
  type VersionedFileFs,
} from '../persist/versioned-file';

/** The index's file name inside the packs folder. */
export const PACKS_INDEX_FILE = 'index.json';

/**
 * Prefixes of the temporary folders install.ts makes in the packs folder:
 * the new files before they go in place, and an installed folder of the
 * same version while it is being replaced. A pack id cannot start with `.`.
 */
export const STAGING_PREFIX = '.staging-';
export const BACKUP_PREFIX = '.backup-';

/** What writeFileAtomic leaves behind when it stops before its rename. */
const INDEX_TEMP_FILE = `${PACKS_INDEX_FILE}.tmp`;

/**
 * The name of the folder an installed version waits in while install.ts
 * replaces it with the same version: `.backup-<packId>@<version>@<token>`
 * (neither an id nor a version has `@`), so the start-up cleanup knows
 * where it goes back.
 */
export function backupFolderName(
  packId: string,
  version: string,
  token: string,
): string {
  return `${BACKUP_PREFIX}${packId}@${version}@${token}`;
}

/** The pack and version a backupFolderName names, if it is one. */
function backupOf(
  name: string,
): { readonly packId: string; readonly version: string } | undefined {
  if (!name.startsWith(BACKUP_PREFIX)) {
    return undefined;
  }
  const [packId, version] = name.slice(BACKUP_PREFIX.length).split('@');
  if (
    packId === undefined ||
    version === undefined ||
    !packIdSchema.safeParse(packId).success ||
    !packVersionSchema.safeParse(version).success
  ) {
    return undefined;
  }
  return { packId, version };
}

/** What the cleanup needs of a directory entry. */
export interface PacksDirEntry {
  readonly name: string;
  isDirectory(): boolean;
}

/** The parts of node:fs the store uses; tests inject failures. */
export interface PacksFs extends AtomicWriteFs, BrokenFileFs, VersionedFileFs {
  readdirSync(dir: string, options: { withFileTypes: true }): PacksDirEntry[];
  rmSync(target: string, options: { recursive: true; force: true }): void;
}

/** Forward-only migrations of index.json; empty while it is at 1. */
export const PACKS_MIGRATIONS: FileMigrations = Object.freeze({});

export interface PacksStoreOptions {
  /** The packs folder (`userData/packs`). */
  readonly dir: string;
  readonly fs?: PacksFs;
  readonly now?: () => number;
  readonly migrations?: FileMigrations;
  /** The version this build reads and writes; tests raise it to run migrations. */
  readonly schemaVersion?: number;
}

export type PacksListener = (sections: StageViewPacksSections) => void;

export interface PacksStore {
  /** The packs folder. */
  readonly dir: string;
  /** False once index.json could not be kept safe this run. */
  readonly canWrite: boolean;
  /** The `packs` section: the installed packs, sorted by id. */
  get(): StageViewPacksSections;
  /** Called after every change. Returns an unsubscribe. */
  onChange(listener: PacksListener): () => void;
  /** Every installed pack, sorted by id. */
  list(): readonly PackIndexEntry[];
  /** The installed pack of `packId`, if any. */
  find(packId: string): PackIndexEntry | undefined;
  /**
   * Writes index.json with `entries` (sorted by id on the way) and, once it
   * is written, takes them and tells the listeners. A pack whose entry is
   * not in `entries` any more, or is another object than the one list()
   * and find() give (a new install, even of the same version), has its
   * sandbox failures and mark (Story 3.9) cleared first. Throws what
   * failed (entries that fail the shared schema, a write that fails, or no
   * writing this run); nothing changes then.
   */
  save(entries: readonly PackIndexEntry[]): void;
  /**
   * Counts one more sandbox failure of `packId` at `version` (Story 3.9),
   * in memory only, and answers how many that version has had this run;
   * undefined, counting nothing, when `version` is not the one installed
   * now (or the pack is not installed).
   */
  countFailure(packId: string, version: string): number | undefined;
  /**
   * Marks `packId` at `version` failed for this run (Story 3.9): from now
   * on its StagePack carries `runtimeFailed: reason`. Writes nothing;
   * tells the listeners. Answers whether it marked: false, changing
   * nothing, when `version` is not the one installed now or is marked
   * already (the first reason stays).
   */
  markFailed(
    packId: string,
    version: string,
    reason: SandboxFailureReason,
  ): boolean;
  /**
   * Clears `packId`'s sandbox failures and mark, so its version counts from
   * 0 again: value-changes.ts calls it when a value of one of its
   * characters changed. Writes nothing; tells the listeners only when the
   * pack was marked. Nothing at all when it has no failure this run.
   */
  clearFailures(packId: string): void;
}

/** One pack's sandbox failures this run (Story 3.9), of one version. */
interface PackFailures {
  readonly version: string;
  count: number;
  /** Why the version was marked failed; null while it is not. */
  marked: SandboxFailureReason | null;
}

/** How loading went; it decides what the cleanup may remove. */
type LoadOutcome = 'loaded' | 'missing' | 'set-aside' | 'unreadable';

interface Loaded {
  readonly entries: readonly PackIndexEntry[];
  readonly outcome: LoadOutcome;
  readonly canWrite: boolean;
}

const NO_PACKS: readonly PackIndexEntry[] = Object.freeze([]);

function log(message: string, level: ConsoleLevel = 'info'): void {
  logEvent('packs', message, level);
}

/** The field paths a failed parse names, `(root)` for the object itself. */
function failedFields(issues: z.ZodError['issues']): string {
  const paths = new Set<string>();
  for (const issue of issues) {
    const named =
      issue.code === 'unrecognized_keys'
        ? issue.keys.map((key) => [...issue.path, key])
        : [issue.path];
    for (const part of named) {
      paths.add(part.length === 0 ? '(root)' : part.map(String).join('.'));
    }
  }
  return [...paths].join(', ');
}

/** Sorted by pack id, in code-unit order, frozen. */
function sortedById(
  entries: readonly PackIndexEntry[],
): readonly PackIndexEntry[] {
  return Object.freeze(
    [...entries].sort((a, b) => {
      if (a.id === b.id) {
        return 0;
      }
      return a.id < b.id ? -1 : 1;
    }),
  );
}

/**
 * An installed pack as StageView carries it, with whether its `apiVersion`
 * fits this stage (Story 3.5) and, when `runtimeFailed` is given, its
 * failure mark (Story 3.9).
 */
function stagePackOf(
  { id, name, version, apiVersion, characters }: PackIndexEntry,
  runtimeFailed: SandboxFailureReason | null,
): StagePack {
  return {
    id,
    name,
    version,
    apiVersion,
    characters: characters.map((character) => ({ ...character })),
    compatibility: checkApiCompatibility(apiVersion),
    ...(runtimeFailed === null ? {} : { runtimeFailed }),
  };
}

/**
 * The `packs` section for `entries`, a copy StageView may keep, each pack
 * with its mark in `failures` if that is of its version.
 */
function sectionOf(
  entries: readonly PackIndexEntry[],
  failures: ReadonlyMap<string, PackFailures>,
): StageViewPacksSections {
  return {
    packs: {
      installed: entries.map((entry) => {
        const failed = failures.get(entry.id);
        return stagePackOf(
          entry,
          failed?.version === entry.version ? failed.marked : null,
        );
      }),
    },
  };
}

function packs(count: number): string {
  return `${count} ${count === 1 ? 'pack' : 'packs'}`;
}

export function loadPacks({
  dir,
  fs = nodeFs,
  now = Date.now,
  migrations = PACKS_MIGRATIONS,
  schemaVersion = PACKS_SCHEMA_VERSION,
}: PacksStoreOptions): PacksStore {
  const file = path.join(dir, PACKS_INDEX_FILE);

  /** Moves an unusable index aside and starts with no packs installed. */
  function setAside(reason: string): Loaded {
    let target: string;
    try {
      target = renameBroken(fs, file, now());
    } catch (error) {
      log(
        `${PACKS_INDEX_FILE} is unusable (${reason}) and could not be renamed (${errorCode(error)}); starting with no packs installed and not writing ${PACKS_INDEX_FILE} this run`,
        'error',
      );
      return { entries: NO_PACKS, outcome: 'set-aside', canWrite: false };
    }
    log(
      `${PACKS_INDEX_FILE} is unusable (${reason}); renamed it to ${path.basename(target)} and starting with no packs installed`,
      'error',
    );
    return { entries: NO_PACKS, outcome: 'set-aside', canWrite: true };
  }

  function load(): Loaded {
    const read = readVersionedFile({ fs, file, schemaVersion, migrations });
    switch (read.kind) {
      case 'missing':
        log(`no ${PACKS_INDEX_FILE}; no packs installed`);
        return { entries: NO_PACKS, outcome: 'missing', canWrite: true };
      case 'unreadable':
        log(
          `cannot read ${PACKS_INDEX_FILE} (${read.code}); starting with no packs installed and not writing ${PACKS_INDEX_FILE} this run`,
          'error',
        );
        return { entries: NO_PACKS, outcome: 'unreadable', canWrite: false };
      case 'broken':
        return setAside(read.reason);
      case 'usable':
        if (read.migratedFrom !== undefined) {
          log(
            `migrated ${PACKS_INDEX_FILE} from schemaVersion ${read.migratedFrom} to ${schemaVersion}`,
          );
        }
        return readContent(read.data);
    }
  }

  /** Reads the content of an index whose `schemaVersion` is current. */
  function readContent(content: Record<string, unknown>): Loaded {
    // readVersionedFile settled the version; the shared schema checks the rest.
    const parsed = packIndexFileSchema.safeParse({
      ...content,
      schemaVersion: PACKS_SCHEMA_VERSION,
    });
    if (!parsed.success) {
      return setAside(
        `does not match the schema (fields: ${failedFields(parsed.error.issues)})`,
      );
    }
    const entries = sortedById(parsed.data.packs);
    log(`loaded ${PACKS_INDEX_FILE}: ${packs(entries.length)}`);
    return { entries, outcome: 'loaded', canWrite: true };
  }

  /** Removes what an install left behind (see the module comment). */
  function cleanUp(loaded: Loaded): void {
    let items: PacksDirEntry[];
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      const code = errorCode(error);
      if (code !== 'ENOENT') {
        log(
          `start-up cleanup could not list the packs folder (${code})`,
          'error',
        );
      }
      return;
    }
    const authoritative = loaded.outcome === 'loaded';
    const failures = new Set<string>();
    let failed = 0;
    const removed = { temporary: 0, oldVersions: 0, notInstalled: 0 };
    const kept = { packFolders: 0, backups: 0 };
    function remove(target: string, kind: keyof typeof removed): void {
      try {
        fs.rmSync(target, { recursive: true, force: true });
        removed[kind] += 1;
      } catch (error) {
        failed += 1;
        failures.add(errorCode(error));
      }
    }
    function versionFolder(packId: string, version: string): string {
      return path.join(dir, packId, version);
    }

    // First the temporary names, so a backup is back in place before the
    // pack folders are looked at.
    for (const item of items) {
      const at = path.join(dir, item.name);
      if (!item.isDirectory()) {
        if (item.name === INDEX_TEMP_FILE) {
          remove(at, 'temporary');
        }
        continue;
      }
      if (item.name.startsWith(STAGING_PREFIX)) {
        remove(at, 'temporary');
        continue;
      }
      if (!item.name.startsWith(BACKUP_PREFIX)) {
        continue;
      }
      if (!authoritative) {
        kept.backups += 1;
        continue;
      }
      const backup = backupOf(item.name);
      const installed =
        backup === undefined
          ? undefined
          : loaded.entries.find(
              (entry) =>
                entry.id === backup.packId && entry.version === backup.version,
            );
      if (
        installed !== undefined &&
        !fs.existsSync(versionFolder(installed.id, installed.version))
      ) {
        try {
          fs.mkdirSync(path.join(dir, installed.id), { recursive: true });
          fs.renameSync(at, versionFolder(installed.id, installed.version));
          log(
            `start-up cleanup: put pack ${installed.id} back from its backup`,
            'warn',
          );
        } catch (error) {
          failed += 1;
          failures.add(errorCode(error));
        }
        continue;
      }
      remove(at, 'temporary');
    }

    for (const item of items) {
      if (!item.isDirectory() || !packIdSchema.safeParse(item.name).success) {
        continue;
      }
      if (!authoritative) {
        kept.packFolders += 1;
        continue;
      }
      const at = path.join(dir, item.name);
      const installed = loaded.entries.find((entry) => entry.id === item.name);
      if (installed === undefined) {
        remove(at, 'notInstalled');
        continue;
      }
      let versions: PacksDirEntry[];
      try {
        versions = fs.readdirSync(at, { withFileTypes: true });
      } catch (error) {
        failed += 1;
        failures.add(errorCode(error));
        continue;
      }
      for (const version of versions) {
        if (
          version.isDirectory() &&
          version.name !== installed.version &&
          packVersionSchema.safeParse(version.name).success
        ) {
          remove(path.join(at, version.name), 'oldVersions');
        }
      }
    }

    const total =
      removed.temporary + removed.oldVersions + removed.notInstalled;
    if (total > 0) {
      log(
        `start-up cleanup: removed ${total} leftovers (${removed.temporary} temporary, ${removed.oldVersions} old versions, ${removed.notInstalled} of packs not installed)`,
      );
    }
    if (kept.packFolders + kept.backups > 0) {
      log(
        `start-up cleanup: ${PACKS_INDEX_FILE} was not loaded, so ${kept.packFolders} pack folders and ${kept.backups} backups were kept`,
      );
    }
    if (failed > 0) {
      log(
        `start-up cleanup could not remove or restore ${failed} leftovers (${[...failures].join(', ')})`,
        'error',
      );
    }
  }

  /** The entries whose folder is there; logs each one that is not. */
  function present(all: readonly PackIndexEntry[]): readonly PackIndexEntry[] {
    return Object.freeze(
      all.filter((entry) => {
        if (fs.existsSync(path.join(dir, entry.id, entry.version))) {
          return true;
        }
        log(
          `pack ${entry.id}: its folder is missing; leaving it out (${PACKS_INDEX_FILE} not rewritten)`,
          'error',
        );
        return false;
      }),
    );
  }

  const loaded = load();
  cleanUp(loaded);
  const canWrite = loaded.canWrite;
  let entries = present(loaded.entries);
  /** The sandbox failures this run, by pack id (Story 3.9). */
  const failures = new Map<string, PackFailures>();
  let section = sectionOf(entries, failures);
  const listeners = new Set<PacksListener>();

  /** Works the section out again and tells the listeners. */
  function changed(): void {
    section = sectionOf(entries, failures);
    const current = section;
    for (const listener of listeners) {
      try {
        listener(current);
      } catch (error) {
        log(`a change listener failed (${errorCode(error)})`, 'error');
      }
    }
  }

  /** The failures of `packId` at `version`, while that is installed. */
  function failuresOf(
    packId: string,
    version: string,
  ): PackFailures | undefined {
    if (entries.find((entry) => entry.id === packId)?.version !== version) {
      return undefined;
    }
    let failed = failures.get(packId);
    if (failed?.version !== version) {
      failed = { version, count: 0, marked: null };
      failures.set(packId, failed);
    }
    return failed;
  }

  /** Forgets `packId`'s failures (`failed`), with one line saying `why`. */
  function forget(packId: string, failed: PackFailures, why: string): void {
    failures.delete(packId);
    log(
      `pack ${packId}: ${why}; its ${failed.count} sandbox ${failed.count === 1 ? 'failure' : 'failures'} of version ${failed.version} this run ${failed.marked === null ? 'are' : 'and its failed mark are'} cleared`,
    );
  }

  return {
    dir,
    canWrite,

    get: () => section,

    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    list: () => entries,

    find: (packId) => entries.find((entry) => entry.id === packId),

    save(next) {
      if (!canWrite) {
        throw new Error(`${PACKS_INDEX_FILE} is not written this run`);
      }
      const sorted = sortedById(next);
      // Never write an index this build could not read back.
      packIndexFileSchema.parse({
        schemaVersion: PACKS_SCHEMA_VERSION,
        packs: sorted,
      });
      writeFileAtomic(
        fs,
        file,
        `${JSON.stringify({ schemaVersion, packs: sorted }, null, 2)}\n`,
      );
      // A Map may lose the entry being visited: iteration goes on safely.
      for (const [packId, failed] of failures) {
        const before = entries.find((entry) => entry.id === packId);
        const after = sorted.find((entry) => entry.id === packId);
        if (after === undefined || after !== before) {
          forget(
            packId,
            failed,
            after === undefined
              ? 'removed'
              : `installed again at ${after.version}`,
          );
        }
      }
      entries = sorted;
      changed();
    },

    countFailure(packId, version) {
      const failed = failuresOf(packId, version);
      if (failed === undefined) {
        return undefined;
      }
      failed.count += 1;
      return failed.count;
    },

    markFailed(packId, version, reason) {
      const failed = failuresOf(packId, version);
      if (failed === undefined || failed.marked !== null) {
        return false;
      }
      failed.marked = reason;
      changed();
      return true;
    },

    clearFailures(packId) {
      const failed = failures.get(packId);
      if (failed === undefined) {
        return;
      }
      forget(packId, failed, 'a value of its characters changed');
      if (failed.marked !== null) {
        changed();
      }
    },
  };
}
