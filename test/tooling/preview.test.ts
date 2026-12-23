/**
 * `npm run preview`'s check of its arguments (scripts/preview.mjs): which
 * files it takes for packs, and that with a wrong one the command ends there,
 * before anything is built or launched. And which temporary folders of
 * earlier previews it removes.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PIDS_FILE,
  previewFiles,
  removeLeftovers,
} from '../../scripts/preview.mjs';

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../scripts/preview.mjs',
);

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'awp-preview-args-'));
  fs.writeFileSync(path.join(dir, 'one.awpet'), '');
  fs.writeFileSync(path.join(dir, 'two.AWPET'), '');
  fs.writeFileSync(path.join(dir, 'notes.txt'), '');
  fs.mkdirSync(path.join(dir, 'folder.awpet'));
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Runs the command itself in `dir`, as npm does when called from there. */
function run(...args: string[]): { status: number | null; lines: string[] } {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [SCRIPT, ...args],
    {
      encoding: 'utf8',
      env: { ...process.env, INIT_CWD: dir },
      timeout: 10_000,
    },
  );
  return { status, lines: `${stdout}${stderr}`.trimEnd().split('\n') };
}

describe('previewFiles', () => {
  it('takes every .awpet file given, in order, relative ones from the folder the command was called in', () => {
    const two = path.join(dir, 'two.AWPET');
    expect(previewFiles(['one.awpet', two], dir)).toStrictEqual({
      files: [path.join(dir, 'one.awpet'), two],
      problem: null,
    });
  });
});

describe('removeLeftovers', () => {
  it('removes a folder whose processes have all ended, and leaves one still in use, one that does not say, and any other folder', () => {
    const tmp = path.join(dir, 'tmp');
    const { pid: ended } = spawnSync(process.execPath, ['-e', '']);
    const make = (name: string, pids?: string): void => {
      fs.mkdirSync(path.join(tmp, name), { recursive: true });
      if (pids !== undefined) {
        fs.writeFileSync(path.join(tmp, name, PIDS_FILE), pids);
      }
    };
    make('awp-preview-ended', `${ended}\n${ended}\n`);
    make('awp-preview-running', `${ended}\n${process.pid}\n`);
    make('awp-preview-silent');
    make('awp-preview-empty', '');
    make('awp-preview-broken', 'x\n');
    make('someone-else', `${ended}\n`);

    removeLeftovers(tmp);

    expect(fs.readdirSync(tmp).sort()).toStrictEqual([
      'awp-preview-broken',
      'awp-preview-empty',
      'awp-preview-running',
      'awp-preview-silent',
      'someone-else',
    ]);
  });
});

describe('I/O matrix', () => {
  it('預覽指令參數錯: with no file the command prints one line saying how to call it and exits with 1', () => {
    const { status, lines } = run();
    expect(status).toBe(1);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('npm run preview -- <a.awpet>');
  });

  it('預覽指令參數錯: a file that does not exist, a folder or a file that is not .awpet is named in one line, the good ones are not, and the command exits with 1', () => {
    const { status, lines } = run(
      'one.awpet',
      'missing.awpet',
      'folder.awpet',
      'notes.txt',
    );
    expect(status).toBe(1);
    expect(lines).toHaveLength(1);
    for (const name of ['missing.awpet', 'folder.awpet', 'notes.txt']) {
      expect(lines[0]).toContain(path.join(dir, name));
    }
    expect(lines[0]).not.toContain('one.awpet');
  });
});
