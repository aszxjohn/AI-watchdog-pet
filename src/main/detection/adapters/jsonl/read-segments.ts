/**
 * main/detection/adapters/jsonl/read-segments: reading the segments
 * ./read-plan names of an open transcript, one after the other, and
 * translating their lines into shared events. A line or a translation state
 * one segment leaves open goes on in the next. A line that is no record, or
 * whose translation throws, is counted as bad and skipped.
 */
import type { DetectionEvent } from '../../../../shared/detection-events';
import type { HealthTracker } from './health';
import { readBefore } from './line-hashes';
import { readRange, splitLines, type TranscriptFs } from './read';
import type { ReadPlan, ReadPosition } from './read-plan';
import { parseRecordLine } from './records';
import type {
  JsonlLogAdapterOptions,
  ReadContext,
  RecordTranslation,
} from './source';
import type { CallSource } from './source-calls';

/** What one read of a transcript gave, and where it stopped. */
export interface SegmentsRead<State> extends ReadPosition {
  readonly state: State;
  readonly events: DetectionEvent[];
  /**
   * Whether the last segment that gave events was replayed (the first one,
   * when none did).
   */
  readonly replay: boolean;
  /** How many complete lines were read. */
  readonly lines: number;
  /** Those of them read before the transcript got smaller: skipped. */
  readonly skipped: number;
}

export interface SegmentReaderHost {
  readonly fs: Pick<TranscriptFs, 'readSync'>;
  readonly health: Pick<HealthTracker, 'badLine' | 'goodRecord'>;
  readonly callSource: CallSource;
}

/**
 * Reads what `plan` says of the transcript open as `fd`, which is in state
 * `start`; `contextOf` gives the context of a replayed or live record.
 */
export type ReadSegments<Where, State> = (
  fd: number,
  plan: ReadPlan,
  start: State,
  contextOf: (replay: boolean) => ReadContext<Where>,
) => SegmentsRead<State>;

export function createSegmentReader<Where extends object, State>(
  { translate }: Pick<JsonlLogAdapterOptions<Where, State>, 'translate'>,
  { fs, health, callSource }: SegmentReaderHost,
): ReadSegments<Where, State> {
  /** What `line` stands for; null (and counted) when it is no record. */
  function translateLine(
    line: string,
    state: State,
    context: ReadContext<Where>,
  ): RecordTranslation<State> | null {
    const record = parseRecordLine(line);
    const translation =
      record === null
        ? null
        : callSource<RecordTranslation<State> | null>(
            'translate',
            () => translate(record, state, context),
            null,
            'counting that line as unreadable',
          );
    if (translation === null) {
      health.badLine();
    } else {
      health.goodRecord();
    }
    return translation;
  }

  return (fd, { segments, carry: startCarry, hashes }, start, contextOf) => {
    const events: DetectionEvent[] = [];
    let state = start;
    let carry = startCarry;
    let offset = segments[0].from;
    let replay = segments[0].replay;
    let lines = 0;
    let skipped = 0;
    for (const segment of segments) {
      const chunk = readRange(fs, fd, segment.from, segment.to);
      const split = splitLines(carry, chunk);
      const context = contextOf(segment.replay);
      const before = events.length;
      for (const line of split.lines) {
        if (hashes !== null && readBefore(hashes, line)) {
          skipped += 1;
          continue;
        }
        const translation = translateLine(line, state, context);
        if (translation !== null) {
          state = translation.state;
          events.push(...translation.events);
        }
      }
      if (events.length > before) {
        replay = segment.replay;
      }
      lines += split.lines.length;
      carry = split.carry;
      offset = segment.from + chunk.length;
      if (offset < segment.to) {
        // The transcript got smaller meanwhile: the next segment is gone.
        break;
      }
    }
    return { state, events, replay, offset, carry, hashes, lines, skipped };
  };
}
