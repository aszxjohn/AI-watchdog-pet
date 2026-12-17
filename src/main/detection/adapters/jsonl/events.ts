/**
 * main/detection/adapters/jsonl/events: what every event translated from a
 * transcript's record carries, whatever the source (shared since the Epic 2
 * cleanup, B7). Pure.
 */
import type { SessionKey } from '../../../../shared/detection-events';
import type { SourceCode } from '../../../../shared/sources';

/**
 * The fields every event of a record carries: read from a log, so exact,
 * dated `ts`, and `replay: true` when the record is replayed.
 */
export function commonFields(
  source: SourceCode,
  sessionKey: SessionKey,
  replay: boolean,
  ts: number,
) {
  const fields = {
    source,
    sessionKey,
    ts,
    via: 'log',
    confidence: 'exact',
  } as const;
  return replay ? { ...fields, replay: true as const } : fields;
}

export type CommonFields = ReturnType<typeof commonFields>;
