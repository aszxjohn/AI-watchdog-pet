/**
 * main/persist's readVersionedFile on an injected fake fs: the four answers
 * an owner tells apart. Every reason a file is broken, and what each owner
 * logs and starts from, is in main/settings', main/pool's and main/packs'
 * own tests.
 */
import { describe, expect, it } from 'vitest';
import { readVersionedFile } from '../../src/main/persist/versioned-file';

/** Reads a file holding `content` (or failing with it) as version 2. */
function read(content: string | Error) {
  return readVersionedFile({
    fs: {
      readFileSync: () => {
        if (content instanceof Error) {
          throw content;
        }
        return content;
      },
    },
    file: '/data/assignments.json',
    schemaVersion: 2,
    migrations: { 1: (data) => ({ ...data, added: true }) },
  });
}

function failure(code: string): Error {
  return Object.assign(new Error(code), { code });
}

describe('readVersionedFile', () => {
  it('tells a missing, an unreadable, a broken and a usable file apart, migrating an old one', () => {
    expect(read(failure('ENOENT'))).toStrictEqual({ kind: 'missing' });
    expect(read(failure('EACCES'))).toStrictEqual({
      kind: 'unreadable',
      code: 'EACCES',
    });
    expect(read('{"schemaVersion": 2,')).toStrictEqual({
      kind: 'broken',
      reason: 'not valid JSON',
    });
    expect(read('{"schemaVersion":3}')).toStrictEqual({
      kind: 'broken',
      reason: 'schemaVersion 3 is newer than this build supports (2)',
    });
    expect(read('\uFEFF{"schemaVersion":2,"kept":1}')).toStrictEqual({
      kind: 'usable',
      data: { schemaVersion: 2, kept: 1 },
      migratedFrom: undefined,
    });
    expect(read('{"schemaVersion":1,"kept":1}')).toStrictEqual({
      kind: 'usable',
      data: { schemaVersion: 2, kept: 1, added: true },
      migratedFrom: 1,
    });
  });
});
