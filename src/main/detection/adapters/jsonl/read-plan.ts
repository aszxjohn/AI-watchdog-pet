/**
 * main/detection/adapters/jsonl/read-plan: which parts of a transcript are
 * read now, and whether what is in them is replayed. Pure: no file, clock
 * or log.
 *
 * - A transcript followed already is read from where the last read stopped
 *   to the end; an incomplete last line waits for the next read.
 * - Of one not read yet, what was there at the initial scan is old: it is
 *   replayed from its tail (its last REPLAY_TAIL_BYTES). What was written
 *   since is read after it, live, in the same read (a session resumed long
 *   after its last record; Epic 2 close-out F4). A line begun before the
 *   scan and completed since is live.
 * - One created after the initial scan is live, read from its start;
 *   already longer than REPLAY_TAIL_BYTES, it is replayed from its tail.
 * - One that got smaller is replayed from its tail again. With
 *   `rereadShrunk` (Story 2.7), one first read from its start, and no
 *   longer than REPLAY_TAIL_BYTES now, is instead read again from its
 *   start, not replayed, skipping the lines read before (./line-hashes).
 */
import { REPLAY_TAIL_BYTES } from '../../../../shared/constants';
import { type LineHashes, matchAgain, startHashes } from './line-hashes';
import { type LineCarry, NO_CARRY, tailRead } from './read';

/** Where a transcript's last read stopped. */
export interface ReadPosition {
  /** Where the next read starts. */
  readonly offset: number;
  readonly carry: LineCarry;
  /**
   * With `rereadShrunk`, the lines read from the start; null without it,
   * or when the transcript was first read from its tail.
   */
  readonly hashes: LineHashes | null;
}

/** A part of a transcript, its bytes `from` up to `to`. */
export interface ReadSegment {
  readonly from: number;
  readonly to: number;
  /** The lines completed in it are replayed. */
  readonly replay: boolean;
}

/** One read of a transcript. */
export interface ReadPlan {
  /**
   * What is read: each segment goes on where the one before it stopped,
   * and the last ends at the transcript's end.
   */
  readonly segments: readonly [ReadSegment, ...ReadSegment[]];
  /** Where the first segment starts in a line. */
  readonly carry: LineCarry;
  /** For the lines of all segments together. */
  readonly hashes: LineHashes | null;
  /**
   * The transcript got smaller: it is `reread` from its start or `replayed`
   * from its tail. Null when it did not.
   */
  readonly shrunk: 'reread' | 'replayed' | null;
}

export interface ReadPlanInput {
  /** The transcript's size now. */
  readonly size: number;
  /** Where its last read stopped; undefined when it was not read yet. */
  readonly tracked: ReadPosition | undefined;
  /**
   * For one not read yet: how many of its first bytes are old, there at the
   * initial scan (Infinity: all of them); null when it was created since.
   */
  readonly oldBytes: number | null;
  /** See JsonlLogAdapterOptions. */
  readonly rereadShrunk: boolean;
}

/** How to read a transcript now; null when there is nothing new in it. */
export function planRead({
  size,
  tracked,
  oldBytes,
  rereadShrunk,
}: ReadPlanInput): ReadPlan | null {
  if (tracked !== undefined && size === tracked.offset) {
    return null;
  }
  if (tracked !== undefined && size > tracked.offset) {
    const { offset: from, carry, hashes } = tracked;
    return {
      segments: [{ from, to: size, replay: false }],
      carry,
      hashes,
      shrunk: null,
    };
  }
  if (
    tracked !== undefined &&
    tracked.hashes !== null &&
    size <= REPLAY_TAIL_BYTES
  ) {
    return {
      segments: [{ from: 0, to: size, replay: false }],
      carry: NO_CARRY,
      hashes: matchAgain(tracked.hashes),
      shrunk: 'reread',
    };
  }
  // Not read yet, or got smaller and is read anew: replayed up to `old`.
  const shrunk = tracked === undefined ? null : 'replayed';
  const allOld =
    shrunk !== null ||
    size <= (oldBytes ?? 0) ||
    (oldBytes === null && size > REPLAY_TAIL_BYTES);
  const old = allOld ? size : (oldBytes ?? 0);
  const { from, carry } = tailRead(old, REPLAY_TAIL_BYTES);
  const replayed: ReadSegment = { from, to: old, replay: true };
  const live: ReadSegment = { from: old, to: size, replay: false };
  return {
    segments: allOld ? [replayed] : old === 0 ? [live] : [replayed, live],
    carry,
    hashes: rereadShrunk ? startHashes(from, carry) : null,
    shrunk,
  };
}
