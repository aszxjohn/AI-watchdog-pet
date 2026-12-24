/**
 * Reading Claude Code's status files (Story 2.4) from a temporary folder
 * with a fake process check. Nothing here touches the real ~/.claude.
 */
import nodeFs, {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createStatusFileReader,
  NO_STATUS_FILES,
  processIsAlive,
  type StatusFs,
} from '../../src/main/detection/adapters/claude-code/status-files';
import { STATUS_FILE_MAX_BYTES } from '../../src/shared/constants';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';

let root: string;
let alive: Set<number>;

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'awp-status-files-'));
  alive = new Set([11, 22, 33]);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const reader = (fs?: StatusFs) =>
  createStatusFileReader({ root, fs, isAlive: (pid) => alive.has(pid) });

/** A status file as Claude Code writes it, with fields that are not read. */
const file = (pid: number, fields: Record<string, unknown> = {}) => ({
  pid,
  sessionId: A,
  cwd: '/work/project',
  messagingSocketPath: '/tmp/socket',
  name: 'a name',
  status: 'busy',
  statusUpdatedAt: 1000,
  ...fields,
});

function put(name: string, content: unknown): void {
  writeFileSync(
    path.join(root, name),
    typeof content === 'string' ? content : JSON.stringify(content),
  );
}

const BUSY = {
  pid: 11,
  sessionId: A,
  status: 'busy',
  waitingFor: null,
  since: 1000,
};

describe('what is read', () => {
  it('takes only the fields it needs', () => {
    put('11.json', file(11));
    expect(reader().read()).toStrictEqual({
      available: true,
      live: [BUSY],
      unreadablePids: [],
    });
  });

  it('reads what a waiting session waits for', () => {
    put('11.json', file(11, { status: 'waiting', waitingFor: 'input needed' }));
    expect(reader().read().live).toStrictEqual([
      { ...BUSY, status: 'waiting', waitingFor: 'input needed' },
    ]);
  });

  it('accepts a new session, which has no status yet', () => {
    put('11.json', { pid: 11, sessionId: A });
    expect(reader().read()).toStrictEqual({
      available: true,
      live: [{ ...BUSY, status: null, since: null }],
      unreadablePids: [],
    });
  });

  it('opens only <digits>.json files, and changes nothing', () => {
    put('11.json', file(11));
    put('11.abc.key', 'secret');
    put('22.key', 'secret');
    put('0.json', file(0));
    put('x33.json', file(33));
    mkdirSync(path.join(root, '33.json'));
    const opened: string[] = [];
    const listing = () =>
      readdirSync(root).map((name) => {
        const { size, mtimeMs } = statSync(path.join(root, name));
        return `${name} ${size} ${mtimeMs}`;
      });
    const before = listing();
    const read = reader({
      readdirSync: nodeFs.readdirSync,
      statSync: nodeFs.statSync,
      readFileSync: (name, encoding) => {
        opened.push(path.basename(name));
        return nodeFs.readFileSync(name, encoding);
      },
    }).read();
    expect(read.live).toStrictEqual([BUSY]);
    expect(read.unreadablePids).toStrictEqual([]);
    expect(opened).toStrictEqual(['11.json']);
    expect(listing()).toStrictEqual(before);
  });
});

describe('processes', () => {
  it('leaves out the file of a process that is gone', () => {
    put('11.json', file(11));
    put('22.json', file(22));
    alive.delete(11);
    expect(
      reader()
        .read()
        .live.map(({ pid }) => pid),
    ).toStrictEqual([22]);
  });

  it('asks the system by default: this process is there', () => {
    expect(processIsAlive(process.pid)).toBe(true);
  });

  it('one of another user, which may not be signalled, is there', () => {
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => {
      throw Object.assign(new Error('not permitted'), { code: 'EPERM' });
    });
    try {
      expect(processIsAlive(4242)).toBe(true);
      expect(kill).toHaveBeenCalledWith(4242, 0);
    } finally {
      kill.mockRestore();
    }
  });

  it('a pid past any the system gives is not there', () => {
    expect(processIsAlive(2 ** 30)).toBe(false);
  });
});

describe('what cannot be read', () => {
  it('a folder that cannot be listed counts as before for one read, processes that are gone left out', () => {
    put('11.json', file(11));
    put('22.json', file(22));
    const files = reader();
    files.read();
    rmSync(root, { recursive: true });
    alive.delete(22);
    expect(files.read()).toStrictEqual({
      available: true,
      live: [BUSY],
      unreadablePids: [],
    });
    expect(files.read()).toStrictEqual(NO_STATUS_FILES);
  });

  it('a file that is not there while its process is counts as before for one read', () => {
    put('11.json', file(11));
    const files = reader();
    files.read();
    rmSync(path.join(root, '11.json'));
    expect(files.read().live).toStrictEqual([BUSY]);
    expect(files.read().live).toStrictEqual([]);
  });

  it('a folder that is not there is not available', () => {
    const files = reader();
    rmSync(root, { recursive: true });
    expect(files.read()).toStrictEqual(NO_STATUS_FILES);
  });

  it.each([
    ['not JSON', '{"pid": 11, "sess'],
    ['not an object', '[]'],
    ['another pid', file(12)],
    ['no session id', file(11, { sessionId: undefined })],
    ['a session id that is no UUID', file(11, { sessionId: 'abc' })],
    ['a status never seen', file(11, { status: 'paused' })],
    ['too large', file(11, { name: 'x'.repeat(STATUS_FILE_MAX_BYTES) })],
  ])('%s: unreadable at once when it was never readable', (_, content) => {
    put('11.json', content);
    expect(reader().read()).toStrictEqual({
      available: true,
      live: [],
      unreadablePids: [11],
    });
  });

  it('counts as what it said last for one read, then as unreadable; readable again after', () => {
    const files = reader();
    put('11.json', file(11));
    files.read();
    put('11.json', '{');
    expect(files.read()).toMatchObject({ live: [BUSY], unreadablePids: [] });
    expect(files.read()).toMatchObject({ live: [], unreadablePids: [11] });
    put('11.json', file(11));
    expect(files.read()).toMatchObject({ live: [BUSY], unreadablePids: [] });
  });

  it('a half-written file is read once more at once', () => {
    put('11.json', file(11));
    let reads = 0;
    const read = reader({
      readdirSync: nodeFs.readdirSync,
      statSync: nodeFs.statSync,
      readFileSync: (name, encoding) => {
        reads += 1;
        return reads === 1 ? '{"pid"' : nodeFs.readFileSync(name, encoding);
      },
    }).read();
    expect(read).toMatchObject({ live: [BUSY], unreadablePids: [] });
  });

  it('a file that went away since the folder was listed is not there', () => {
    put('11.json', file(11));
    const read = reader({
      readdirSync: nodeFs.readdirSync,
      statSync: nodeFs.statSync,
      readFileSync: () => {
        throw Object.assign(new Error('gone'), { code: 'ENOENT' });
      },
    }).read();
    expect(read).toStrictEqual({
      available: true,
      live: [],
      unreadablePids: [],
    });
  });
});
