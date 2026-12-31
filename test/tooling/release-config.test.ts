/**
 * The files a release is made from say the same thing: the licence and in
 * whose name, the version, what forge.config.mts puts into the installers,
 * that the release workflow only ever makes a draft, and that the check of
 * the third-party notices does its work when it is run.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  ForgeArch,
  ForgeConfig,
  ForgePlatform,
  ResolvedForgeConfig,
} from '@electron-forge/shared-types';
import { beforeAll, describe, expect, it } from 'vitest';
import { CHROMIUM_LICENSES } from '../../scripts/package-hooks.mjs';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);

const read = (file: string): string =>
  fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');

interface Manifest {
  version: string;
  license: string;
  author: { name: string };
}

interface Lock {
  version: string;
  packages: Record<string, { version: string }>;
}

const manifest = (): Manifest => JSON.parse(read('package.json')) as Manifest;

describe('the licence', () => {
  it('is MIT in LICENSE and in package.json, in the name package.json gives as author', () => {
    const lines = read('LICENSE').split(/\r?\n/);
    const { license, author } = manifest();

    expect(lines[0]).toBe('MIT License');
    expect(license).toBe('MIT');
    const [, year] = /^Copyright \(c\) (\d{4}) /.exec(lines[2]) ?? [];
    expect(lines[2]).toBe(`Copyright (c) ${year} ${author.name}`);
  });

  it('has an author with a name and nothing else', () => {
    const { author } = manifest();

    expect(Object.keys(author)).toStrictEqual(['name']);
    // Never empty: the Windows installer shows it as the publisher.
    expect(author.name.trim()).not.toBe('');
  });
});

describe('the version', () => {
  it('is the same in package.json and in both places of package-lock.json', () => {
    const { version } = manifest();
    const lock = JSON.parse(read('package-lock.json')) as Lock;

    expect(lock.version).toBe(version);
    expect(lock.packages[''].version).toBe(version);
  });
});

describe('forge.config.mts', () => {
  let config: ForgeConfig;

  // The first import pulls in Forge's makers and plugins and can be slow.
  beforeAll(async () => {
    // A URL keeps tsc from resolving the .mts path (no
    // allowImportingTsExtensions); Vitest imports it as usual.
    const configUrl = new URL('../../forge.config.mts', import.meta.url).href;
    config = (
      (await import(/* @vite-ignore */ configUrl)) as { default: ForgeConfig }
    ).default;
  }, 30_000);

  it("gives the Windows exe a copyright line in the author's name", () => {
    const { appCopyright } = config.packagerConfig ?? {};
    const [, year] = /^Copyright © (\d{4}) /.exec(appCopyright ?? '') ?? [];

    expect(appCopyright).toBe(`Copyright © ${year} ${manifest().author.name}`);
  });

  it('puts LICENSE and THIRD-PARTY-NOTICES.txt next to app.asar, by absolute paths of files that exist', () => {
    const files = [config.packagerConfig?.extraResource ?? []].flat();

    // Relative ones would be resolved against wherever packaging is run.
    expect(files.map((file) => path.isAbsolute(file))).toStrictEqual([
      true,
      true,
    ]);
    expect(files.map((file) => path.relative(REPO_ROOT, file))).toStrictEqual([
      'LICENSE',
      'THIRD-PARTY-NOTICES.txt',
    ]);
    expect(
      files.map((file) =>
        fs.statSync(file, { throwIfNoEntry: false })?.isFile(),
      ),
    ).toStrictEqual([true, true]);
  });

  it('has the two packaging hooks', () => {
    expect(config.hooks?.packageAfterExtract).toBeTypeOf('function');
    expect(config.hooks?.postPackage).toBeTypeOf('function');
  });

  it("copies Chromium's licences inside the build its packageAfterExtract hook is given", async () => {
    const build = fs.mkdtempSync(path.join(os.tmpdir(), 'awp-release-config-'));
    try {
      fs.mkdirSync(path.join(build, 'resources'));
      fs.writeFileSync(path.join(build, CHROMIUM_LICENSES), 'all of them');

      await config.hooks?.packageAfterExtract?.(
        config as ResolvedForgeConfig,
        build,
        '45.2.1',
        'win32',
        'x64',
      );

      expect(
        fs.readFileSync(
          path.join(build, 'resources', CHROMIUM_LICENSES),
          'utf8',
        ),
      ).toBe('all of them');
    } finally {
      fs.rmSync(build, { recursive: true, force: true });
    }
  });

  it('has its postPackage hook sign the app for an arm64 Mac, unless the packager is told to sign', async () => {
    const output = fs.mkdtempSync(
      path.join(os.tmpdir(), 'awp-release-config-'),
    );
    const packaged: {
      platform: ForgePlatform;
      arch: ForgeArch;
      outputPaths: string[];
    } = { platform: 'darwin', arch: 'arm64', outputPaths: [output] };
    try {
      // The folder holds no .app: the hook gets as far as looking for one,
      // and `codesign` is never run.
      await expect(
        config.hooks?.postPackage?.(config as ResolvedForgeConfig, packaged),
      ).rejects.toThrow(`No .app to sign in ${output}`);

      const signedByPackager = {
        ...config,
        packagerConfig: { ...config.packagerConfig, osxSign: {} },
      } as ResolvedForgeConfig;
      await expect(
        config.hooks?.postPackage?.(signedByPackager, packaged),
      ).resolves.toBeUndefined();
    } finally {
      fs.rmSync(output, { recursive: true, force: true });
    }
  });
});

describe('.github/workflows/release.yml', () => {
  const lines = (): string[] =>
    read('.github/workflows/release.yml').split(/\r?\n/);

  it('creates a release only as a draft', () => {
    const creating = lines().filter((line) =>
      line.includes('gh release create'),
    );

    expect(creating.length).toBeGreaterThan(0);
    expect(creating.filter((line) => !line.includes('--draft'))).toStrictEqual(
      [],
    );
  });

  it('uses no secret of the repository', () => {
    expect(lines().filter((line) => line.includes('secrets.'))).toStrictEqual(
      [],
    );
  });

  /** Each job's lines by its id: a job starts at a key indented by two. */
  function jobs(): Map<string, string[]> {
    const all = lines();
    const found = new Map<string, string[]>();
    let current: string[] | undefined;
    for (const line of all.slice(all.indexOf('jobs:') + 1)) {
      const [, id] = /^ {2}([\w-]+):$/.exec(line) ?? [];
      if (id !== undefined) {
        current = [];
        found.set(id, current);
      } else {
        current?.push(line);
      }
    }
    return found;
  }

  const WRITE = '      contents: write';

  it('may only read the repository, but for the two jobs that put the files on the release', () => {
    const all = lines();
    const top = all.indexOf('permissions:');

    expect(all.slice(top + 1, top + 3)).toStrictEqual(['  contents: read', '']);
    expect(
      [...jobs()].filter(([, job]) => job.includes(WRITE)).map(([id]) => id),
    ).toStrictEqual(['draft', 'add-macos']);
    // No other right to write anywhere (`write-all` neither): as a value,
    // `write` comes up in those two lines alone.
    expect(all.filter((line) => /: *write/.test(line))).toStrictEqual([
      WRITE,
      WRITE,
    ]);
  });

  it('runs the jobs that may write for a tag only, so a trial run from a branch makes no release', () => {
    const writing = [...jobs().values()].filter((job) => job.includes(WRITE));

    expect(
      writing.map((job) => job.includes("    if: github.ref_type == 'tag'")),
    ).toStrictEqual([true, true]);
  });

  it('checks the third-party notices before it builds an installer', () => {
    const building = [...jobs().values()].filter((job) =>
      job.some((line) => line.includes('npm run make')),
    );
    const at = (job: string[], command: string): number =>
      job.findIndex((line) => line.includes(command));

    expect(building).toHaveLength(2);
    for (const job of building) {
      expect(at(job, 'npm run notices:check')).toBeGreaterThan(-1);
      expect(at(job, 'npm run notices:check')).toBeLessThan(
        at(job, 'npm run make'),
      );
    }
  });
});

describe('npm run notices:check', () => {
  // The tests import scripts/gen-notices.mjs, and imported it must do
  // nothing. CI counts on the opposite when node is started with it, on
  // every OS: a script that then stayed silent would exit with 0, which CI
  // reads as "up to date".
  it('does its work when node is started with the script, and says how the file stands', () => {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [path.join(REPO_ROOT, 'scripts', 'gen-notices.mjs'), '--check'],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 60_000 },
    );

    expect(`${stdout}${stderr}`).toMatch(
      /THIRD-PARTY-NOTICES\.txt is (?:up to date|out of date)/,
    );
    expect([0, 1]).toContain(status);
  });
});
