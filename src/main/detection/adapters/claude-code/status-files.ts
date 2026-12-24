/**
 * main/detection/adapters/claude-code/status-files: reads the status files
 * Claude Code keeps, one per running process, in its sessions folder
 * (`~/.claude/sessions/<pid>.json`; Story 2.4, AD-4).
 *
 * Read-only: it lists the folder and opens only regular files named
 * `<digits>.json`, never a `*.key` file beside them, and connects to no
 * socket. Of a file it takes `pid`, `sessionId`, `status`, `waitingFor` and
 * `statusUpdatedAt`, nothing else. Whether a process is still there is
 * asked with signal 0, which sends nothing.
 *
 * The format is not published, so it is read with care:
 *
 * - a file with no `status` is fine: a new session has none until its first
 *   prompt;
 * - a file that cannot be read as expected (not JSON, a pid other than its
 *   name's, no session UUID, a `status` never seen, over
 *   STATUS_FILE_MAX_BYTES) is read once more at once, as it may have been
 *   half written. Failing again, it counts as what it said last, for one
 *   read; then, or with nothing said before, as unreadable;
 * - a file whose process is gone (left behind by a crash) counts as not
 *   there. One that is not there while its process is counts as what it said
 *   last, for one read: it may be being replaced;
 * - a folder that cannot be listed counts as what it held last, for one read.
 *
 * It never throws and logs nothing: the adapter does.
 */
import nodeFs from 'node:fs';
import path from 'node:path';
import { STATUS_FILE_MAX_BYTES } from '../../../../shared/constants';
import { errorCode } from '../../../log/run-log';
import { isObject } from '../jsonl/records';
import { isSessionId } from './paths';

const STATUS_FILE = /^([1-9]\d*)\.json$/;

const STATUS_CODES = ['busy', 'idle', 'waiting'] as const;

export type StatusCode = (typeof STATUS_CODES)[number];

/** What one status file says. */
export interface StatusFile {
  readonly pid: number;
  readonly sessionId: string;
  /** Null until the session's first prompt. */
  readonly status: StatusCode | null;
  /** Why it is `waiting`, in Claude Code's words. */
  readonly waitingFor: string | null;
  /** `statusUpdatedAt`, epoch ms. */
  readonly since: number | null;
}

/** What one read of the folder found. */
export interface StatusRead {
  /** The folder could be listed. */
  readonly available: boolean;
  /** The readable files of the processes that are there. */
  readonly live: readonly StatusFile[];
  /** The processes that are there but whose file cannot be read. */
  readonly unreadablePids: readonly number[];
}

/** A read of a folder that cannot be listed. */
export const NO_STATUS_FILES: StatusRead = Object.freeze({
  available: false,
  live: Object.freeze([]),
  unreadablePids: Object.freeze([]),
});

/** The parts of node:fs used here, all read-only. */
export interface StatusFs {
  readdirSync(
    dir: string,
    options: { withFileTypes: true },
  ): readonly { readonly name: string; isFile(): boolean }[];
  statSync(file: string): { readonly size: number };
  readFileSync(file: string, encoding: 'utf8'): string;
}

export interface StatusFileReaderOptions {
  /** Claude Code's sessions folder: `~/.claude/sessions`. */
  readonly root: string;
  /** The file system (default node:fs). */
  readonly fs?: StatusFs;
  /** Whether process `pid` is there (default: asks the system). */
  readonly isAlive?: (pid: number) => boolean;
}

export interface StatusFileReader {
  /** Reads the folder now. Never throws. */
  read(): StatusRead;
}

/** Whether process `pid` is there; one of another user's is, too. */
export function processIsAlive(pid: number): boolean {
  try {
    // Signal 0 only checks: nothing is sent.
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return errorCode(error) === 'EPERM';
  }
}

function isStatusCode(value: unknown): value is StatusCode {
  return STATUS_CODES.some((code) => code === value);
}

/** What `text`, the file of process `pid`, says; null when unreadable. */
function parseStatusFile(text: string, pid: number): StatusFile | null {
  let record: unknown;
  try {
    record = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(record)) {
    return null;
  }
  const { sessionId, status, waitingFor, statusUpdatedAt } = record;
  if (
    record.pid !== pid ||
    typeof sessionId !== 'string' ||
    !isSessionId(sessionId) ||
    (status !== undefined && !isStatusCode(status))
  ) {
    return null;
  }
  return {
    pid,
    sessionId,
    status: status ?? null,
    waitingFor: typeof waitingFor === 'string' ? waitingFor : null,
    since:
      typeof statusUpdatedAt === 'number' &&
      Number.isSafeInteger(statusUpdatedAt) &&
      statusUpdatedAt >= 0
        ? statusUpdatedAt
        : null,
  };
}

export function createStatusFileReader({
  root,
  fs = nodeFs,
  isAlive = processIsAlive,
}: StatusFileReaderOptions): StatusFileReader {
  /** What each process's file said when it was last readable. */
  let last: ReadonlyMap<number, StatusFile> = new Map();
  /** The read before, when the folder could be listed then. */
  let lastRead: StatusRead | null = null;

  /** What the file says; `unreadable`, or `gone` when it is not there. */
  function readFile(
    file: string,
    pid: number,
  ): StatusFile | 'unreadable' | 'gone' {
    try {
      if (fs.statSync(file).size > STATUS_FILE_MAX_BYTES) {
        return 'unreadable';
      }
      return (
        parseStatusFile(fs.readFileSync(file, 'utf8'), pid) ?? 'unreadable'
      );
    } catch (error) {
      return errorCode(error) === 'ENOENT' ? 'gone' : 'unreadable';
    }
  }

  return {
    read() {
      let names: string[];
      try {
        names = fs
          .readdirSync(root, { withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => entry.name);
      } catch {
        const before = lastRead;
        lastRead = null;
        last = new Map();
        return before === null
          ? NO_STATUS_FILES
          : {
              available: true,
              live: before.live.filter(({ pid }) => isAlive(pid)),
              unreadablePids: before.unreadablePids.filter(isAlive),
            };
      }
      const readable = new Map<number, StatusFile>();
      const live: StatusFile[] = [];
      const unreadablePids: number[] = [];
      for (const name of names) {
        const pid = Number(STATUS_FILE.exec(name)?.[1]);
        if (!Number.isSafeInteger(pid) || !isAlive(pid)) {
          continue;
        }
        const file = path.join(root, name);
        let said = readFile(file, pid);
        if (said === 'unreadable') {
          said = readFile(file, pid);
        }
        if (said === 'gone') {
          continue;
        }
        if (said !== 'unreadable') {
          readable.set(pid, said);
          live.push(said);
          continue;
        }
        if (!last.has(pid)) {
          unreadablePids.push(pid);
        }
      }
      // Unreadable or not there now: what it said last, this once.
      for (const [pid, before] of last) {
        if (!readable.has(pid) && isAlive(pid)) {
          live.push(before);
        }
      }
      last = readable;
      lastRead = { available: true, live, unreadablePids };
      return lastRead;
    },
  };
}
