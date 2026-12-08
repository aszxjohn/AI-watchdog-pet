/**
 * main/settings (FR23, AD-23): the only owner and writer of settings.json.
 *
 * Loading never loses the user's file:
 * - no file: defaults; nothing is created or backed up;
 * - unreadable file (e.g. EACCES): defaults, and this run never writes;
 * - broken file (not JSON, not an object, bad `schemaVersion`, newer than
 *   this build, or a migration that fails): renamed to
 *   `settings.json.broken-<YYYYMMDD-HHmmss>` and defaults are used; if the
 *   rename fails, this run never writes;
 * - some fields invalid or unknown: those fields take their defaults and
 *   unknown ones are dropped; the original is copied to a `.broken-` file and
 *   the corrected file is written back at once (so the next start does not
 *   back it up again); if the copy fails, this run never writes;
 * - missing fields simply take their defaults.
 *
 * Changes arrive only as patches. `set` replaces a field; `setPackEnabled`,
 * `setFixed` and `setParam` change one key of a keyed setting
 * (`packEnabled`, `fixedOverrides`, `paramOverrides`), removing it when the
 * value is the stage default or is reset with `null` (a fixed parameter's
 * `scale` or `wander` field, and a pack parameter, only when reset; see
 * withFixed and withParam), so the file holds only what the user changed.
 * This store has no manifest: whether a pack parameter's value fits its
 * declaration is checked before the patch reaches it (main/settings/ipc).
 * A patch whose result fails the schema (a keyed setting over its most
 * entries) throws and changes nothing. A patch shows up in get() and
 * onChange immediately; the file is written once SETTINGS_FLUSH_DEBOUNCE_MS
 * after the first change not yet on disk, always to a temp file renamed
 * over settings.json (main/persist). flushSync() writes whatever is pending
 * right now (app quit). A failed write is logged, its temp file removed,
 * and the values kept in memory for the next flush.
 *
 * Each patch reply says whether settings.json is being kept (`saved`):
 * false when this run never writes, or when the last write failed and none
 * has succeeded since. A write that fails after the reply (the debounce)
 * is only logged.
 *
 * fs is synchronous on purpose: the file is tiny, the order of writes is
 * fixed, and the flush on quit is a plain call. Log lines name fields and
 * reasons only, never values or file contents.
 */
import nodeFs from 'node:fs';
import path from 'node:path';
import { SETTINGS_FLUSH_DEBOUNCE_MS } from '../../shared/constants';
import { FIXED_PARAM_DEFAULTS, type ParamValues } from '../../shared/pack-api';
import {
  PACK_ENABLED_DEFAULT,
  SETTINGS_DEFAULTS,
  SETTINGS_FIELDS,
  SETTINGS_SCHEMA_VERSION,
  settingsFieldSchemas,
  settingsPatchSchema,
  settingsValuesSchema,
  type FixedOverride,
  type SetFixedOp,
  type SetParamOp,
  type SettingsOp,
  type SettingsPatch,
  type SettingsPatchResult,
  type SettingsState,
  type SettingsValues,
} from '../../shared/settings';
import { errorCode, logEvent, type ConsoleLevel } from '../log/run-log';
import {
  brokenBackupPath,
  renameBroken,
  writeFileAtomic,
} from '../persist/files';
import {
  SETTINGS_MIGRATIONS,
  isPlainObject,
  migrateSettings,
  type SettingsMigrations,
} from './migrations';

/** The parts of node:fs the store uses; tests inject failures. */
export interface SettingsFs {
  readFileSync(file: string, encoding: 'utf8'): string;
  writeFileSync(
    file: string,
    data: string,
    options: { encoding: 'utf8'; flush: true },
  ): void;
  renameSync(from: string, to: string): void;
  copyFileSync(from: string, to: string, mode: number): void;
  unlinkSync(file: string): void;
  existsSync(file: string): boolean;
  mkdirSync(dir: string, options: { recursive: true }): unknown;
}

export interface SettingsStoreOptions {
  /** Path of settings.json (`userData/settings.json`). */
  readonly file: string;
  readonly fs?: SettingsFs;
  readonly now?: () => number;
  readonly migrations?: SettingsMigrations;
  /** The version this build reads and writes; tests raise it to run migrations. */
  readonly schemaVersion?: number;
}

export type SettingsListener = (state: SettingsState) => void;

export interface SettingsStore {
  get(): SettingsState;
  /**
   * Applies a patch. Throws, changing nothing, when `patch` fails the
   * shared schema or the values it would leave do (a keyed setting over
   * its most entries). The reply's `saved` is `canWrite` and no failed
   * write since the last successful one, whether or not the patch changed
   * anything.
   */
  patch(patch: SettingsPatch): SettingsPatchResult;
  /** Called after every patch that changed a value. Returns an unsubscribe. */
  onChange(listener: SettingsListener): () => void;
  /** Writes pending changes now. Never throws. */
  flushSync(): void;
  /** False once the original file could not be kept safe this run. */
  readonly canWrite: boolean;
}

interface Loaded {
  readonly values: SettingsValues;
  readonly canWrite: boolean;
  /** The loaded values differ from the file and should be written back. */
  readonly needsWrite: boolean;
}

function log(message: string, level: ConsoleLevel = 'info'): void {
  logEvent('settings', message, level);
}

/** JSON.stringify with every object's keys sorted. */
function sortedJson(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    typeof inner === 'object' && inner !== null && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner).sort(([a], [b]) => compareKeys(a, b)),
        )
      : inner,
  );
}

/** Code-unit order, so settings.json lists a keyed setting the same way everywhere. */
function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Same value, as settings.json would store it. A keyed setting is the same
 * whatever order its keys are in.
 */
function sameValue(a: unknown, b: unknown): boolean {
  return a === b || sortedJson(a) === sortedJson(b);
}

/**
 * `values` frozen, the keyed settings and each of their entries too (an
 * entry's `wander` and its `areas` included), so a reader in main cannot
 * change settings without a patch (no rev, no event, no write).
 */
function freezeValues(values: SettingsValues): SettingsValues {
  for (const entry of Object.values(values.fixedOverrides)) {
    if (entry.wander !== undefined) {
      if (entry.wander.areas !== undefined) {
        Object.freeze(entry.wander.areas);
      }
      Object.freeze(entry.wander);
    }
    Object.freeze(entry);
  }
  for (const entry of Object.values(values.paramOverrides)) {
    Object.freeze(entry);
  }
  Object.freeze(values.fixedOverrides);
  Object.freeze(values.paramOverrides);
  Object.freeze(values.packEnabled);
  return Object.freeze(values);
}

/**
 * `record` with `key` set to `value`, or without `key` when `value` is
 * undefined; a new object, its keys sorted.
 */
function withEntry<T>(
  record: Readonly<Record<string, T>>,
  key: string,
  value: T | undefined,
): Record<string, T> {
  const entries = Object.entries(record).filter(([other]) => other !== key);
  if (value !== undefined) {
    entries.push([key, value]);
  }
  entries.sort(([a], [b]) => compareKeys(a, b));
  return Object.fromEntries(entries);
}

type WanderOverride = NonNullable<FixedOverride['wander']>;

/**
 * `entry` with its `wander`'s `field` set to `value` (Story 5.1's second
 * half), in place: the field is removed when `value` is null (reset), else
 * kept as set, for withFixed's reason about `scale` (a manifest may suggest
 * any `wander` field); a `wander` left empty is removed. `wander` itself is
 * a new object.
 */
function setWanderField<F extends keyof WanderOverride>(
  entry: FixedOverride,
  field: F,
  value: WanderOverride[F] | null,
): void {
  const wander: WanderOverride = { ...entry.wander };
  if (value === null) {
    delete wander[field];
  } else {
    wander[field] = value;
  }
  if (Object.keys(wander).length === 0) {
    delete entry.wander;
  } else {
    entry.wander = wander;
  }
}

/**
 * A character's `fixedOverrides` entry after `op`, a new object: the
 * parameter is removed when `op.value` is null (reset, Story 5.1), and an
 * `inPool` or `badges` equal to FIXED_PARAM_DEFAULTS is removed too (a
 * manifest cannot default them, so the stage default is their only one).
 * A `scale` or a `wander` field (setWanderField) is kept as set, even
 * when it equals the pack's suggestion or the stage default: this store
 * has no manifest to tell its effective default by, so a saved value
 * counts as the user's until it is reset. A `wander` left empty is
 * removed.
 */
function withFixed(entry: FixedOverride, op: SetFixedOp): FixedOverride {
  const next: FixedOverride = { ...entry };
  switch (op.param) {
    case 'scale':
      if (op.value === null) {
        delete next.scale;
      } else {
        next.scale = op.value;
      }
      break;
    case 'inPool':
    case 'badges':
      if (op.value === null || op.value === FIXED_PARAM_DEFAULTS[op.param]) {
        delete next[op.param];
      } else {
        next[op.param] = op.value;
      }
      break;
    // Each field of `wander` by its param (WANDER_PARAM_FIELDS).
    case 'wanderEnabled':
      setWanderField(next, 'enabled', op.value);
      break;
    case 'wanderAreas':
      setWanderField(next, 'areas', op.value === null ? null : [...op.value]);
      break;
    case 'wanderActivity':
      setWanderField(next, 'activity', op.value);
      break;
    case 'wanderSpeed':
      setWanderField(next, 'speed', op.value);
      break;
    default: {
      // A parameter added to setFixedOpSchema must be handled above.
      const unreachable: never = op;
      return unreachable;
    }
  }
  return next;
}

/**
 * A character's `paramOverrides` entry after `op` (Story 5.2), a new
 * object: the parameter is removed when `op.value` is null (reset), else
 * kept as set, even when it equals the declaration's `default`, for
 * withFixed's reason about `scale`: this store has no manifest.
 */
function withParam(entry: ParamValues, op: SetParamOp): ParamValues {
  const next: ParamValues = { ...entry };
  if (op.value === null) {
    delete next[op.key];
  } else {
    next[op.key] = op.value;
  }
  return next;
}

/**
 * Applies one op to `next`, a copy of the values being built: `set`
 * replaces its field; `setPackEnabled` changes one key, keeping only a
 * value that differs from the stage default; `setFixed` changes one
 * fixed parameter of one character (withFixed) and `setParam` one pack
 * parameter (withParam), and an entry left empty is removed.
 */
function applyOp(next: Record<string, unknown>, op: SettingsOp): void {
  switch (op.op) {
    case 'set':
      next[op.field] = op.value;
      return;
    case 'setPackEnabled':
      next.packEnabled = withEntry<boolean>(
        next.packEnabled as SettingsValues['packEnabled'],
        op.packId,
        op.value === PACK_ENABLED_DEFAULT ? undefined : op.value,
      );
      return;
    case 'setFixed': {
      const overrides = next.fixedOverrides as SettingsValues['fixedOverrides'];
      const entry = withFixed(
        (Object.hasOwn(overrides, op.characterKey)
          ? overrides[op.characterKey]
          : undefined) ?? {},
        op,
      );
      next.fixedOverrides = withEntry<FixedOverride>(
        overrides,
        op.characterKey,
        Object.keys(entry).length === 0 ? undefined : entry,
      );
      return;
    }
    case 'setParam': {
      const overrides = next.paramOverrides as SettingsValues['paramOverrides'];
      const entry = withParam(
        (Object.hasOwn(overrides, op.characterKey)
          ? overrides[op.characterKey]
          : undefined) ?? {},
        op,
      );
      next.paramOverrides = withEntry<ParamValues>(
        overrides,
        op.characterKey,
        Object.keys(entry).length === 0 ? undefined : entry,
      );
      return;
    }
  }
}

/**
 * `values` after `ops`, applied in order as a patch applies them (applyOp),
 * to a copy: `values` is not changed. The answer is not checked against the
 * schema (patch() does that before taking it), nor frozen. The character
 * editing page's preview (Story 5.3) uses it to work out what saving a
 * draft would give, without saving it.
 */
export function applySettingsOps(
  values: SettingsValues,
  ops: readonly SettingsOp[],
): SettingsValues {
  const next: Record<string, unknown> = { ...values };
  for (const op of ops) {
    applyOp(next, op);
  }
  return next as SettingsValues;
}

export function loadSettings({
  file,
  fs = nodeFs,
  now = Date.now,
  migrations = SETTINGS_MIGRATIONS,
  schemaVersion = SETTINGS_SCHEMA_VERSION,
}: SettingsStoreOptions): SettingsStore {
  const fileName = path.basename(file);

  /** Moves a broken file aside and starts from defaults. */
  function setAside(reason: string): Loaded {
    let target: string;
    try {
      target = renameBroken(fs, file, now());
    } catch (error) {
      log(
        `${fileName} is unusable (${reason}) and could not be renamed (${errorCode(error)}); using defaults and not writing ${fileName} this run`,
        'error',
      );
      return { values: SETTINGS_DEFAULTS, canWrite: false, needsWrite: false };
    }
    log(
      `${fileName} is unusable (${reason}); renamed it to ${path.basename(target)} and using defaults`,
      'error',
    );
    return { values: SETTINGS_DEFAULTS, canWrite: true, needsWrite: false };
  }

  function load(): Loaded {
    let text: string;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (error) {
      const code = errorCode(error);
      if (code === 'ENOENT') {
        return { values: SETTINGS_DEFAULTS, canWrite: true, needsWrite: false };
      }
      log(
        `cannot read ${fileName} (${code}); using defaults and not writing ${fileName} this run`,
        'error',
      );
      return { values: SETTINGS_DEFAULTS, canWrite: false, needsWrite: false };
    }

    // An editor may have saved the file with a UTF-8 BOM; JSON.parse rejects it.
    if (text.charCodeAt(0) === 0xfeff) {
      text = text.slice(1);
    }

    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      // The SyntaxError message quotes the file, so it is not logged.
      return setAside('not valid JSON');
    }
    if (!isPlainObject(data)) {
      return setAside('not a JSON object');
    }
    if (!Object.hasOwn(data, 'schemaVersion')) {
      return setAside('schemaVersion is missing');
    }
    const version = data.schemaVersion;
    if (
      typeof version !== 'number' ||
      !Number.isSafeInteger(version) ||
      version < 1
    ) {
      return setAside('schemaVersion is not a positive integer');
    }
    if (version !== schemaVersion) {
      const migrated = migrateSettings(
        data,
        version,
        schemaVersion,
        migrations,
      );
      if (!migrated.ok) {
        return setAside(migrated.reason);
      }
      log(
        `migrated ${fileName} from schemaVersion ${version} to ${schemaVersion}`,
      );
      data = migrated.data;
    }
    return readFields(data as Record<string, unknown>);
  }

  /** Field-by-field read of a file whose `schemaVersion` is current. */
  function readFields(data: Record<string, unknown>): Loaded {
    const read: Record<string, unknown> = {};
    const invalid: string[] = [];
    for (const field of SETTINGS_FIELDS) {
      if (!Object.hasOwn(data, field)) {
        read[field] = SETTINGS_DEFAULTS[field];
        continue;
      }
      const parsed = settingsFieldSchemas[field].safeParse(data[field]);
      if (parsed.success) {
        read[field] = parsed.data;
      } else {
        read[field] = SETTINGS_DEFAULTS[field];
        invalid.push(field);
      }
    }
    const known = new Set<string>(['schemaVersion', ...SETTINGS_FIELDS]);
    const unknown = Object.keys(data).filter((key) => !known.has(key));
    const values = freezeValues(settingsValuesSchema.parse(read));

    if (invalid.length === 0 && unknown.length === 0) {
      return { values, canWrite: true, needsWrite: false };
    }

    const problems = [
      invalid.length > 0 ? `invalid: ${invalid.join(', ')}` : '',
      unknown.length > 0
        ? `unknown: ${unknown.map((key) => JSON.stringify(key)).join(', ')}`
        : '',
    ]
      .filter((part) => part !== '')
      .join('; ');
    let target: string;
    try {
      target = brokenBackupPath(fs, file, now());
      fs.copyFileSync(file, target, nodeFs.constants.COPYFILE_EXCL);
    } catch (error) {
      log(
        `${fileName} has bad fields (${problems}) and could not be backed up (${errorCode(error)}); using defaults for them and not writing ${fileName} this run`,
        'error',
      );
      return { values, canWrite: false, needsWrite: false };
    }
    log(
      `${fileName} has bad fields (${problems}); copied it to ${path.basename(target)}, using defaults for invalid fields, dropping unknown ones`,
      'warn',
    );
    return { values, canWrite: true, needsWrite: true };
  }

  const loaded = load();
  const canWrite = loaded.canWrite;
  let values: SettingsValues = loaded.values;
  let rev = 0;
  let dirty = loaded.needsWrite;
  /** The last write failed and none has succeeded since. */
  let lastWriteFailed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<SettingsListener>();

  function state(): SettingsState {
    return { rev, values };
  }

  /** Writes the current values via temp + rename when there is anything to write. */
  function writeNow(): void {
    if (!canWrite || !dirty) {
      return;
    }
    const checked = settingsValuesSchema.safeParse(values);
    if (!checked.success) {
      log(`not writing ${fileName}: the values fail the schema`, 'error');
      return;
    }
    const text = `${JSON.stringify({ schemaVersion, ...checked.data }, null, 2)}\n`;
    try {
      // main/persist: temp file, fsync, rename; the temp file is removed
      // when that fails.
      writeFileAtomic(fs, file, text);
      dirty = false;
      lastWriteFailed = false;
    } catch (error) {
      lastWriteFailed = true;
      log(
        `cannot write ${fileName} (${errorCode(error)}); keeping the values in memory and retrying on the next flush`,
        'error',
      );
    }
  }

  /** Whether settings.json is being kept (the patch reply's `saved`). */
  function saved(): boolean {
    return canWrite && !lastWriteFailed;
  }

  function scheduleFlush(): void {
    if (!canWrite || timer !== undefined) {
      return;
    }
    timer = setTimeout(() => {
      timer = undefined;
      writeNow();
    }, SETTINGS_FLUSH_DEBOUNCE_MS);
  }

  function notify(): void {
    const current = state();
    for (const listener of listeners) {
      try {
        listener(current);
      } catch (error) {
        log(`a change listener failed (${errorCode(error)})`, 'error');
      }
    }
  }

  if (dirty) {
    writeNow();
  }

  return {
    canWrite,

    get: state,

    patch(patch) {
      const { baseRev, ops } = settingsPatchSchema.parse(patch);
      const merged = baseRev !== rev;
      if (baseRev > rev) {
        log(
          `patch baseRev ${baseRev} is ahead of rev ${rev}; applying it to the current values`,
          'warn',
        );
      }
      const next = applySettingsOps(values, ops);
      const parsed = settingsValuesSchema.safeParse(next);
      if (!parsed.success) {
        const fields = [
          ...new Set(
            parsed.error.issues.flatMap((issue) =>
              issue.path.length === 0 ? [] : [String(issue.path[0])],
            ),
          ),
        ];
        const what = fields.length === 0 ? 'the values' : fields.join(', ');
        log(
          `patch refused: it would leave ${what} failing the schema; nothing changed`,
          'warn',
        );
        throw new Error('the patched settings fail the schema');
      }
      const nextValues = parsed.data;
      const changed = SETTINGS_FIELDS.filter(
        (field) => !sameValue(values[field], nextValues[field]),
      );
      if (changed.length === 0) {
        return { rev, merged, saved: saved() };
      }
      values = freezeValues(nextValues);
      rev += 1;
      dirty = true;
      log(
        `changed ${changed.join(', ')} (rev ${rev}${merged ? ', merged' : ''})`,
      );
      scheduleFlush();
      notify();
      return { rev, merged, saved: saved() };
    },

    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    flushSync() {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      try {
        writeNow();
      } catch (error) {
        log(`flush failed (${errorCode(error)})`, 'error');
      }
    },
  };
}
