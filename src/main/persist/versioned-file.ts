/**
 * main/persist: reading one of the small versioned JSON files main/settings,
 * main/pool and main/packs each own (settings.json, assignments.json,
 * index.json).
 *
 * readVersionedFile reads the file, drops a UTF-8 BOM, parses the JSON,
 * checks `schemaVersion` and runs the owner's migrations (main/persist/
 * migrate) up to the version the build reads. It answers what it found and
 * never throws for a bad file. The content besides `schemaVersion` is the
 * owner's to check.
 *
 * Nothing here logs, renames or picks defaults: the owner words the log
 * line, moves a broken file aside (renameBroken in main/persist/files) and
 * knows what to start from. A code or reason never quotes the file or its
 * path.
 */
import { errorCode } from '../log/run-log';
import { isPlainObject, migrateFile, type FileMigrations } from './migrate';

/** The part of node:fs readVersionedFile uses. */
export interface VersionedFileFs {
  readFileSync(file: string, encoding: 'utf8'): string;
}

export interface VersionedFileOptions {
  readonly fs: VersionedFileFs;
  readonly file: string;
  /** The version the build reads and writes. */
  readonly schemaVersion: number;
  readonly migrations: FileMigrations;
}

export type VersionedFileRead =
  /** There is no file (ENOENT). */
  | { readonly kind: 'missing' }
  /** It is there but cannot be read (e.g. EACCES): it may be fine. */
  | { readonly kind: 'unreadable'; readonly code: string }
  /**
   * Not JSON, not an object, a bad `schemaVersion`, newer than the build,
   * or a migration that failed.
   */
  | { readonly kind: 'broken'; readonly reason: string }
  | {
      readonly kind: 'usable';
      /** The file's object, at the version the build reads. */
      readonly data: Record<string, unknown>;
      /** The version it was migrated from; undefined when it was current. */
      readonly migratedFrom: number | undefined;
    };

function broken(reason: string): VersionedFileRead {
  return { kind: 'broken', reason };
}

export function readVersionedFile({
  fs,
  file,
  schemaVersion,
  migrations,
}: VersionedFileOptions): VersionedFileRead {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    const code = errorCode(error);
    return code === 'ENOENT'
      ? { kind: 'missing' }
      : { kind: 'unreadable', code };
  }

  // An editor may have saved the file with a UTF-8 BOM; JSON.parse rejects it.
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    // The SyntaxError message quotes the file, so it is not passed on.
    return broken('not valid JSON');
  }
  if (!isPlainObject(data)) {
    return broken('not a JSON object');
  }
  if (!Object.hasOwn(data, 'schemaVersion')) {
    return broken('schemaVersion is missing');
  }
  const version = data.schemaVersion;
  if (
    typeof version !== 'number' ||
    !Number.isSafeInteger(version) ||
    version < 1
  ) {
    return broken('schemaVersion is not a positive integer');
  }
  if (version === schemaVersion) {
    return { kind: 'usable', data, migratedFrom: undefined };
  }
  const migrated = migrateFile(data, version, schemaVersion, migrations);
  return migrated.ok
    ? { kind: 'usable', data: migrated.data, migratedFrom: version }
    : broken(migrated.reason);
}
