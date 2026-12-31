/**
 * Which paths under Codex CLI's sessions folder the adapter opens and
 * watches (Story 2.5): only `YYYY/MM/DD/rollout-*.jsonl`; never a compressed
 * rollout, a rollout at another depth, anything in a folder not named as a
 * year, a month or a day, or what is beside the sessions folder. Pure: no
 * file is touched.
 */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isRollout,
  rolloutAt,
  scanRollouts,
  shouldWatch,
  WATCH_DEPTH,
} from '../../src/main/detection/adapters/codex/paths';
import type { TranscriptDirent } from '../../src/main/detection/adapters/jsonl/read';
import type { ListFolder } from '../../src/main/detection/adapters/jsonl/source';

const home = path.join(path.sep, 'home-dir', '.codex');
const root = path.join(home, 'sessions');
const ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const LOG = `rollout-2026-12-24T10-00-00-${ID}.jsonl`;
/**
 * A restored thread's rollout, named by the thread's id and then the
 * rollout's own.
 */
const RESTORED = `rollout-2026-12-24T11-00-00-${ID}_aaaaaaaa-0000-4000-8000-000000000002.jsonl`;
const DAY = ['2026', '12', '24'] as const;
const at = (...parts: string[]) => path.join(root, ...parts);

describe('rolloutAt', () => {
  it.each([
    ['a rollout', LOG],
    ['the shortest name', 'rollout-x.jsonl'],
    ["a restored thread's rollout", RESTORED],
  ])('%s in a day folder is a rollout, and nothing more', (_label, name) => {
    const where = rolloutAt(root, at(...DAY, name));
    expect(where).toStrictEqual({ kind: 'rollout' });
    expect(Object.isFrozen(where)).toBe(true);
  });

  it('any year, month and day folder named by four, two and two digits', () => {
    expect(rolloutAt(root, at('1999', '01', '31', LOG))).not.toBeNull();
    expect(rolloutAt(root, at('0000', '00', '00', LOG))).not.toBeNull();
    expect(rolloutAt(root, at('9999', '99', '99', LOG))).not.toBeNull();
  });

  it.each([
    ['the root', []],
    ['a year folder', ['2026']],
    ['a month folder', ['2026', '12']],
    ['a day folder', [...DAY]],
    ['a compressed rollout', [...DAY, `${LOG}.zst`]],
    ['a rollout one folder short', ['2026', '12', LOG]],
    ['a rollout two folders short', ['2026', LOG]],
    ['a rollout at the root', [LOG]],
    ['a rollout one folder too deep', [...DAY, 'x', LOG]],
    ['a rollout in a fourth date folder', [...DAY, '10', LOG]],
    ['what is in a folder named as a rollout', [...DAY, LOG, 'x.jsonl']],
    ['a bare rollout-.jsonl', [...DAY, 'rollout-.jsonl']],
    ['a .jsonl not named rollout-*', [...DAY, 'notes.jsonl']],
    ['a rollout-* not .jsonl', [...DAY, 'rollout-x.json']],
    ['a rollout name with something before it', [...DAY, `x-${LOG}`]],
    ['a year folder not of digits', ['year', '12', '24', LOG]],
    ['a month folder not of digits', ['2026', 'dec', '24', LOG]],
    ['a day folder not of digits', ['2026', '12', 'today', LOG]],
    ['a year of two digits', ['26', '12', '24', LOG]],
    ['a year of five digits', ['20260', '12', '24', LOG]],
    ['a month of one digit', ['2026', '1', '24', LOG]],
    ['a month of three digits', ['2026', '012', '24', LOG]],
    ['a day of one digit', ['2026', '12', '4', LOG]],
    ['a day of three digits', ['2026', '12', '024', LOG]],
    ['digits with something after them', ['2026x', '12', '24', LOG]],
    ['digits with something before them', ['2026', '12', 'x24', LOG]],
    ['digits that are not 0 to 9', ['２０２６', '12', '24', LOG]],
  ])('not a rollout: %s', (_label, parts) => {
    expect(rolloutAt(root, at(...parts))).toBeNull();
  });

  it('not below the root', () => {
    for (const beside of [
      ['auth.json'],
      ['config.toml'],
      ['history.jsonl'],
      ['session_index.jsonl'],
      ['archived_sessions', LOG],
      ['archived_sessions', ...DAY, LOG],
    ]) {
      expect(rolloutAt(root, path.join(home, ...beside))).toBeNull();
    }
    expect(rolloutAt(root, path.join(root, '..', 'x', ...DAY, LOG))).toBeNull();
    expect(rolloutAt(root, path.join(`${root}-old`, ...DAY, LOG))).toBeNull();
  });

  it('names', () => {
    expect(isRollout(LOG)).toBe(true);
    expect(isRollout(RESTORED)).toBe(true);
    expect(isRollout('rollout-x.jsonl')).toBe(true);
    expect(isRollout('rollout-.jsonl')).toBe(false);
    expect(isRollout('rollout-x.jsonl.zst')).toBe(false);
    expect(isRollout('rollout-x.json')).toBe(false);
    expect(isRollout('rollout-x')).toBe(false);
    expect(isRollout('session-x.jsonl')).toBe(false);
    expect(isRollout('.jsonl')).toBe(false);
    expect(isRollout('')).toBe(false);
    expect(WATCH_DEPTH).toBe(3);
  });
});

describe('shouldWatch', () => {
  const file = (mtimeMs: number) => ({
    isFile: () => true,
    isDirectory: () => false,
    mtimeMs,
  });
  const dir = { isFile: () => false, isDirectory: () => true, mtimeMs: 0 };
  const recent = (mtimeMs: number) => mtimeMs >= 100;

  it('follows the root and the year, month and day folders', () => {
    for (const entry of [
      root,
      at('2026'),
      at('2026', '12'),
      at(...DAY),
      at('2025', '01', '02'),
    ]) {
      expect(shouldWatch(root, entry, dir, recent)).toBe(true);
      expect(shouldWatch(root, entry, undefined, recent)).toBe(true);
    }
  });

  it('follows rollouts only while they are recent', () => {
    for (const entry of [at(...DAY, LOG), at('2025', '01', '02', RESTORED)]) {
      expect(shouldWatch(root, entry, file(100), recent)).toBe(true);
      expect(shouldWatch(root, entry, file(99), recent)).toBe(false);
      // Asked by name first: kept until the stats say otherwise.
      expect(shouldWatch(root, entry, undefined, recent)).toBe(true);
    }
  });

  it('takes the BigInt modification time chokidar gives on Windows', () => {
    // readdirp asks for BigInt stats on Windows; mixing a BigInt with the
    // numbers recent() compares would throw a TypeError and stop the
    // watcher's first scan.
    const bigFile = (mtimeMs: bigint) => ({
      isFile: () => true,
      isDirectory: () => false,
      mtimeMs,
    });
    const entry = at(...DAY, LOG);
    expect(shouldWatch(root, entry, bigFile(100n), recent)).toBe(true);
    expect(shouldWatch(root, entry, bigFile(99n), recent)).toBe(false);
    expect(
      shouldWatch(
        root,
        entry,
        bigFile(100n),
        (mtimeMs) => Date.now() - mtimeMs < 1,
      ),
    ).toBe(false);
  });

  it.each([
    ['a folder at the root not named as a year', ['tmp'], dir],
    ['a folder in a year not named as a month', ['2026', 'december'], dir],
    ['a folder in a month not named as a day', ['2026', '12', 'x'], dir],
    ['a month folder in a folder that is no year', ['tmp', '12'], dir],
    ['a day folder in a folder that is no month', ['2026', 'x', '24'], dir],
    ['a folder in a day folder', [...DAY, 'x'], dir],
    ['a folder named as a date in a day folder', [...DAY, '10'], dir],
    ['a file named as a year', ['2026'], file(100)],
    ['a file named as a month', ['2026', '12'], file(100)],
    ['a file named as a day', [...DAY], file(100)],
    ['a compressed rollout', [...DAY, `${LOG}.zst`], file(100)],
    ['another file in a day folder', [...DAY, 'notes.txt'], file(100)],
    ['a bare rollout-.jsonl', [...DAY, 'rollout-.jsonl'], file(100)],
    ['a rollout at the root', [LOG], file(100)],
    ['a rollout in a year folder', ['2026', LOG], file(100)],
    ['a rollout in a month folder', ['2026', '12', LOG], file(100)],
    [
      'a rollout in a folder not named as a day',
      ['2026', '12', 'x', LOG],
      file(100),
    ],
    ['a rollout one folder too deep', [...DAY, 'x', LOG], file(100)],
    ['a rollout name that is a folder', [...DAY, LOG], dir],
  ])('leaves alone %s', (_label, parts, stats) => {
    expect(shouldWatch(root, at(...parts), stats, recent)).toBe(false);
  });

  it.each([
    ['a folder at the root not named as a year', ['tmp']],
    ['a compressed rollout', [...DAY, `${LOG}.zst`]],
    ['another file in a day folder', [...DAY, 'notes.txt']],
    ['anything deeper than a rollout', [...DAY, 'x', LOG]],
  ])('by name alone, leaves alone %s', (_label, parts) => {
    expect(shouldWatch(root, at(...parts), undefined, recent)).toBe(false);
  });

  it('leaves alone what is outside the root, the folder holding it included', () => {
    expect(shouldWatch(root, home, dir, recent)).toBe(false);
    for (const beside of [
      'auth.json',
      'config.toml',
      'history.jsonl',
      'session_index.jsonl',
      'session_index.jsonl.lock',
      'state_5.sqlite',
    ]) {
      const entry = path.join(home, beside);
      expect(shouldWatch(root, entry, file(100), recent)).toBe(false);
      expect(shouldWatch(root, entry, undefined, recent)).toBe(false);
    }
    expect(
      shouldWatch(root, path.join(home, 'archived_sessions'), dir, recent),
    ).toBe(false);
    expect(
      shouldWatch(
        root,
        path.join(home, 'archived_sessions', ...DAY, LOG),
        file(100),
        recent,
      ),
    ).toBe(false);
  });
});

describe('scanRollouts', () => {
  const fileEntry = (name: string): TranscriptDirent => ({
    name,
    isFile: () => true,
    isDirectory: () => false,
  });
  const folderEntry = (name: string): TranscriptDirent => ({
    name,
    isFile: () => false,
    isDirectory: () => true,
  });
  /** A symbolic link, as a listing gives it: neither a file nor a folder. */
  const linkEntry = (name: string): TranscriptDirent => ({
    name,
    isFile: () => false,
    isDirectory: () => false,
  });

  /** Lists `folders` (by path); remembers which folders it was asked for. */
  function lister(folders: ReadonlyMap<string, readonly TranscriptDirent[]>) {
    const listed: string[] = [];
    const list: ListFolder = (dir) => {
      listed.push(dir);
      return folders.get(dir) ?? [];
    };
    return { list, listed };
  }

  it('the rollouts in every day folder, as one group', () => {
    const other = 'rollout-2025-01-02T03-04-05-x.jsonl';
    const { list, listed } = lister(
      new Map([
        [root, [folderEntry('2025'), folderEntry('2026')]],
        [at('2025'), [folderEntry('01')]],
        [at('2025', '01'), [folderEntry('02')]],
        [at('2025', '01', '02'), [fileEntry(other)]],
        [at('2026'), [folderEntry('11'), folderEntry('12')]],
        [at('2026', '11'), [folderEntry('30')]],
        [at('2026', '11', '30'), []],
        [at('2026', '12'), [folderEntry('23'), folderEntry('24')]],
        [at('2026', '12', '23'), [fileEntry(RESTORED)]],
        [at(...DAY), [fileEntry(LOG), fileEntry('rollout-x.jsonl')]],
      ]),
    );
    expect(scanRollouts(root, list)).toStrictEqual([
      {
        label: 'rollouts',
        files: [
          at('2025', '01', '02', other),
          at('2026', '12', '23', RESTORED),
          at(...DAY, LOG),
          at(...DAY, 'rollout-x.jsonl'),
        ],
      },
    ]);
    expect(listed.toSorted()).toStrictEqual(
      [
        root,
        at('2025'),
        at('2025', '01'),
        at('2025', '01', '02'),
        at('2026'),
        at('2026', '11'),
        at('2026', '11', '30'),
        at('2026', '12'),
        at('2026', '12', '23'),
        at(...DAY),
      ].toSorted(),
    );
  });

  it('only rollouts: no compressed one, no other file, no folder or link named as one', () => {
    const { list } = lister(
      new Map([
        [root, [folderEntry('2026')]],
        [at('2026'), [folderEntry('12')]],
        [at('2026', '12'), [folderEntry('24')]],
        [
          at(...DAY),
          [
            fileEntry(`${LOG}.zst`),
            fileEntry('notes.jsonl'),
            fileEntry('rollout-.jsonl'),
            fileEntry('rollout-x.json'),
            folderEntry('rollout-folder.jsonl'),
            linkEntry('rollout-link.jsonl'),
            fileEntry(LOG),
          ],
        ],
        [at(...DAY, 'rollout-folder.jsonl'), [fileEntry(LOG)]],
      ]),
    );
    expect(scanRollouts(root, list)).toStrictEqual([
      { label: 'rollouts', files: [at(...DAY, LOG)] },
    ]);
  });

  it('looks only into folders named as a year, a month and a day, and no deeper', () => {
    const { list, listed } = lister(
      new Map([
        [
          root,
          [
            folderEntry('2026'),
            folderEntry('tmp'),
            folderEntry('20260'),
            linkEntry('2025'),
            fileEntry('2024'),
            fileEntry(LOG),
          ],
        ],
        [at('tmp'), [folderEntry('12')]],
        [at('tmp', '12'), [folderEntry('24')]],
        [at('tmp', '12', '24'), [fileEntry(LOG)]],
        [at('2025'), [folderEntry('12')]],
        [
          at('2026'),
          [
            folderEntry('12'),
            folderEntry('december'),
            folderEntry('1'),
            linkEntry('11'),
            fileEntry('10'),
            fileEntry(LOG),
          ],
        ],
        [at('2026', 'december'), [folderEntry('24')]],
        [at('2026', 'december', '24'), [fileEntry(LOG)]],
        [
          at('2026', '12'),
          [
            folderEntry('24'),
            folderEntry('today'),
            folderEntry('024'),
            linkEntry('23'),
            fileEntry('22'),
            fileEntry(LOG),
          ],
        ],
        [at('2026', '12', 'today'), [fileEntry(LOG)]],
        [at(...DAY), [folderEntry('10'), folderEntry('x'), fileEntry(LOG)]],
        [at(...DAY, '10'), [fileEntry(LOG)]],
        [at(...DAY, 'x'), [fileEntry(LOG)]],
      ]),
    );
    expect(scanRollouts(root, list)).toStrictEqual([
      { label: 'rollouts', files: [at(...DAY, LOG)] },
    ]);
    expect(listed).toStrictEqual([
      root,
      at('2026'),
      at('2026', '12'),
      at(...DAY),
    ]);
  });

  it('a root with nothing in it, or that cannot be listed: one empty group', () => {
    const { list, listed } = lister(new Map());
    expect(scanRollouts(root, list)).toStrictEqual([
      { label: 'rollouts', files: [] },
    ]);
    expect(listed).toStrictEqual([root]);
  });

  it('what it finds is what rolloutAt names and shouldWatch follows', () => {
    const { list } = lister(
      new Map([
        [root, [folderEntry('2025'), folderEntry('2026')]],
        [at('2025'), [folderEntry('01')]],
        [at('2025', '01'), [folderEntry('02')]],
        [at('2025', '01', '02'), [fileEntry(RESTORED)]],
        [at('2026'), [folderEntry('12')]],
        [at('2026', '12'), [folderEntry('24')]],
        [at(...DAY), [fileEntry(LOG)]],
      ]),
    );
    const [group] = scanRollouts(root, list);
    expect(group?.files).toHaveLength(2);
    for (const found of group?.files ?? []) {
      expect(rolloutAt(root, found)).toStrictEqual({ kind: 'rollout' });
      expect(shouldWatch(root, found, undefined, () => false)).toBe(true);
    }
  });
});
