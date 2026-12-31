// @ts-check
/**
 * What forge.config.mts has Electron Forge do while it packages the app
 * (`npm run package`, `npm run make`, the build step of `npm run e2e`):
 *
 * - after Electron is extracted, copy Chromium's licences into the resources
 *   folder, where this project's LICENSE and THIRD-PARTY-NOTICES.txt go too,
 *   so every installer carries all three;
 * - after packaging, on macOS, sign the app ad hoc again and check the
 *   signature.
 *
 * The functions take plain values and the command that signs can be handed
 * in, so the tests run them without packaging or signing anything.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * How a run of `codesign` ended: what spawnSync returns, as far as it is read
 * here.
 * @typedef {object} RunResult
 * @property {number | null} status the exit code; null when it did not exit
 * @property {string | null} [signal] what ended it instead
 * @property {Error} [error] it could not be started, or ran out of time
 * @property {string | null} [stderr]
 */
/** @typedef {(args: string[]) => RunResult} Run runs `codesign` with `args` */

/** The file in Electron's zip with the licences of Chromium and the rest. */
export const CHROMIUM_LICENSES = 'LICENSES.chromium.html';

/** What the Fuses plugin signs with (resetAdHocDarwinSignature). */
const SIGN = [
  '--sign',
  '-',
  '--force',
  '--preserve-metadata=entitlements,requirements,flags,runtime',
  '--deep',
];
const VERIFY = ['--verify', '--deep', '--strict'];

/** Signing the app takes seconds; a run that hangs must not hold the build. */
const TIMEOUT_MS = 120_000;

/** @type {Run} */
const codesign = (args) =>
  spawnSync('codesign', args, { encoding: 'utf8', timeout: TIMEOUT_MS });

/**
 * The resources folder inside the Electron that was extracted to `buildPath`.
 * @param {string} buildPath
 * @param {string} platform
 */
export function resourcesDir(buildPath, platform) {
  return platform === 'darwin' || platform === 'mas'
    ? path.join(buildPath, 'Electron.app', 'Contents', 'Resources')
    : path.join(buildPath, 'resources');
}

/**
 * packageAfterExtract: copies CHROMIUM_LICENSES into the resources folder.
 * Electron's zip has it at its root, which the macOS zip (the .app alone)
 * and the Windows installer (the root's LICENSE and resources/) leave out.
 * @param {string} buildPath
 * @param {string} platform
 */
export async function copyChromiumLicenses(buildPath, platform) {
  await fs.promises.copyFile(
    path.join(buildPath, CHROMIUM_LICENSES),
    path.join(resourcesDir(buildPath, platform), CHROMIUM_LICENSES),
  );
}

/**
 * Whether packaging one target left an ad-hoc signature to make again:
 * exactly when the Fuses plugin made one for it (its
 * resetAdHocDarwinSignature).
 * @param {{ platform: string, arch: string, osxSign?: unknown }} target
 */
export function needsAdHocSign({ platform, arch, osxSign }) {
  return (
    (platform === 'darwin' || platform === 'mas') &&
    arch === 'arm64' &&
    !osxSign
  );
}

/**
 * The architecture of the app in `outputPath`. Forge hands postPackage the
 * `arch` it was asked for, which is not one architecture when it is `all`
 * or a list (`x64,arm64`). The packager names each output folder
 * `<name>-<platform>-<arch>`, so there the folder's name tells the arm64
 * app, the one this is about, from the others.
 * @param {string} outputPath
 * @param {string} platform
 * @param {string} arch
 */
function archIn(outputPath, platform, arch) {
  return path.basename(outputPath).endsWith(`-${platform}-arm64`)
    ? 'arm64'
    : arch;
}

/**
 * Runs `codesign` on `app` and throws unless it exits with 0, so that
 * packaging fails and `make` builds no installer from an app whose
 * signature is not valid. The app itself stays in the output folder.
 * @param {Run} run
 * @param {'sign' | 'verify'} step what `args` do, for the message
 * @param {string[]} args
 * @param {string} app
 */
function codesignOrThrow(run, step, args, app) {
  const { status, signal, error, stderr } = run([...args, app]);
  if (error === undefined && status === 0) return;
  const how =
    error !== undefined
      ? error.message
      : status === null
        ? `ended by ${signal}`
        : `exit code ${status}`;
  const said = (stderr ?? '').trim();
  throw new Error(
    `codesign could not ${step} ${app} (${how})${said === '' ? '' : `:\n${said}`}`,
  );
}

/**
 * postPackage: signs every .app for an arm64 Mac in `outputPaths` ad hoc
 * again, then checks it. The Fuses plugin signs before the packager renames
 * the app and rewrites its Info.plist, and the packager then signs the
 * framework only, so the seal no longer matches and macOS calls a download
 * of it damaged. No certificate or account is involved.
 * @param {object} packaged
 * @param {string} packaged.platform
 * @param {string} packaged.arch what packaging was asked for: one
 *   architecture, `all`, or a list
 * @param {unknown} [packaged.osxSign] the packager's `osxSign` option
 * @param {readonly string[]} packaged.outputPaths the folders packaging wrote
 * @param {Run} [run]
 */
export function signPackagedApps(
  { platform, arch, osxSign, outputPaths },
  run = codesign,
) {
  for (const outputPath of outputPaths) {
    const built = archIn(outputPath, platform, arch);
    if (!needsAdHocSign({ platform, arch: built, osxSign })) continue;
    const apps = fs
      .readdirSync(outputPath)
      .filter((name) => name.endsWith('.app'))
      .sort();
    // Nothing to sign here means the layout is not the one this was written
    // for: say so instead of shipping whatever is there unsigned.
    if (apps.length === 0) {
      throw new Error(`No .app to sign in ${outputPath}`);
    }
    for (const name of apps) {
      const app = path.join(outputPath, name);
      codesignOrThrow(run, 'sign', SIGN, app);
      codesignOrThrow(run, 'verify', VERIFY, app);
    }
  }
}
