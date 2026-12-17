/**
 * main/packs' default-pack.ts (Story 3.10): the character pack the app
 * ships with, zipped by the build's own function from
 * resources/default-pack/, installed once into a packs folder in a temp
 * folder by the real check, install and store. "The next start" is the
 * packs folder loaded again.
 */
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { buildDefaultPack } from '../../scripts/default-pack-plugin';
import {
  DEFAULT_PACK_MARK_FILE,
  installDefaultPack,
  type DefaultPackFs,
  type DefaultPackOptions,
} from '../../src/main/packs/default-pack';
import { inspectPack } from '../../src/main/packs/inspect';
import { installPack, type PackInstallFs } from '../../src/main/packs/install';
import { removePack } from '../../src/main/packs/remove';
import { loadPacks, type PacksStore } from '../../src/main/packs/store';
import {
  CONTRACT_PACK_ID,
  contractPackFiles,
  itemsOf,
  manifestBytes,
  zipBuffer,
} from '../helpers/awpet';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);

let awpet: Buffer;
/** The shipped pack's id and version, and its files by pack path. */
let packId: string;
let version: string;
let packFiles: ReadonlyMap<string, Buffer>;

let root: string;
/** The packs folder. */
let dir: string;
/** The shipped `.awpet`. */
let file: string;

beforeAll(async () => {
  ({ awpet } = await buildDefaultPack(ROOT));
});

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'awp-default-pack-'));
  dir = path.join(root, 'user-data', 'packs');
  file = path.join(root, 'default-pack.awpet');
  fs.writeFileSync(file, awpet);
  for (const level of ['info', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
  const inspection = await inspectPack(file, { find: () => undefined });
  if (!inspection.ok) {
    throw new Error(JSON.stringify(inspection.rejection));
  }
  ({ packId, version, files: packFiles } = inspection.plan);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

/** The error lines so far; none of any level names a folder of the test. */
function errorLines(): string[] {
  const lines = (['info', 'warn', 'error'] as const).map((level) =>
    vi.mocked(console[level]).mock.calls.map((call) => String(call[0])),
  );
  for (const line of lines.flat()) {
    expect(line).not.toContain(root);
  }
  return lines[2];
}

/** One start of the app: the packs loaded, then the step itself. */
async function start(options: Partial<DefaultPackOptions> = {}) {
  const store = loadPacks({ dir });
  const inspect = vi.fn(inspectPack);
  const install = vi.fn(options.install ?? installPack);
  await installDefaultPack({ store, file, inspect, ...options, install });
  return { store, inspect, install };
}

function installed(store: PacksStore): string[] {
  return store.list().map((entry) => `${entry.id}@${entry.version}`);
}

/** What the mark says; undefined when there is none. */
function readMark(): unknown {
  const mark = path.join(dir, DEFAULT_PACK_MARK_FILE);
  return fs.existsSync(mark)
    ? JSON.parse(fs.readFileSync(mark, 'utf8'))
    : undefined;
}

/** Installs the pack of `files` as an import does, before the first start. */
async function importPack(
  id: string,
  files: ReadonlyMap<string, Buffer | string>,
): Promise<void> {
  const other = path.join(root, 'other.awpet');
  fs.writeFileSync(other, await zipBuffer(itemsOf(files, id)));
  const store = loadPacks({ dir });
  const inspection = await inspectPack(other, store);
  if (!inspection.ok || !installPack(store, inspection.plan).ok) {
    throw new Error(`could not install ${id}`);
  }
}

/** Every file under packs/<id>/, by path, as base64. */
function filesOf(id: string): Record<string, string> {
  const at = path.join(dir, id);
  return Object.fromEntries(
    fs
      .readdirSync(at, { recursive: true })
      .map((name) => String(name).replaceAll('\\', '/'))
      .filter((name) => fs.statSync(path.join(at, name)).isFile())
      .sort()
      .map((name) => [name, fs.readFileSync(path.join(at, name), 'base64')]),
  );
}

function failing(code: string): never {
  throw Object.assign(new Error(`${code}: ${root}`), { code });
}

describe('I/O matrix', () => {
  it('第一次啟動: with no mark and no pack, the shipped pack is installed and the mark written', async () => {
    const { store } = await start();

    expect(installed(store)).toStrictEqual([`${packId}@${version}`]);
    expect(Object.keys(filesOf(packId))).toStrictEqual(
      [...packFiles.keys()].map((name) => `${version}/${name}`).sort(),
    );
    expect(readMark()).toStrictEqual({ schemaVersion: 1, packId, version });
    expect(errorLines()).toStrictEqual([]);
  });

  it('舊使用者: with another pack installed and no mark, the shipped pack is installed too; the other pack, its files included, stays as it was', async () => {
    await importPack(CONTRACT_PACK_ID, contractPackFiles());
    const before = filesOf(CONTRACT_PACK_ID);
    const entry = loadPacks({ dir }).find(CONTRACT_PACK_ID);

    const { store } = await start();

    expect(installed(store)).toStrictEqual(
      [`${CONTRACT_PACK_ID}@1.0.0`, `${packId}@${version}`].sort(),
    );
    expect(entry).toBeDefined();
    expect(store.find(CONTRACT_PACK_ID)).toStrictEqual(entry);
    expect(filesOf(CONTRACT_PACK_ID)).toStrictEqual(before);
    expect(readMark()).toMatchObject({ packId });
  });

  it('移除後再啟動: once removed, the next start leaves it out and does not read the shipped file, whatever the mark holds', async () => {
    const first = await start();
    expect(removePack(first.store, packId)).toMatchObject({ ok: true });
    fs.writeFileSync(path.join(dir, DEFAULT_PACK_MARK_FILE), 'damaged');

    const { store, inspect, install } = await start();

    expect(installed(store)).toStrictEqual([]);
    expect(inspect).not.toHaveBeenCalled();
    expect(install).not.toHaveBeenCalled();
    expect(errorLines()).toStrictEqual([]);
  });

  it.each(['0.1.0', '9.0.0'])(
    '自己裝過同一包: version %s of the pack, installed by the user with no mark, is left as it is; only the mark is written',
    async (own) => {
      const manifest = JSON.parse(
        String(packFiles.get('manifest.json')),
      ) as Record<string, unknown>;
      await importPack(
        packId,
        new Map(packFiles).set(
          'manifest.json',
          manifestBytes({ ...manifest, version: own }),
        ),
      );
      const before = filesOf(packId);

      const { store, install } = await start();

      expect(installed(store)).toStrictEqual([`${packId}@${own}`]);
      expect(filesOf(packId)).toStrictEqual(before);
      expect(install).not.toHaveBeenCalled();
      expect(readMark()).toStrictEqual({
        schemaVersion: 1,
        packId,
        version: own,
      });
    },
  );

  it.each<[string, () => Partial<DefaultPackOptions>]>([
    [
      'the shipped file is not there',
      () => ({ file: path.join(root, 'missing.awpet') }),
    ],
    [
      'the shipped file is refused',
      () => {
        const bad = path.join(root, 'bad.awpet');
        fs.writeFileSync(bad, 'not a zip');
        return { file: bad };
      },
    ],
    [
      'its files cannot be written',
      () => ({
        install: (store, plan) =>
          installPack(store, plan, {
            fs: {
              ...fs,
              writeFileSync: () => failing('ENOSPC'),
            } as unknown as PackInstallFs,
          }),
      }),
    ],
    ['the install throws', () => ({ install: () => failing('EFAKE') })],
  ])(
    '安裝失敗: when %s, there is no pack and no mark, with one error line; the next start installs it',
    async (_why, broken) => {
      const failed = await start(broken());

      expect(installed(failed.store)).toStrictEqual([]);
      expect(readMark()).toBeUndefined();
      expect(errorLines()).toHaveLength(1);

      const { store } = await start();

      expect(installed(store)).toStrictEqual([`${packId}@${version}`]);
      expect(readMark()).toMatchObject({ packId, version });
      expect(errorLines()).toHaveLength(1);
    },
  );

  it('記號寫不進去: the pack stays installed, with one error line; the next start only writes the mark', async () => {
    const first = await start({
      fs: {
        ...fs,
        renameSync: () => failing('EACCES'),
      } as unknown as DefaultPackFs,
    });

    expect(installed(first.store)).toStrictEqual([`${packId}@${version}`]);
    expect(readMark()).toBeUndefined();
    expect(errorLines()).toHaveLength(1);

    const { store, install } = await start();

    expect(installed(store)).toStrictEqual([`${packId}@${version}`]);
    expect(install).not.toHaveBeenCalled();
    expect(readMark()).toStrictEqual({ schemaVersion: 1, packId, version });
    expect(errorLines()).toHaveLength(1);
  });
});
