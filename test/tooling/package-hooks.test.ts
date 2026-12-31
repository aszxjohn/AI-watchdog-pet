/**
 * The packaging hooks of forge.config.mts (scripts/package-hooks.mjs): where
 * Chromium's licences are copied to, and when and how the packaged macOS app
 * is signed again.
 *
 * The folders are made up in the temporary folder, laid out as Electron's
 * zip and the packager's output are. `codesign` is always a stand-in that
 * records what it was asked to do: nothing here signs anything.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CHROMIUM_LICENSES,
  copyChromiumLicenses,
  needsAdHocSign,
  resourcesDir,
  signPackagedApps,
} from '../../scripts/package-hooks.mjs';

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'awp-package-hooks-'));
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('resourcesDir', () => {
  it.each(['darwin', 'mas'])('is inside Electron.app for %s', (platform) => {
    expect(resourcesDir(tmp, platform)).toBe(
      path.join(tmp, 'Electron.app', 'Contents', 'Resources'),
    );
  });

  it.each(['win32', 'linux'])('is the resources folder for %s', (platform) => {
    expect(resourcesDir(tmp, platform)).toBe(path.join(tmp, 'resources'));
  });
});

describe('copyChromiumLicenses', () => {
  it.each<[platform: string, resources: string[]]>([
    ['darwin', ['Electron.app', 'Contents', 'Resources']],
    ['win32', ['resources']],
  ])(
    "copies the file at the root of Electron's zip into the resources folder (%s)",
    async (platform, resources) => {
      const target = path.join(tmp, ...resources);
      fs.mkdirSync(target, { recursive: true });
      fs.writeFileSync(path.join(tmp, CHROMIUM_LICENSES), '<html>all</html>');

      await copyChromiumLicenses(tmp, platform);

      expect(fs.readdirSync(target)).toStrictEqual([CHROMIUM_LICENSES]);
      expect(
        fs.readFileSync(path.join(target, CHROMIUM_LICENSES), 'utf8'),
      ).toBe('<html>all</html>');
      // Copied, not moved: the packager still puts the root's file next to
      // the app.
      expect(fs.existsSync(path.join(tmp, CHROMIUM_LICENSES))).toBe(true);
    },
  );

  it("fails, naming the file, when Electron's zip did not have it", async () => {
    fs.mkdirSync(path.join(tmp, 'resources'));

    await expect(copyChromiumLicenses(tmp, 'win32')).rejects.toThrow(
      CHROMIUM_LICENSES,
    );
    expect(fs.readdirSync(path.join(tmp, 'resources'))).toStrictEqual([]);
  });
});

describe('needsAdHocSign', () => {
  it.each<[platform: string, arch: string, osxSign: unknown, needed: boolean]>([
    ['darwin', 'arm64', undefined, true],
    ['mas', 'arm64', undefined, true],
    ['darwin', 'x64', undefined, false],
    ['darwin', 'universal', undefined, false],
    ['win32', 'arm64', undefined, false],
    ['linux', 'arm64', undefined, false],
    // Any `osxSign` has the packager sign the app itself, an empty one too:
    // the Fuses plugin reads it the same way.
    ['darwin', 'arm64', true, false],
    ['darwin', 'arm64', {}, false],
    ['darwin', 'arm64', { identity: 'Some Identity' }, false],
  ])('%s %s with osxSign %j: %s', (platform, arch, osxSign, needed) => {
    expect(needsAdHocSign({ platform, arch, osxSign })).toBe(needed);
  });
});

describe('signPackagedApps', () => {
  /** What one run of the stand-in `codesign` comes to. */
  interface Outcome {
    status: number | null;
    signal?: string | null;
    error?: Error;
    stderr?: string | null;
  }

  const OK: Outcome = { status: 0, stderr: '' };
  const SIGN = [
    '--sign',
    '-',
    '--force',
    '--preserve-metadata=entitlements,requirements,flags,runtime',
    '--deep',
  ];
  const VERIFY = ['--verify', '--deep', '--strict'];

  /**
   * A stand-in for `codesign` that ends its runs with `outcomes`, in order,
   * and with success once those are used up.
   */
  function fakeCodesign(...outcomes: Outcome[]) {
    const calls: string[][] = [];
    const run = (args: string[]): Outcome => {
      calls.push(args);
      return outcomes[calls.length - 1] ?? OK;
    };
    return { calls, run };
  }

  /** A folder as the packager leaves one, with the apps named. */
  function outputFolder(name: string, ...apps: string[]): string {
    const folder = path.join(tmp, name);
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'LICENSE'), '');
    fs.writeFileSync(path.join(folder, 'version'), '');
    for (const app of apps) {
      fs.mkdirSync(path.join(folder, app, 'Contents'), { recursive: true });
    }
    return folder;
  }

  /** What packaging was for, as signPackagedApps is told. */
  interface Target {
    platform: string;
    arch: string;
    osxSign?: unknown;
  }

  const MAC: Target = { platform: 'darwin', arch: 'arm64' };

  it('signs each .app of each output folder ad hoc, then checks it, with the arguments the Fuses plugin signs with', () => {
    const first = outputFolder('first', 'Second Pet.app', 'A Pet.app');
    const second = outputFolder('second', 'Other.app');
    const { calls, run } = fakeCodesign();

    signPackagedApps({ ...MAC, outputPaths: [first, second] }, run);

    expect(calls).toStrictEqual([
      [...SIGN, path.join(first, 'A Pet.app')],
      [...VERIFY, path.join(first, 'A Pet.app')],
      [...SIGN, path.join(first, 'Second Pet.app')],
      [...VERIFY, path.join(first, 'Second Pet.app')],
      [...SIGN, path.join(second, 'Other.app')],
      [...VERIFY, path.join(second, 'Other.app')],
    ]);
  });

  it.each<[when: string, target: Target]>([
    ['on Windows', { platform: 'win32', arch: 'arm64' }],
    ['on Linux', { platform: 'linux', arch: 'arm64' }],
    ['for an x64 Mac', { platform: 'darwin', arch: 'x64' }],
    ['when osxSign is set', { ...MAC, osxSign: true }],
    ['when osxSign is an empty object', { ...MAC, osxSign: {} }],
  ])('runs nothing %s', (_when, target) => {
    const withApp = outputFolder('out', 'Pet.app');
    const { calls, run } = fakeCodesign();

    // The second folder does not exist: it is not even looked at.
    signPackagedApps(
      { ...target, outputPaths: [withApp, path.join(tmp, 'missing')] },
      run,
    );

    expect(calls).toStrictEqual([]);
  });

  // Forge hands the hook the `arch` it was asked for. With several at once
  // that is not `arm64`, and the packager's folder names tell the apps apart.
  it.each<[asked: string, platform: string]>([
    ['all', 'darwin'],
    ['x64,arm64', 'darwin'],
    ['all', 'mas'],
  ])(
    'signs the arm64 app alone when %s was packaged for %s',
    (asked, platform) => {
      const intel = outputFolder(`AI Watchdog Pet-${platform}-x64`, 'Pet.app');
      const arm = outputFolder(`AI Watchdog Pet-${platform}-arm64`, 'Pet.app');
      const { calls, run } = fakeCodesign();

      signPackagedApps(
        { platform, arch: asked, outputPaths: [intel, arm] },
        run,
      );

      expect(calls).toStrictEqual([
        [...SIGN, path.join(arm, 'Pet.app')],
        [...VERIFY, path.join(arm, 'Pet.app')],
      ]);
    },
  );

  it.each<[when: string, folder: string, target: Target]>([
    // A universal app is not what the Fuses plugin signed: no rule for it.
    [
      'for a universal app',
      'AI Watchdog Pet-darwin-universal',
      { platform: 'darwin', arch: 'universal' },
    ],
    [
      'for an arm64 folder of another platform',
      'AI Watchdog Pet-win32-arm64',
      { platform: 'win32', arch: 'all' },
    ],
    [
      'for an arm64 Mac folder when osxSign is set',
      'AI Watchdog Pet-darwin-arm64',
      { platform: 'darwin', arch: 'all', osxSign: {} },
    ],
  ])('runs nothing %s', (_when, folder, target) => {
    const { calls, run } = fakeCodesign();

    signPackagedApps(
      { ...target, outputPaths: [outputFolder(folder, 'Pet.app')] },
      run,
    );

    expect(calls).toStrictEqual([]);
  });

  it('throws with the app and what codesign printed when signing fails, and does not go on to check', () => {
    const folder = outputFolder('out', 'Pet.app');
    const app = path.join(folder, 'Pet.app');
    const { calls, run } = fakeCodesign({
      status: 1,
      stderr: `${app}: resource fork, Finder information, or similar detritus not allowed\n`,
    });

    expect(() =>
      signPackagedApps({ ...MAC, outputPaths: [folder] }, run),
    ).toThrow(
      `codesign could not sign ${app} (exit code 1):\n${app}: resource fork, Finder information, or similar detritus not allowed`,
    );
    expect(calls).toStrictEqual([[...SIGN, app]]);
  });

  it('throws with the app and what codesign printed when the check fails, and leaves the apps after it', () => {
    const folder = outputFolder('out', 'A.app', 'B.app');
    const app = path.join(folder, 'A.app');
    const { calls, run } = fakeCodesign(OK, {
      status: 1,
      stderr: `${app}: invalid Info.plist (plist or signature have been modified)\n`,
    });

    expect(() =>
      signPackagedApps({ ...MAC, outputPaths: [folder] }, run),
    ).toThrow(
      `codesign could not verify ${app} (exit code 1):\n${app}: invalid Info.plist (plist or signature have been modified)`,
    );
    expect(calls).toStrictEqual([
      [...SIGN, app],
      [...VERIFY, app],
    ]);
  });

  it('throws with the app and the reason when codesign cannot be started', () => {
    const folder = outputFolder('out', 'Pet.app');
    const app = path.join(folder, 'Pet.app');
    // What spawnSync returns for a command that does not exist.
    const { run } = fakeCodesign({
      status: null,
      signal: null,
      error: new Error('spawnSync codesign ENOENT'),
      stderr: null,
    });

    expect(() =>
      signPackagedApps({ ...MAC, outputPaths: [folder] }, run),
    ).toThrow(`codesign could not sign ${app} (spawnSync codesign ENOENT)`);
  });

  it('throws with the app and the reason when codesign runs out of time', () => {
    const folder = outputFolder('out', 'Pet.app');
    const app = path.join(folder, 'Pet.app');
    // What spawnSync returns once its timeout has ended the command.
    const { run } = fakeCodesign(OK, {
      status: null,
      signal: 'SIGTERM',
      error: new Error('spawnSync codesign ETIMEDOUT'),
      stderr: '',
    });

    expect(() =>
      signPackagedApps({ ...MAC, outputPaths: [folder] }, run),
    ).toThrow(
      `codesign could not verify ${app} (spawnSync codesign ETIMEDOUT)`,
    );
  });

  it('throws with the app and the signal when something else ended codesign', () => {
    const folder = outputFolder('out', 'Pet.app');
    const app = path.join(folder, 'Pet.app');
    const { run } = fakeCodesign({ status: null, signal: 'SIGKILL' });

    expect(() =>
      signPackagedApps({ ...MAC, outputPaths: [folder] }, run),
    ).toThrow(`codesign could not sign ${app} (ended by SIGKILL)`);
  });

  it('throws with the folder when an output folder holds no .app, having signed nothing in it', () => {
    const signed = outputFolder('with-app', 'Pet.app');
    const empty = outputFolder('without-app');
    const { calls, run } = fakeCodesign();

    expect(() =>
      signPackagedApps({ ...MAC, outputPaths: [empty, signed] }, run),
    ).toThrow(`No .app to sign in ${empty}`);
    expect(calls).toStrictEqual([]);
  });

  it('throws with the folder when an output folder does not exist', () => {
    const missing = path.join(tmp, 'missing');
    const { calls, run } = fakeCodesign();

    expect(() =>
      signPackagedApps({ ...MAC, outputPaths: [missing] }, run),
    ).toThrow(missing);
    expect(calls).toStrictEqual([]);
  });
});
