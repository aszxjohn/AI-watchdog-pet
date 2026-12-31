/**
 * Reading Codex CLI's name index (Story 2.5) from a temporary folder: the
 * name each thread has, when the index is opened at all, what is kept while
 * it cannot be read, how much of a long one is read, and that nothing but
 * the index is ever opened. Nothing here touches the real ~/.codex.
 *
 * The lines are hand-made after what Codex CLI 0.180.0 writes, as read from
 * its source: none of them is a real record.
 */
import nodeFs, {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createSessionIndexReader,
  INDEX_MISSING,
  INDEX_NOT_A_FILE,
  type SessionIndexFs,
} from '../../src/main/detection/adapters/codex/session-index';
import { CODEX_NAME_INDEX_MAX_BYTES } from '../../src/shared/constants';
import { DETECTION_ID_MAX_LENGTH } from '../../src/shared/detection-events';
import { fingerprintFiles } from '../helpers/jsonl-adapter';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'aaaaaaaa-0000-4000-8000-000000000002';
const C = 'aaaaaaaa-0000-4000-8000-000000000003';
const INDEX = 'session_index.jsonl';
/** The modification time the index is given, unless a test says another. */
const T0 = Date.parse('2026-03-01T10:00:00.000Z');
const SECOND = 1000;

let tmp: string;
let file: string;

beforeEach(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), 'awp-codex-index-'));
  file = path.join(tmp, INDEX);
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

/** An index line as Codex CLI writes it. */
const entry = (id: unknown, threadName: unknown) => ({
  id,
  thread_name: threadName,
  updated_at: '2026-03-01T10:00:00Z',
});

const lines = (records: readonly unknown[]) =>
  records.map((record) => `${JSON.stringify(record)}\n`).join('');

/** Dates the index `mtimeMs`: never left to when the test happened to run. */
function date(mtimeMs: number): void {
  const when = new Date(mtimeMs);
  utimesSync(file, when, when);
}

/** Writes the index anew with `content`, dated `mtimeMs`. */
function put(content: string, mtimeMs = T0): void {
  writeFileSync(file, content);
  date(mtimeMs);
}

/** Appends `content` to the index, dated `mtimeMs`. */
function add(content: string, mtimeMs = T0): void {
  appendFileSync(file, content);
  date(mtimeMs);
}

/** The names the index with `records` gives, as an object. */
function namesOf(records: readonly unknown[]): Record<string, string> {
  put(lines(records));
  const read = createSessionIndexReader({ file }).read();
  expect(read.problem).toBeNull();
  return Object.fromEntries(read.names);
}

/** An error as node:fs throws them. */
const failure = (code: string) =>
  Object.assign(new Error(`${code}: ${file}`), { code });

/**
 * node:fs, with `overrides` in its place, telling what was asked of it:
 * `stat <name>`, `open <name> <flags>`, `read <position> <length>`, `close`.
 */
function watchedFs(overrides: Partial<SessionIndexFs> = {}) {
  const base: SessionIndexFs = { ...nodeFs, ...overrides };
  const calls: string[] = [];
  const fs: SessionIndexFs = {
    statSync(target) {
      calls.push(`stat ${path.relative(tmp, target)}`);
      return base.statSync(target);
    },
    openSync(target, flags) {
      calls.push(`open ${path.relative(tmp, target)} ${flags}`);
      return base.openSync(target, flags);
    },
    readSync(fd, buffer, offset, length, position) {
      calls.push(`read ${position} ${length}`);
      return base.readSync(fd, buffer, offset, length, position);
    },
    closeSync(fd) {
      calls.push('close');
      base.closeSync(fd);
    },
  };
  /** How many times the index was opened. */
  const opens = () => calls.filter((call) => call.startsWith('open ')).length;
  return { fs, calls, opens };
}

describe('the names', () => {
  it('each thread has the thread_name of the last line with its id', () => {
    expect(
      namesOf([
        entry(A, 'First title'),
        entry(B, 'Other title'),
        entry(A, 'Second title'),
        entry(C, 'Third thread'),
        entry(A, 'Last title'),
      ]),
    ).toStrictEqual({
      [A]: 'Last title',
      [B]: 'Other title',
      [C]: 'Third thread',
    });
  });

  it.each([
    ['an empty one', ''],
    ['one of spaces', '   '],
    ['one of tabs and line breaks', '\t\r\n'],
    ['null', null],
    ['a number', 42],
    ['a list', ['Fixture title']],
  ])(
    'a later thread_name that is %s takes the name away',
    (_label, threadName) => {
      expect(
        namesOf([
          entry(A, 'Fixture title'),
          entry(B, 'Other title'),
          entry(A, threadName),
        ]),
      ).toStrictEqual({ [B]: 'Other title' });
    },
  );

  it('a name is kept as written between its ends, like the display name of every source', () => {
    expect(
      namesOf([entry(A, 'Fixture\ttitle'), entry(B, '  Other\u0007title \n')]),
    ).toStrictEqual({ [A]: 'Fixture\ttitle', [B]: 'Other\u0007title' });
  });

  it('a later line with no thread_name takes the name away, and one after it names the thread again', () => {
    expect(
      namesOf([entry(A, 'Fixture title'), { id: A, updated_at: 'x' }]),
    ).toStrictEqual({});
    expect(
      namesOf([
        entry(A, 'Fixture title'),
        entry(A, ''),
        entry(A, 'Named again'),
      ]),
    ).toStrictEqual({ [A]: 'Named again' });
  });

  it(`a name is trimmed, and cut to ${DETECTION_ID_MAX_LENGTH} characters`, () => {
    const longest = 'x'.repeat(DETECTION_ID_MAX_LENGTH);
    expect(
      namesOf([
        entry(A, '  \tPadded title \n'),
        entry(B, longest),
        entry(C, `${longest}y`),
        // Cutting at the limit would split the pair: the pair is left out.
        entry('pair', `${'x'.repeat(DETECTION_ID_MAX_LENGTH - 1)}\u{1f600}`),
        entry('inner', 'Two  words'),
      ]),
    ).toStrictEqual({
      [A]: 'Padded title',
      [B]: longest,
      [C]: longest,
      pair: 'x'.repeat(DETECTION_ID_MAX_LENGTH - 1),
      inner: 'Two  words',
    });
  });

  it('a line that is no record with a usable id is skipped; the others count', () => {
    put(
      [
        'not json',
        '{"id": "broken"',
        JSON.stringify([entry(A, 'In a list')]),
        '"a string"',
        '7',
        'null',
        JSON.stringify({ thread_name: 'No id' }),
        JSON.stringify(entry(42, 'A number for an id')),
        JSON.stringify(entry('', 'An empty id')),
        JSON.stringify(entry(null, 'No id at all')),
        JSON.stringify(
          entry('i'.repeat(DETECTION_ID_MAX_LENGTH + 1), 'Too long an id'),
        ),
        '',
        '   ',
        JSON.stringify(entry('i'.repeat(DETECTION_ID_MAX_LENGTH), 'Longest')),
        JSON.stringify({ ...entry(A, 'Fixture title'), more: { than: 1 } }),
        // A line ended the Windows way.
        `${JSON.stringify(entry(B, 'Other title'))}\r`,
      ]
        .map((line) => `${line}\n`)
        .join(''),
    );
    const read = createSessionIndexReader({ file }).read();
    expect(read.problem).toBeNull();
    expect(Object.fromEntries(read.names)).toStrictEqual({
      ['i'.repeat(DETECTION_ID_MAX_LENGTH)]: 'Longest',
      [A]: 'Fixture title',
      [B]: 'Other title',
    });
  });

  it('the end of the index after its last line break is a line still being written: skipped until it is complete', () => {
    const last = JSON.stringify(entry(A, 'Renamed title'));
    put(`${lines([entry(A, 'Fixture title')])}${last}`);
    const reader = createSessionIndexReader({ file });
    expect(Object.fromEntries(reader.read().names)).toStrictEqual({
      [A]: 'Fixture title',
    });
    add('\n');
    expect(reader.read()).toStrictEqual({
      names: new Map([[A, 'Renamed title']]),
      problem: null,
    });
  });

  it('an empty index names nothing', () => {
    put('');
    expect(createSessionIndexReader({ file }).read()).toStrictEqual({
      names: new Map(),
      problem: null,
    });
  });
});

describe('when the index is opened', () => {
  it('not while its size and its modification time are what they were: the same names again', () => {
    put(lines([entry(A, 'Fixture title')]));
    const { fs, calls, opens } = watchedFs();
    const reader = createSessionIndexReader({ file, fs });
    const first = reader.read();
    expect(first).toStrictEqual({
      names: new Map([[A, 'Fixture title']]),
      problem: null,
    });
    const { size } = statSync(file);
    expect(calls).toStrictEqual([
      `stat ${INDEX}`,
      `open ${INDEX} r`,
      `read 0 ${size}`,
      'close',
    ]);

    const second = reader.read();
    const third = reader.read();
    expect(calls.slice(4)).toStrictEqual([`stat ${INDEX}`, `stat ${INDEX}`]);
    expect(opens()).toBe(1);
    expect(second).toStrictEqual({ names: first.names, problem: null });
    expect(second.names).toBe(first.names);
    expect(third.names).toBe(first.names);

    // The same size at the same time: taken as unchanged, whatever it holds.
    put(lines([entry(A, 'Another title')]));
    expect(statSync(file).size).toBe(size);
    expect(reader.read().names).toBe(first.names);
    expect(opens()).toBe(1);
  });

  it('again once its size changed, even at the same modification time; names returned before are not changed', () => {
    put(lines([entry(A, 'Fixture title')]));
    const { fs, opens } = watchedFs();
    const reader = createSessionIndexReader({ file, fs });
    const before = reader.read().names;

    add(lines([entry(A, 'Renamed title'), entry(B, 'Other title')]));
    const after = reader.read();
    expect(opens()).toBe(2);
    expect(after).toStrictEqual({
      names: new Map([
        [A, 'Renamed title'],
        [B, 'Other title'],
      ]),
      problem: null,
    });
    expect(after.names).not.toBe(before);
    expect(Object.fromEntries(before)).toStrictEqual({ [A]: 'Fixture title' });

    // Written anew and smaller, as when a thread was deleted.
    put(lines([entry(B, 'Other title')]));
    expect(Object.fromEntries(reader.read().names)).toStrictEqual({
      [B]: 'Other title',
    });
    expect(opens()).toBe(3);
    expect(Object.fromEntries(after.names)).toStrictEqual({
      [A]: 'Renamed title',
      [B]: 'Other title',
    });
  });

  it('again once its modification time changed, even at the same size', () => {
    put(lines([entry(A, 'Fixture title')]));
    const { fs, opens } = watchedFs();
    const reader = createSessionIndexReader({ file, fs });
    reader.read();
    const { size } = statSync(file);

    // Ten seconds apart: no file system keeps times too coarsely for that.
    put(lines([entry(A, 'Another title')]), T0 + 10 * SECOND);
    expect(statSync(file).size).toBe(size);
    expect(Object.fromEntries(reader.read().names)).toStrictEqual({
      [A]: 'Another title',
    });
    expect(opens()).toBe(2);

    // An older time is another time too.
    put(lines([entry(A, 'Earlier title')]), T0 - 10 * SECOND);
    expect(Object.fromEntries(reader.read().names)).toStrictEqual({
      [A]: 'Earlier title',
    });
    expect(opens()).toBe(3);
  });
});

describe('no index', () => {
  it(`names nothing, with the problem '${INDEX_MISSING}', and opens nothing`, () => {
    const { fs, calls } = watchedFs();
    const reader = createSessionIndexReader({ file, fs });
    expect(reader.read()).toStrictEqual({
      names: new Map(),
      problem: INDEX_MISSING,
    });
    expect(reader.read().problem).toBe(INDEX_MISSING);
    expect(calls).toStrictEqual([`stat ${INDEX}`, `stat ${INDEX}`]);
  });

  it('an index that went away names nothing; back with the size and the time it had, it is read again', () => {
    const content = lines([entry(A, 'Fixture title')]);
    put(content);
    const { fs, opens } = watchedFs();
    const reader = createSessionIndexReader({ file, fs });
    const first = reader.read().names;
    expect(first.size).toBe(1);

    rmSync(file);
    expect(reader.read()).toStrictEqual({
      names: new Map(),
      problem: INDEX_MISSING,
    });
    // What was returned before stays as it was.
    expect(Object.fromEntries(first)).toStrictEqual({ [A]: 'Fixture title' });

    put(content);
    expect(reader.read()).toStrictEqual({
      names: new Map([[A, 'Fixture title']]),
      problem: null,
    });
    expect(opens()).toBe(2);
  });

  it('no index is not an error to keep names through: a failure after it has no names either', () => {
    put(lines([entry(A, 'Fixture title')]));
    let denied = false;
    const reader = createSessionIndexReader({
      file,
      fs: {
        ...nodeFs,
        statSync: (target) => {
          if (denied) {
            throw failure('EACCES');
          }
          return nodeFs.statSync(target);
        },
      },
    });
    expect(reader.read().names.size).toBe(1);
    rmSync(file);
    expect(reader.read().problem).toBe(INDEX_MISSING);
    denied = true;
    expect(reader.read()).toStrictEqual({
      names: new Map(),
      problem: 'EACCES',
    });
  });
});

describe('an index that cannot be read', () => {
  it('its stats cannot be taken: the names read before, with the error code; read again once they can', () => {
    put(lines([entry(A, 'Fixture title')]));
    let denied = false;
    const { fs, opens } = watchedFs({
      statSync: (target) => {
        if (denied) {
          throw failure('EACCES');
        }
        return nodeFs.statSync(target);
      },
    });
    const reader = createSessionIndexReader({ file, fs });
    const before = reader.read().names;
    expect(Object.fromEntries(before)).toStrictEqual({ [A]: 'Fixture title' });

    denied = true;
    add(lines([entry(A, 'Renamed title')]));
    const failed = reader.read();
    expect(failed).toStrictEqual({ names: before, problem: 'EACCES' });
    expect(failed.names).toBe(before);
    expect(reader.read().problem).toBe('EACCES');
    expect(opens()).toBe(1);

    denied = false;
    expect(reader.read()).toStrictEqual({
      names: new Map([[A, 'Renamed title']]),
      problem: null,
    });
    expect(opens()).toBe(2);
  });

  it('it cannot be opened: the names read before, with the error code; opened again at the next read, though it did not change since', () => {
    put(lines([entry(A, 'Fixture title')]));
    let busy = false;
    const { fs, opens } = watchedFs({
      openSync: (target, flags) => {
        if (busy) {
          throw failure('EBUSY');
        }
        return nodeFs.openSync(target, flags);
      },
    });
    const reader = createSessionIndexReader({ file, fs });
    const before = reader.read().names;

    busy = true;
    add(lines([entry(A, 'Renamed title')]));
    const failed = reader.read();
    expect(failed).toStrictEqual({ names: before, problem: 'EBUSY' });
    expect(failed.names).toBe(before);
    expect(reader.read().problem).toBe('EBUSY');
    expect(opens()).toBe(3);

    busy = false;
    expect(reader.read()).toStrictEqual({
      names: new Map([[A, 'Renamed title']]),
      problem: null,
    });
    expect(opens()).toBe(4);
    // Read now: not opened again.
    expect(reader.read().problem).toBeNull();
    expect(opens()).toBe(4);
  });

  it('it went away between its stats and its opening: the names read before, and missing only at the next read', () => {
    put(lines([entry(A, 'Fixture title')]));
    let gone = false;
    const reader = createSessionIndexReader({
      file,
      fs: {
        ...nodeFs,
        openSync: (target, flags) => {
          if (gone) {
            rmSync(target);
            throw failure('ENOENT');
          }
          return nodeFs.openSync(target, flags);
        },
      },
    });
    const before = reader.read().names;
    gone = true;
    add(lines([entry(A, 'Renamed title')]));
    expect(reader.read()).toStrictEqual({ names: before, problem: 'ENOENT' });
    expect(reader.read()).toStrictEqual({
      names: new Map(),
      problem: INDEX_MISSING,
    });
  });

  it('reading fails halfway: the names read before, with the error code, and the index is closed all the same', () => {
    put(lines([entry(A, 'Fixture title')]));
    let failing = false;
    const { fs, calls } = watchedFs({
      readSync: (fd, buffer, offset, length, position) => {
        if (failing) {
          throw failure('EIO');
        }
        return nodeFs.readSync(fd, buffer, offset, length, position);
      },
    });
    const reader = createSessionIndexReader({ file, fs });
    const before = reader.read().names;

    failing = true;
    add(lines([entry(A, 'Renamed title')]));
    calls.length = 0;
    const failed = reader.read();
    expect(failed).toStrictEqual({ names: before, problem: 'EIO' });
    expect(failed.names).toBe(before);
    expect(calls).toStrictEqual([
      `stat ${INDEX}`,
      `open ${INDEX} r`,
      `read 0 ${statSync(file).size}`,
      'close',
    ]);

    failing = false;
    expect(Object.fromEntries(reader.read().names)).toStrictEqual({
      [A]: 'Renamed title',
    });
  });

  it('closing fails: nothing is lost', () => {
    put(lines([entry(A, 'Fixture title')]));
    const reader = createSessionIndexReader({
      file,
      fs: {
        ...nodeFs,
        closeSync: (fd) => {
          nodeFs.closeSync(fd);
          throw failure('EIO');
        },
      },
    });
    expect(reader.read()).toStrictEqual({
      names: new Map([[A, 'Fixture title']]),
      problem: null,
    });
  });

  it('never read before: no names, with the error code', () => {
    put(lines([entry(A, 'Fixture title')]));
    const reader = createSessionIndexReader({
      file,
      fs: {
        ...nodeFs,
        openSync: () => {
          throw failure('EMFILE');
        },
      },
    });
    expect(reader.read()).toStrictEqual({
      names: new Map(),
      problem: 'EMFILE',
    });
  });

  it(`a path that is no regular file: the names read before, with the problem '${INDEX_NOT_A_FILE}', and nothing is opened`, () => {
    put(lines([entry(A, 'Fixture title')]));
    const { fs, opens } = watchedFs();
    const reader = createSessionIndexReader({ file, fs });
    const before = reader.read().names;

    rmSync(file);
    mkdirSync(file);
    const failed = reader.read();
    expect(failed).toStrictEqual({ names: before, problem: INDEX_NOT_A_FILE });
    expect(failed.names).toBe(before);
    expect(opens()).toBe(1);

    rmSync(file, { recursive: true });
    put(lines([entry(A, 'Renamed title')]), T0 + SECOND);
    expect(reader.read()).toStrictEqual({
      names: new Map([[A, 'Renamed title']]),
      problem: null,
    });
  });

  it('whatever the file system throws or answers, read() does not throw, and names the failure by its code or its kind only', () => {
    const message = `cannot read ${file}`;
    const answers: SessionIndexFs['statSync'][] = [
      () => {
        throw new TypeError(message);
      },
      () => {
        throw message;
      },
      () => ({
        size: 1,
        mtimeMs: T0,
        isFile: () => {
          throw new RangeError(message);
        },
        isDirectory: () => false,
      }),
      () => ({
        size: Number.NaN,
        mtimeMs: T0,
        isFile: () => true,
        isDirectory: () => false,
      }),
    ];
    const problems = answers.map((statSync) => {
      const reader = createSessionIndexReader({
        file,
        fs: { ...nodeFs, statSync },
      });
      put(lines([entry(A, 'Fixture title')]));
      const read = reader.read();
      expect(read.names.size).toBe(0);
      return read.problem;
    });
    expect(problems).toStrictEqual([
      'TypeError',
      'string',
      'RangeError',
      'ERR_OUT_OF_RANGE',
    ]);
  });
});

describe('a long index', () => {
  /** A line with no id, `bytes` long with its line break. */
  const filler = (bytes: number) => {
    const empty = `${JSON.stringify({ pad: '' })}\n`;
    return `${JSON.stringify({ pad: 'x'.repeat(bytes - empty.length) })}\n`;
  };
  const before = lines([entry(A, 'Before the end')]);
  const across = lines([entry(B, 'Across the start')]);
  const inside = lines([entry(C, 'In the end')]);

  it(`longer than ${CODEX_NAME_INDEX_MAX_BYTES} bytes: only that much of its end is read, and the line the read starts in is skipped`, () => {
    // The last CODEX_NAME_INDEX_MAX_BYTES start 10 bytes before `across`
    // ends.
    const end = `${filler(CODEX_NAME_INDEX_MAX_BYTES - 10 - inside.length)}${inside}`;
    put(`${before}${across}${end}`);
    const { size } = statSync(file);
    expect(size).toBe(
      before.length + across.length + CODEX_NAME_INDEX_MAX_BYTES - 10,
    );

    const { fs, calls } = watchedFs();
    const read = createSessionIndexReader({ file, fs }).read();
    expect(read).toStrictEqual({
      names: new Map([[C, 'In the end']]),
      problem: null,
    });
    // One byte before those: it tells whether a line starts right there.
    expect(calls).toStrictEqual([
      `stat ${INDEX}`,
      `open ${INDEX} r`,
      `read ${size - CODEX_NAME_INDEX_MAX_BYTES - 1} ${CODEX_NAME_INDEX_MAX_BYTES + 1}`,
      'close',
    ]);
  });

  it('a line that starts right where the read does is kept; the one before it is not read', () => {
    const end = `${inside}${filler(CODEX_NAME_INDEX_MAX_BYTES - inside.length)}`;
    expect(end.length).toBe(CODEX_NAME_INDEX_MAX_BYTES);
    put(`${before}${across}${end}`);
    expect(
      Object.fromEntries(createSessionIndexReader({ file }).read().names),
    ).toStrictEqual({ [C]: 'In the end' });
  });

  it(`of exactly ${CODEX_NAME_INDEX_MAX_BYTES} bytes: read from its start`, () => {
    put(`${before}${filler(CODEX_NAME_INDEX_MAX_BYTES - before.length)}`);
    const { fs, calls } = watchedFs();
    const read = createSessionIndexReader({ file, fs }).read();
    expect(Object.fromEntries(read.names)).toStrictEqual({
      [A]: 'Before the end',
    });
    expect(calls).toContain(`read 0 ${CODEX_NAME_INDEX_MAX_BYTES}`);

    // One byte more, and its first line is no longer all within the end.
    put(`${before}${filler(CODEX_NAME_INDEX_MAX_BYTES - before.length + 1)}`);
    expect(
      Object.fromEntries(createSessionIndexReader({ file }).read().names),
    ).toStrictEqual({});
  });
});

describe('read-only', () => {
  it('takes the stats of the index and opens it to read; the lock beside it and everything else are never touched', () => {
    put(lines([entry(A, 'Fixture title')]));
    for (const other of [
      `${INDEX}.lock`,
      'auth.json',
      'config.toml',
      'history.jsonl',
      'state_5.sqlite',
    ]) {
      writeFileSync(path.join(tmp, other), 'not to be read');
    }
    const untouched = fingerprintFiles(tmp);

    const { fs, calls } = watchedFs();
    const reader = createSessionIndexReader({ file, fs });
    reader.read();
    reader.read();
    expect(fingerprintFiles(tmp)).toStrictEqual(untouched);

    add(lines([entry(B, 'Other title')]), T0 + SECOND);
    reader.read();
    rmSync(file);
    reader.read();

    const paths = new Set(
      calls
        .filter((call) => /^(stat|open) /.test(call))
        .map((call) => call.split(' ')[1]),
    );
    expect([...paths]).toStrictEqual([INDEX]);
    expect(calls.filter((call) => call.startsWith('open '))).toStrictEqual([
      `open ${INDEX} r`,
      `open ${INDEX} r`,
    ]);
  });
});
