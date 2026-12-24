/**
 * Putting Claude Code's transcripts and status files together (Story 2.4):
 * what is sent for each, with no file or timer.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { StatusFile } from '../../src/main/detection/adapters/claude-code/status-files';
import {
  createStatusMerge,
  type StatusMerge,
} from '../../src/main/detection/adapters/claude-code/status-merge';
import {
  type AdapterOutput,
  type DetectionEvent,
  detectionEventSchema,
} from '../../src/shared/detection-events';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const KEY_A = `claude-code:${A}` as const;
const KEY_B = `claude-code:${B}` as const;

let now: number;
let merge: StatusMerge;

beforeEach(() => {
  now = 100_000;
  merge = createStatusMerge(() => now);
});

const status = (fields: Partial<StatusFile> = {}): StatusFile => ({
  pid: 11,
  sessionId: A,
  status: 'busy',
  waitingFor: null,
  since: 90_000,
  ...fields,
});

const waiting = (since: number, waitingFor: string | null = null) =>
  status({ status: 'waiting', waitingFor, since });

/** An output as a line: type, id, `B` for session B, and `(exact)`. */
function line(output: AdapterOutput): string {
  if (output.type === 'sync.ready') {
    return output.type;
  }
  // Everything sent fits the shared schema.
  expect(detectionEventSchema.safeParse(output).success).toBe(true);
  return [
    output.type,
    'requestId' in output ? output.requestId : undefined,
    output.sessionKey === KEY_B ? 'B' : undefined,
    output.via === 'registry' ? '(status file)' : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(' ');
}

const files = (...live: StatusFile[]) =>
  merge
    .fromStatusFiles({ available: true, live, unreadablePids: [] })
    .map(line);

const unreadable = (...unreadablePids: number[]) =>
  merge
    .fromStatusFiles({ available: true, live: [], unreadablePids })
    .map(line);

const noFolder = () =>
  merge
    .fromStatusFiles({ available: false, live: [], unreadablePids: [] })
    .map(line);

type Fields = Partial<{
  ts: number;
  replay: true;
  sessionKey: typeof KEY_A | typeof KEY_B;
}>;

const common = (fields: Fields) => ({
  source: 'claude-code' as const,
  sessionKey: KEY_A,
  ts: now,
  via: 'log' as const,
  confidence: 'exact' as const,
  ...fields,
});

const turnStart = (fields: Fields = {}): DetectionEvent => ({
  type: 'turn.start',
  ...common(fields),
});
const turnEnd = (fields: Fields = {}): DetectionEvent => ({
  type: 'turn.end',
  ...common(fields),
});
const title = (fields: Fields = {}): DetectionEvent => ({
  type: 'session.meta',
  displayName: 'a title',
  ...common(fields),
});
const toolStart = (
  toolCallId: string,
  toolName: string,
  fields: Fields = {},
): DetectionEvent => ({
  type: 'tool.start',
  toolCallId,
  toolName,
  ...common(fields),
});
const toolEnd = (toolCallId: string): DetectionEvent => ({
  type: 'tool.end',
  toolCallId,
  ...common({}),
});

const records = (...outputs: AdapterOutput[]) =>
  merge.fromTranscripts(outputs).map(line);

const APPROVAL = 'approval.request status-file (status file)';
const APPROVAL_OVER = 'approval.resolved status-file (status file)';
const QUESTION = 'question.request status-file (status file)';
const QUESTION_OVER = 'question.resolved status-file (status file)';
const END = 'session.end (status file)';

describe('waiting for the user', () => {
  it.each([
    ['AskUserQuestion', QUESTION, QUESTION_OVER],
    ['ExitPlanMode', QUESTION, QUESTION_OVER],
    ['Bash', APPROVAL, APPROVAL_OVER],
    ['Agent', APPROVAL, APPROVAL_OVER],
  ])('with %s open: %s, resolved after', (tool, request, over) => {
    files(status());
    records(turnStart(), toolStart('t1', tool));
    expect(files(waiting(95_000))).toStrictEqual([request]);
    expect(files(waiting(95_000))).toStrictEqual([]);
    expect(files(status({ since: 99_000 }))).toStrictEqual([over]);
    expect(files(status({ since: 99_000 }))).toStrictEqual([]);
  });

  it.each([
    ['input needed', QUESTION],
    ['anything else', APPROVAL],
    [null, APPROVAL],
  ])('with no tool call known, waiting for %s: %s', (waitingFor, request) => {
    files(status());
    records(turnStart());
    expect(files(waiting(95_000, waitingFor))).toStrictEqual([request]);
  });

  it('the tool call comes later and says otherwise: the request is replaced', () => {
    files(status());
    records(turnStart());
    files(waiting(95_000));
    expect(records(toolStart('t1', 'AskUserQuestion'))).toStrictEqual([
      'tool.start',
      APPROVAL_OVER,
      QUESTION,
    ]);
  });

  it.each([
    ['ExitPlanMode', null],
    ['AskUserQuestion', 'input needed'],
  ])(
    '%s answered: no approval before the status is read again',
    (tool, waitingFor) => {
      files(status());
      records(turnStart(), toolStart('q', tool));
      files(waiting(95_000, waitingFor));
      expect(records(toolEnd('q'), toolStart('t1', 'Bash'))).toStrictEqual([
        'tool.end',
        'tool.start',
      ]);
      expect(files(status())).toStrictEqual([QUESTION_OVER]);
    },
  );

  it('an approved tool call ended: no question before the status is read again, whatever it waited for', () => {
    files(status());
    records(turnStart(), toolStart('t1', 'Bash'));
    expect(files(waiting(95_000, 'input needed'))).toStrictEqual([APPROVAL]);
    expect(records(toolEnd('t1'))).toStrictEqual(['tool.end']);
    expect(files(status())).toStrictEqual([APPROVAL_OVER]);
  });

  it('a question tool was answered and it still waits at the next read: an approval', () => {
    files(status());
    records(turnStart(), toolStart('q', 'AskUserQuestion'));
    files(waiting(95_000));
    records(toolEnd('q'), toolStart('t1', 'Bash'));
    expect(files(waiting(99_000))).toStrictEqual([QUESTION_OVER, APPROVAL]);
  });

  it('a turn end dated before the wait, read late, leaves the request open', () => {
    files(status());
    records(turnStart());
    files(waiting(95_000));
    expect(
      records(turnEnd({ ts: 80_000 }), turnStart(), toolStart('t1', 'Bash')),
    ).toStrictEqual(['turn.end', 'turn.start', 'tool.start', APPROVAL]);
  });

  it('a tool call that ended does not count', () => {
    files(status());
    records(turnStart(), toolStart('q', 'AskUserQuestion'), toolEnd('q'));
    records(toolStart('t1', 'Bash'));
    expect(files(waiting(95_000))).toStrictEqual([APPROVAL]);
  });

  it('a question tool dated before the last turn end does not count', () => {
    files(status());
    records(turnStart(), turnEnd({ ts: 80_000 }));
    records(toolStart('q', 'AskUserQuestion', { ts: 70_000 }));
    records(turnStart(), toolStart('t1', 'Bash'));
    expect(files(waiting(95_000))).toStrictEqual([APPROVAL]);
  });

  it('a turn end closes the request; that wait does not open it again, the next one does', () => {
    files(status());
    records(turnStart(), toolStart('t1', 'Bash'));
    files(waiting(95_000));
    expect(records(turnEnd())).toStrictEqual(['turn.end']);
    expect(files(waiting(95_000))).toStrictEqual([]);
    records(turnStart(), toolStart('t2', 'Bash'));
    expect(files(waiting(98_000))).toStrictEqual([APPROVAL]);
  });

  it('a session already waiting when its transcript is read is asked about then', () => {
    expect(files(waiting(95_000))).toStrictEqual([]);
    expect(
      records(
        turnStart({ replay: true }),
        toolStart('t1', 'Bash', { replay: true }),
        { type: 'sync.ready', source: 'claude-code' },
      ),
    ).toStrictEqual(['turn.start', 'tool.start', APPROVAL, 'sync.ready']);
  });

  it('two processes with one session: the one that waits speaks', () => {
    files(status());
    records(turnStart(), toolStart('t1', 'Bash'));
    expect(
      files(waiting(95_000), status({ pid: 22, since: 99_000 })),
    ).toStrictEqual([APPROVAL]);
  });
});

describe('the end of a session', () => {
  it('its process is gone: session.end, once', () => {
    files(status());
    records(turnStart());
    expect(files()).toStrictEqual([END]);
    expect(files()).toStrictEqual([]);
  });

  it('/clear: the process has another session, the old one ends', () => {
    files(status());
    records(turnStart());
    expect(files(status({ sessionId: B }))).toStrictEqual([END]);
    expect(records(turnStart({ sessionKey: KEY_B }))).toStrictEqual([
      'turn.start B',
    ]);
  });

  it('two processes: ends only once both are gone', () => {
    files(status(), status({ pid: 22 }));
    records(turnStart());
    expect(files(status({ pid: 22 }))).toStrictEqual([]);
    expect(files()).toStrictEqual([END]);
  });

  it('a session no transcript was read of sends nothing', () => {
    files(status());
    expect(files(waiting(95_000))).toStrictEqual([]);
    expect(files()).toStrictEqual([]);
  });

  it('a session that never had a status file is not ended', () => {
    files();
    records(turnStart());
    expect(files()).toStrictEqual([]);
    expect(files(status({ sessionId: B }))).toStrictEqual([]);
  });

  it('what is written on the way out does not bring it back; a later turn does', () => {
    files(status());
    records(turnStart());
    files();
    now += 1000;
    expect(records(title())).toStrictEqual([]);
    expect(records(toolStart('t1', 'Bash', { ts: 99_000 }))).toStrictEqual([]);
    expect(records(turnStart(), title())).toStrictEqual([
      'turn.start',
      'session.meta',
    ]);
  });

  it('resumed: any record counts once a process has it again', () => {
    files(status());
    records(turnStart());
    files();
    files(status({ pid: 22 }));
    expect(records(title())).toStrictEqual(['session.meta']);
  });
});

describe('start-up', () => {
  it('a replayed session with no process is held back until a new turn', () => {
    files(status());
    expect(
      records(
        turnStart({ replay: true, ts: 50_000 }),
        turnStart({ replay: true, ts: 50_000, sessionKey: KEY_B }),
        title({ replay: true, ts: 50_000, sessionKey: KEY_B }),
        { type: 'sync.ready', source: 'claude-code' },
      ),
      // The end shows nothing: it tells main/pool the session is known.
    ).toStrictEqual([
      'turn.start',
      'session.end B (status file)',
      'sync.ready',
    ]);
    now += 1000;
    expect(records(title({ sessionKey: KEY_B }))).toStrictEqual([]);
    expect(records(turnStart({ sessionKey: KEY_B }))).toStrictEqual([
      'turn.start B',
    ]);
  });

  it('an old session resumed later: its new turn counts, though read with the old records', () => {
    files();
    now += 60_000;
    expect(
      records(
        turnStart({ replay: true, ts: 50_000 }),
        turnStart({ ts: now - 300 }),
      ),
    ).toStrictEqual(['session.end (status file)', 'turn.start']);
  });

  it.each([
    ['the folder cannot be read', () => noFolder()],
    ['an unreadable file may be its', () => unreadable(11)],
  ])('is not held back when %s', (_, read) => {
    read();
    expect(records(turnStart({ replay: true, ts: 50_000 }))).toStrictEqual([
      'turn.start',
    ]);
  });
});

describe('when it cannot be read', () => {
  it('a file: the session stays, guessed at, its request over; ended once the process is gone', () => {
    files(status());
    records(turnStart(), toolStart('t1', 'Bash'));
    files(waiting(95_000));
    expect(merge.isExact(KEY_A)).toBe(true);
    expect(unreadable(11)).toStrictEqual([APPROVAL_OVER]);
    expect(merge.isExact(KEY_A)).toBe(false);
    expect(files()).toStrictEqual([END]);
  });

  it('readable again: what was guessed about the open tool calls is resolved', () => {
    files(status());
    records(turnStart(), toolStart('t1', 'Bash'));
    unreadable(11);
    expect(files(status())).toStrictEqual([
      'approval.resolved t1 (status file)',
      'question.resolved t1 (status file)',
    ]);
    expect(merge.isExact(KEY_A)).toBe(true);
  });

  it('the folder: no session ends while it is away; one gone meanwhile ends when it is back', () => {
    files(status());
    records(turnStart());
    expect(noFolder()).toStrictEqual([]);
    expect(merge.isExact(KEY_A)).toBe(false);
    expect(files()).toStrictEqual([END]);
  });

  it('no status: exact until a tool runs, then lacking, exact again with one', () => {
    files(status({ status: null }));
    records(
      turnStart({ replay: true }),
      toolStart('old', 'Bash', { replay: true }),
    );
    files(status({ status: null }));
    expect([merge.isExact(KEY_A), merge.lacksStatus()]).toStrictEqual([
      true,
      false,
    ]);
    records(turnStart(), toolStart('t1', 'Bash'));
    merge.takeExactnessChanged();
    files(status({ status: null }));
    expect([merge.isExact(KEY_A), merge.lacksStatus()]).toStrictEqual([
      false,
      true,
    ]);
    expect(files(status())).toContain('approval.resolved t1 (status file)');
    expect([merge.isExact(KEY_A), merge.lacksStatus()]).toStrictEqual([
      true,
      false,
    ]);
    expect(merge.takeExactnessChanged()).toBe(true);
  });

  it('another process takes the session over within one read: no status is expected of it yet', () => {
    files(status());
    records(turnStart(), toolStart('t1', 'Bash'), toolEnd('t1'));
    files(status({ pid: 22, status: null }));
    expect([merge.isExact(KEY_A), merge.lacksStatus()]).toStrictEqual([
      true,
      false,
    ]);
  });

  it('tells once that a session became exact, or is not any more', () => {
    files(status());
    expect(merge.takeExactnessChanged()).toBe(true);
    files(status());
    expect(merge.takeExactnessChanged()).toBe(false);
    unreadable(11);
    expect(merge.takeExactnessChanged()).toBe(true);
  });
});
