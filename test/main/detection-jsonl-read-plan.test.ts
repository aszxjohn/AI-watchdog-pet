/**
 * planRead (src/main/detection/adapters/jsonl/read-plan): which parts of a
 * transcript not read yet are read, and which of them are replayed, by how
 * much of it was there at the initial scan (Epic 2 close-out F4). Sizes
 * only; no file.
 */
import { describe, expect, it } from 'vitest';
import {
  planRead,
  type ReadSegment,
} from '../../src/main/detection/adapters/jsonl/read-plan';
import { REPLAY_TAIL_BYTES } from '../../src/shared/constants';

const MIB = 1024 * 1024;
const OLD = 5 * MIB;
/**
 * Where the tail of the first 5 MiB is read from: its last
 * REPLAY_TAIL_BYTES, and the byte before them (does a line start there?).
 */
const TAIL = OLD - REPLAY_TAIL_BYTES - 1;

describe('planRead, a transcript not read yet', () => {
  it.each<[string, number, number, ReadSegment[]]>([
    [
      'a little written since: the tail of the old part replayed, the rest live',
      OLD,
      OLD + 100_000,
      [
        { from: TAIL, to: OLD, replay: true },
        { from: OLD, to: OLD + 100_000, replay: false },
      ],
    ],
    [
      'more than a tail written since: all of it is live',
      OLD,
      OLD + REPLAY_TAIL_BYTES + MIB,
      [
        { from: TAIL, to: OLD, replay: true },
        { from: OLD, to: OLD + REPLAY_TAIL_BYTES + MIB, replay: false },
      ],
    ],
    [
      'all of it old: its tail replayed',
      Infinity,
      OLD,
      [{ from: TAIL, to: OLD, replay: true }],
    ],
    [
      'empty at the initial scan: all of it live',
      0,
      OLD,
      [{ from: 0, to: OLD, replay: false }],
    ],
  ])('%s', (_, oldBytes, size, segments) => {
    expect(
      planRead({ size, tracked: undefined, oldBytes, rereadShrunk: false })
        ?.segments,
    ).toStrictEqual(segments);
  });
});
