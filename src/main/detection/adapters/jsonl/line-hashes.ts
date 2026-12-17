/**
 * main/detection/adapters/jsonl/line-hashes: telling the lines of a
 * transcript read before from new ones once it got smaller (`rereadShrunk`,
 * Story 2.7: a source whose tool may write a transcript anew, whole). No
 * file, clock or log.
 *
 * The adapter keeps a short hash of each complete line it has read from a
 * transcript's start (of about its first REPLAY_TAIL_BYTES; none for a
 * transcript first read from its tail). When the transcript got smaller and
 * is read again from its start, its lines are matched against those read
 * before, in order, and the ones equal to them are skipped (their events
 * were sent) until the first that differs; it and every line after it are
 * new. The matching ends with that read, unless the transcript was empty
 * then (emptied, to be written anew): then it goes on at the next reads,
 * until a line differs or every line read before has matched.
 */
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { REPLAY_TAIL_BYTES } from '../../../../shared/constants';
import type { LineCarry } from './read';

/**
 * The lines read from a transcript's start, as short hashes. Its arrays
 * belong to that one transcript and grow as it is read.
 */
export interface LineHashes {
  /**
   * The hash of each complete line read from the transcript's start, in
   * order, while `bytes` is within REPLAY_TAIL_BYTES: the lines a
   * transcript no longer than that can share with it.
   */
  readonly read: string[];
  /** The bytes of the lines hashed in `read` (newlines included). */
  bytes: number;
  /**
   * After the transcript got smaller: the hashes of the lines read before
   * that, which the lines read from its start again are matched against
   * (`read.length` of them matched so far); null when not matching.
   */
  before: readonly string[] | null;
}

/** A line's short hash, to compare lines with those read before. */
function lineHash(line: string): string {
  return createHash('sha256').update(line).digest('base64').slice(0, 12);
}

/**
 * The line hashes of a read starting at `from` with `carry`: empty ones for
 * a read from the transcript's start; null for one from its tail (what came
 * before it is not known).
 */
export function startHashes(from: number, carry: LineCarry): LineHashes | null {
  return from === 0 && !carry.skipping
    ? { read: [], bytes: 0, before: null }
    : null;
}

/**
 * The line hashes of a transcript read again from its start, matched
 * against the lines `hashes` holds. Matching already: against the same ones
 * as before, since they were all read.
 */
export function matchAgain(hashes: LineHashes): LineHashes {
  return { read: [], bytes: 0, before: hashes.before ?? hashes.read };
}

/**
 * Whether `line`, the next complete line from the transcript's start, was
 * read before it got smaller (so it is skipped); hashes it, while within
 * REPLAY_TAIL_BYTES. The first line that differs, or comes after every line
 * read before, ends the matching.
 */
export function readBefore(hashes: LineHashes, line: string): boolean {
  if (hashes.bytes > REPLAY_TAIL_BYTES) {
    // Past what a transcript that got smaller can share: new.
    hashes.before = null;
    return false;
  }
  const hash = lineHash(line);
  const index = hashes.read.length;
  hashes.read.push(hash);
  hashes.bytes += Buffer.byteLength(line) + 1;
  if (hashes.before === null) {
    return false;
  }
  if (index < hashes.before.length && hashes.before[index] === hash) {
    return true;
  }
  hashes.before = null;
  return false;
}
