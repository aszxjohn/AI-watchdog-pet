// @ts-check
/**
 * `npm run preview -- <a.awpet> [<b.awpet> …]`: shows character packs on the
 * desktop, one after the other, next to whatever the user has running.
 *
 * It checks the files first (when none is given, or one is not an existing
 * `.awpet` file: one line and exit code 1, nothing built or launched), makes
 * the production build with scripts/e2e-build.mjs, then has Playwright run
 * scripts/preview/show.ts, which launches the app once per pack with a
 * temporary HOME and userData.
 *
 * The build goes to `.vite/`: do not run this while `npm start`, `npm run
 * e2e` or another `npm run preview` runs in the same checkout, nor start one
 * of those while this runs. A pet started from anywhere else may stay open:
 * the single-instance lock goes with userData.
 *
 * Every temporary folder of the runs is under one, removed here at the end,
 * after Ctrl+C too. One left behind (this process killed) is removed by the
 * next preview, once the processes it names in PIDS_FILE have ended.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveBin } from './resolve-bin.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The temporary folders' names, before the random part. */
const ROOT_PREFIX = 'awp-preview-';

/** In a temporary folder: the ids of the processes using it, one a line. */
export const PIDS_FILE = 'pids.txt';

const USAGE = '用法：npm run preview -- <a.awpet> [<b.awpet> …]';

const HOW_TO = `
看完一個，就結束那個 app，下一個會自動開：點一下它的面板，再按 ⌘Q（Windows、Linux 用系統匣圖示的「結束」）。
平常在跑的桌寵圖示長得一樣，別按錯。要全部停掉，在這個終端機按 Ctrl+C。`;

/**
 * The same rule as isPackFile in src/main/packs/launch-files.ts, by which
 * the app takes a launch argument for a pack; plain Node cannot import that
 * file without a warning.
 *
 * @param {string} file
 */
function isPackFile(file) {
  return (
    path.extname(file).toLowerCase() === '.awpet' &&
    fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true
  );
}

/**
 * The packs `args` name, resolved against `cwd`, and what is wrong with
 * them, in one line; null when nothing is.
 *
 * @param {readonly string[]} args
 * @param {string} cwd
 * @returns {{ files: string[], problem: string | null }}
 */
export function previewFiles(args, cwd) {
  const files = args.map((arg) => path.resolve(cwd, arg));
  const wrong = files.filter((file) => !isPackFile(file));
  let problem = null;
  if (files.length === 0) {
    problem = `沒有給角色包。${USAGE}`;
  } else if (wrong.length > 0) {
    problem = `檔案不存在，或不是 .awpet 檔：${wrong.join('、')}。${USAGE}`;
  }
  return { files, problem };
}

/**
 * Whether process `pid` still runs; one of another user does (EPERM).
 *
 * @param {number} pid
 */
function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return /** @type {NodeJS.ErrnoException} */ (error).code !== 'ESRCH';
  }
}

/**
 * Removes the previews' temporary folders in `dir` that no process uses any
 * more. One without a readable PIDS_FILE is not known to be unused: it
 * stays. So does one that cannot be removed.
 *
 * @param {string} dir
 */
export function removeLeftovers(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith(ROOT_PREFIX)) {
      continue;
    }
    const root = path.join(dir, entry.name);
    try {
      const pids = fs
        .readFileSync(path.join(root, PIDS_FILE), 'utf8')
        .split('\n')
        .filter((line) => line !== '')
        .map(Number);
      if (
        pids.length > 0 &&
        pids.every((pid) => Number.isSafeInteger(pid) && pid > 0) &&
        !pids.some(isRunning)
      ) {
        fs.rmSync(root, { recursive: true, force: true });
      }
    } catch {
      // Not ours to judge, or in use: left as it is.
    }
  }
}

/**
 * Shows `files` with the build in `.vite/`, keeping every temporary folder
 * under `root`. Resolves with the exit code once the last app has ended.
 *
 * @param {readonly string[]} files
 * @param {string} root
 * @returns {Promise<number>}
 */
function show(files, root) {
  return new Promise((resolve, reject) => {
    const runner = spawn(
      process.execPath,
      [
        resolveBin('@playwright/test', 'playwright'),
        'test',
        '--config',
        path.join(ROOT, 'scripts', 'preview', 'playwright.config.ts'),
      ],
      {
        cwd: ROOT,
        stdio: 'inherit',
        env: {
          ...process.env,
          AWP_PREVIEW_ROOT: root,
          AWP_PREVIEW_PACKS: JSON.stringify(files),
        },
      },
    );
    if (runner.pid !== undefined) {
      fs.appendFileSync(path.join(root, PIDS_FILE), `${runner.pid}\n`);
    }
    // Ctrl+C reaches the runner too, which closes the app; this process
    // only has to outlive it, to remove `root`. The other two do not.
    process.on('SIGINT', () => {});
    process.on('SIGTERM', () => runner.kill('SIGINT'));
    process.on('SIGHUP', () => runner.kill('SIGINT'));
    runner.once('error', reject);
    runner.once('close', (code) => resolve(code ?? 1));
  });
}

/**
 * @param {readonly string[]} args
 * @returns {Promise<number>} the exit code
 */
async function main(args) {
  // npm runs scripts at the repo root; INIT_CWD is where it was called.
  const cwd = process.env.INIT_CWD ?? process.cwd();
  const { files, problem } = previewFiles(args, cwd);
  if (problem !== null) {
    console.error(problem);
    return 1;
  }
  const build = spawnSync(
    process.execPath,
    [path.join(ROOT, 'scripts', 'e2e-build.mjs')],
    { cwd: ROOT, stdio: 'inherit' },
  );
  if (build.status !== 0) {
    return build.status ?? 1;
  }
  console.info(HOW_TO);
  removeLeftovers(os.tmpdir());
  const root = fs.mkdtempSync(path.join(os.tmpdir(), ROOT_PREFIX));
  try {
    fs.writeFileSync(path.join(root, PIDS_FILE), `${process.pid}\n`);
    return await show(files, root);
  } finally {
    fs.rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 500,
    });
  }
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.exitCode = await main(process.argv.slice(2));
}
