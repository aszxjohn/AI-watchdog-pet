/**
 * The display names of the Codex CLI adapter's sessions (Story 2.5): what a
 * read of the rollouts is passed on as, and what a look at the name index
 * sends, by how long ago each session's last record was. Every expected
 * event is written out in full; the ids and the names are made up.
 */
import { describe, expect, it } from 'vitest';
import {
  createNameMerge,
  type NameMerge,
} from '../../src/main/detection/adapters/codex/names';
import { CODEX_NAME_UPDATE_MARGIN_MS } from '../../src/shared/constants';
import {
  type AdapterOutput,
  type DetectionEvent,
  detectionEventSchema,
  type SessionKey,
} from '../../src/shared/detection-events';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'aaaaaaaa-0000-4000-8000-000000000002';
const KEY_A: SessionKey = `codex:${A}`;
const KEY_B: SessionKey = `codex:${B}`;
/** The working folder's name, as a rollout gives it. */
const FOLDER = 'fixture-project';
const NOW = Date.parse('2026-03-01T10:00:00.000Z');
/** Not the default expiry: the one poll() is handed is the one that counts. */
const EXPIRE = 30 * MINUTE;
const MARGIN = CODEX_NAME_UPDATE_MARGIN_MS;

const NO_NAMES: ReadonlyMap<string, string> = new Map();
/** The index once thread A was named. */
const NAMED: ReadonlyMap<string, string> = new Map([[A, 'Fixture title']]);

/** How an event differs from one of session A read live at NOW. */
interface How {
  readonly key?: SessionKey;
  readonly ts?: number;
  readonly replay?: boolean;
}

/** The fields every event carries. */
function common({ key = KEY_A, ts = NOW, replay = false }: How = {}) {
  return {
    source: 'codex' as const,
    sessionKey: key,
    ts,
    via: 'log' as const,
    confidence: 'exact' as const,
    ...(replay ? { replay: true as const } : {}),
  };
}

const started = (how?: How): DetectionEvent => ({
  type: 'session.start',
  ...common(how),
});
const named = (displayName: string, how?: How): DetectionEvent => ({
  type: 'session.meta',
  ...common(how),
  displayName,
});
const activity = (how?: How): DetectionEvent => ({
  type: 'activity',
  ...common(how),
});
const READY: AdapterOutput = { type: 'sync.ready', source: 'codex' };

/** Replayed, written `agoMs` before NOW. */
const replayed = (agoMs: number, key = KEY_A): How => ({
  key,
  ts: NOW - agoMs,
  replay: true,
});

/**
 * A merge that has seen session A start at NOW, named after its folder: the
 * index (`index`) was looked at just before.
 */
function seen(index = NO_NAMES): NameMerge {
  const names = createNameMerge();
  names.poll(index, NOW, EXPIRE);
  names.fromRollouts([started(), named(FOLDER)], NOW);
  return names;
}

describe('fromRollouts', () => {
  it("a session.meta is passed on with the index's name for its thread; everything else is passed on as it is", () => {
    const names = createNameMerge();
    expect(names.poll(NAMED, NOW, EXPIRE)).toStrictEqual([]);
    const outputs: AdapterOutput[] = [
      started(),
      named(FOLDER),
      activity(),
      READY,
      started({ key: KEY_B }),
      named('other-project', { key: KEY_B }),
      named(FOLDER),
    ];
    const sent = names.fromRollouts(outputs, NOW);
    expect(sent).toStrictEqual([
      started(),
      named('Fixture title'),
      activity(),
      READY,
      started({ key: KEY_B }),
      named('other-project', { key: KEY_B }),
      named('Fixture title'),
    ]);
    // What did not change is the very output it was handed.
    for (const at of [0, 2, 3, 4, 5]) {
      expect(sent[at]).toBe(outputs[at]);
    }
    for (const output of sent) {
      if (output.type !== 'sync.ready') {
        expect(detectionEventSchema.safeParse(output).success).toBe(true);
      }
    }
  });

  it('a replayed session.meta keeps its own ts and stays replayed', () => {
    const names = createNameMerge();
    names.poll(NAMED, NOW, EXPIRE);
    expect(
      names.fromRollouts(
        [started(replayed(MINUTE)), named(FOLDER, replayed(MINUTE))],
        NOW,
      ),
    ).toStrictEqual([
      {
        type: 'session.start',
        source: 'codex',
        sessionKey: KEY_A,
        ts: NOW - MINUTE,
        via: 'log',
        confidence: 'exact',
        replay: true,
      },
      {
        type: 'session.meta',
        source: 'codex',
        sessionKey: KEY_A,
        ts: NOW - MINUTE,
        via: 'log',
        confidence: 'exact',
        replay: true,
        displayName: 'Fixture title',
      },
    ]);
  });

  it('neither the outputs nor an output in them is changed', () => {
    const names = createNameMerge();
    names.poll(NAMED, NOW, EXPIRE);
    const outputs: readonly AdapterOutput[] = Object.freeze(
      [started(), named(FOLDER), activity(), READY].map((output) =>
        Object.freeze(output),
      ),
    );
    const sent = names.fromRollouts(outputs, NOW);
    expect(sent).not.toBe(outputs);
    expect(sent[1]).not.toBe(outputs[1]);
    expect(outputs).toStrictEqual([
      started(),
      named(FOLDER),
      activity(),
      READY,
    ]);
  });

  it("the index is the last poll()'s: none before the first, and a name taken away is gone", () => {
    const names = createNameMerge();
    const meta = named(FOLDER);
    // Before any poll(): the folder's name, the output itself.
    expect(names.fromRollouts([started(), meta], NOW)[1]).toBe(meta);

    names.poll(NAMED, NOW, EXPIRE);
    expect(names.fromRollouts([meta], NOW)).toStrictEqual([
      named('Fixture title'),
    ]);

    names.poll(new Map([[A, 'Second title']]), NOW, EXPIRE);
    expect(names.fromRollouts([meta], NOW)).toStrictEqual([
      named('Second title'),
    ]);

    names.poll(new Map([[B, 'Another thread']]), NOW, EXPIRE);
    expect(names.fromRollouts([meta], NOW)[0]).toBe(meta);
  });

  it("the thread's id is the session key after its first colon", () => {
    const id = 'thread:with:colons';
    const key: SessionKey = `codex:${id}`;
    const names = createNameMerge();
    names.poll(
      new Map([
        [id, 'Fixture title'],
        ['with:colons', 'Not this one'],
        ['thread', 'Nor this one'],
      ]),
      NOW,
      EXPIRE,
    );
    expect(names.fromRollouts([named(FOLDER, { key })], NOW)).toStrictEqual([
      named('Fixture title', { key }),
    ]);
  });

  it('nothing in, nothing out; sync.ready alone is no session', () => {
    const names = createNameMerge();
    expect(names.fromRollouts([], NOW)).toStrictEqual([]);
    const sent = names.fromRollouts([READY], NOW);
    expect(sent).toStrictEqual([{ type: 'sync.ready', source: 'codex' }]);
    expect(sent[0]).toBe(READY);
    expect(names.poll(NAMED, NOW + SECOND, EXPIRE)).toStrictEqual([]);
  });
});

describe('poll', () => {
  it('a session named in the index since gets one session.meta with that name, dated now; not again while the name stays', () => {
    const names = seen();
    expect(names.poll(NO_NAMES, NOW + 2 * SECOND, EXPIRE)).toStrictEqual([]);

    const events = names.poll(NAMED, NOW + 4 * SECOND, EXPIRE);
    expect(events).toStrictEqual([
      {
        type: 'session.meta',
        source: 'codex',
        sessionKey: KEY_A,
        ts: NOW + 4 * SECOND,
        via: 'log',
        confidence: 'exact',
        displayName: 'Fixture title',
      },
    ]);
    expect(detectionEventSchema.safeParse(events[0]).success).toBe(true);

    expect(names.poll(NAMED, NOW + 6 * SECOND, EXPIRE)).toStrictEqual([]);
    // The same names in another Map (the index was read again): no repeat.
    expect(names.poll(new Map(NAMED), NOW + 8 * SECOND, EXPIRE)).toStrictEqual(
      [],
    );

    expect(
      names.poll(new Map([[A, 'Second title']]), NOW + 10 * SECOND, EXPIRE),
    ).toStrictEqual([named('Second title', { ts: NOW + 10 * SECOND })]);
  });

  it("a name taken away from the index leaves the session its folder's name", () => {
    const names = seen(NAMED);
    expect(names.poll(NAMED, NOW + 2 * SECOND, EXPIRE)).toStrictEqual([]);
    expect(names.poll(NO_NAMES, NOW + 4 * SECOND, EXPIRE)).toStrictEqual([
      named(FOLDER, { ts: NOW + 4 * SECOND }),
    ]);
    expect(names.poll(NO_NAMES, NOW + 6 * SECOND, EXPIRE)).toStrictEqual([]);
    // Named again, with the name it had before.
    expect(names.poll(NAMED, NOW + 8 * SECOND, EXPIRE)).toStrictEqual([
      named('Fixture title', { ts: NOW + 8 * SECOND }),
    ]);
  });

  it("the name a rollout's session.meta was passed on with counts as sent", () => {
    const names = createNameMerge();
    names.poll(NAMED, NOW, EXPIRE);
    names.fromRollouts([started(), named(FOLDER)], NOW);
    expect(names.poll(NAMED, NOW + 2 * SECOND, EXPIRE)).toStrictEqual([]);

    // A later read of the rollout carries the folder's name again, passed on
    // with the index's: still nothing to send.
    names.fromRollouts([activity(), named(FOLDER)], NOW + 3 * SECOND);
    expect(names.poll(NAMED, NOW + 4 * SECOND, EXPIRE)).toStrictEqual([]);
  });

  it('a session whose rollout gave no folder name: nothing without a name in the index, its name once it has one, nothing when that is taken away', () => {
    const names = createNameMerge();
    names.fromRollouts([started(), activity()], NOW);
    expect(names.poll(NO_NAMES, NOW + 2 * SECOND, EXPIRE)).toStrictEqual([]);
    expect(names.poll(NAMED, NOW + 4 * SECOND, EXPIRE)).toStrictEqual([
      named('Fixture title', { ts: NOW + 4 * SECOND }),
    ]);
    // No name to go back to.
    expect(names.poll(NO_NAMES, NOW + 6 * SECOND, EXPIRE)).toStrictEqual([]);
    expect(
      names.poll(new Map([[A, 'Second title']]), NOW + 8 * SECOND, EXPIRE),
    ).toStrictEqual([named('Second title', { ts: NOW + 8 * SECOND })]);
  });

  it('only the sessions whose name changed get one, in the order they were first seen; a thread with no session gets none', () => {
    const names = createNameMerge();
    names.fromRollouts(
      [
        started({ key: KEY_B }),
        named('other-project', { key: KEY_B }),
        started(),
        named(FOLDER),
      ],
      NOW,
    );
    const unknown = 'aaaaaaaa-0000-4000-8000-000000000009';
    expect(
      names.poll(
        new Map([
          [A, 'Fixture title'],
          [unknown, 'No session of this thread'],
        ]),
        NOW + 2 * SECOND,
        EXPIRE,
      ),
    ).toStrictEqual([named('Fixture title', { ts: NOW + 2 * SECOND })]);
    expect(
      names.poll(
        new Map([
          [A, 'Second title'],
          [B, 'Other title'],
        ]),
        NOW + 4 * SECOND,
        EXPIRE,
      ),
    ).toStrictEqual([
      named('Other title', { key: KEY_B, ts: NOW + 4 * SECOND }),
      named('Second title', { ts: NOW + 4 * SECOND }),
    ]);
  });

  it('no session, nothing to send', () => {
    expect(createNameMerge().poll(NAMED, NOW, EXPIRE)).toStrictEqual([]);
  });
});

describe('how long ago the last record was', () => {
  it(`a name is sent until ${MARGIN} ms before the session expires, and no longer from then on`, () => {
    const early = seen();
    expect(early.poll(NAMED, NOW + EXPIRE - MARGIN - 1, EXPIRE)).toStrictEqual([
      named('Fixture title', { ts: NOW + EXPIRE - MARGIN - 1 }),
    ]);

    const late = seen();
    expect(late.poll(NAMED, NOW + EXPIRE - MARGIN, EXPIRE)).toStrictEqual([]);
    expect(late.poll(NAMED, NOW + EXPIRE - 1, EXPIRE)).toStrictEqual([]);
  });

  it('the expiry is the one poll() is handed', () => {
    const names = seen();
    // Too close to expiring in 30 minutes; in good time for 2 hours.
    expect(names.poll(NAMED, NOW + EXPIRE - MARGIN, EXPIRE)).toStrictEqual([]);
    expect(names.poll(NAMED, NOW + EXPIRE - MARGIN, 2 * HOUR)).toStrictEqual([
      named('Fixture title', { ts: NOW + EXPIRE - MARGIN }),
    ]);
  });

  it('a session too close to expiring gets the name with its next record, or at the look after it', () => {
    const withMeta = seen();
    const at = NOW + EXPIRE - MARGIN;
    expect(withMeta.poll(NAMED, at, EXPIRE)).toStrictEqual([]);
    // Its rollout is read again: the name goes out with that read.
    expect(
      withMeta.fromRollouts(
        [activity({ ts: at }), named(FOLDER, { ts: at })],
        at,
      ),
    ).toStrictEqual([activity({ ts: at }), named('Fixture title', { ts: at })]);
    expect(withMeta.poll(NAMED, at + SECOND, EXPIRE)).toStrictEqual([]);

    const withoutMeta = seen();
    expect(withoutMeta.poll(NAMED, at, EXPIRE)).toStrictEqual([]);
    withoutMeta.fromRollouts([activity({ ts: at })], at);
    expect(withoutMeta.poll(NAMED, at + SECOND, EXPIRE)).toStrictEqual([
      named('Fixture title', { ts: at + SECOND }),
    ]);
  });

  it('a session is forgotten once its last record is as old as the expiry: its folder name with it', () => {
    // Named by the index; the name is then taken away, too late to be sent.
    const kept = seen(NAMED);
    expect(kept.poll(NO_NAMES, NOW + EXPIRE - 1, EXPIRE)).toStrictEqual([]);
    // Still known: a record later (no session.meta with it), the look after
    // it sends the folder's name, which only the first read gave.
    kept.fromRollouts([activity()], NOW + EXPIRE);
    expect(kept.poll(NO_NAMES, NOW + EXPIRE + SECOND, EXPIRE)).toStrictEqual([
      named(FOLDER, { ts: NOW + EXPIRE + SECOND }),
    ]);

    const forgotten = seen(NAMED);
    expect(forgotten.poll(NO_NAMES, NOW + EXPIRE, EXPIRE)).toStrictEqual([]);
    forgotten.fromRollouts([activity()], NOW + EXPIRE);
    // Seen as new, with no folder name: nothing to go back to.
    expect(
      forgotten.poll(NO_NAMES, NOW + EXPIRE + SECOND, EXPIRE),
    ).toStrictEqual([]);
  });

  it('a forgotten session that has a record again is seen anew', () => {
    const names = seen();
    expect(names.poll(NAMED, NOW + EXPIRE, EXPIRE)).toStrictEqual([]);

    const again = NOW + EXPIRE + MINUTE;
    expect(
      names.fromRollouts(
        [started({ ts: again }), named(FOLDER, { ts: again })],
        again,
      ),
    ).toStrictEqual([
      started({ ts: again }),
      named('Fixture title', { ts: again }),
    ]);
    expect(names.poll(NAMED, again + SECOND, EXPIRE)).toStrictEqual([]);
    expect(
      names.poll(new Map([[A, 'Second title']]), again + 2 * SECOND, EXPIRE),
    ).toStrictEqual([named('Second title', { ts: again + 2 * SECOND })]);
    // And it lasts from that record on, not from its first one.
    expect(
      names.poll(NO_NAMES, again + EXPIRE - MARGIN - 1, EXPIRE),
    ).toStrictEqual([named(FOLDER, { ts: again + EXPIRE - MARGIN - 1 })]);
  });

  it('a live record counts from when it is handed in, whatever its ts says', () => {
    const names = createNameMerge();
    const stale = { ts: NOW - 25 * MINUTE };
    names.fromRollouts([started(stale), named(FOLDER, stale)], NOW);
    // By its ts it would be 35 minutes old, and forgotten.
    expect(names.poll(NAMED, NOW + 10 * MINUTE, EXPIRE)).toStrictEqual([
      named('Fixture title', { ts: NOW + 10 * MINUTE }),
    ]);
  });

  it('a replayed record counts from its own ts, not from when it is handed in', () => {
    /** Session A replayed at NOW, its one record written 20 minutes before. */
    const replay = (index = NO_NAMES): NameMerge => {
      const names = createNameMerge();
      names.poll(index, NOW, EXPIRE);
      names.fromRollouts(
        [started(replayed(20 * MINUTE)), named(FOLDER, replayed(20 * MINUTE))],
        NOW,
      );
      return names;
    };
    // In good time until 29 minutes after the record: 9 minutes after NOW.
    expect(replay().poll(NAMED, NOW + 9 * MINUTE - 1, EXPIRE)).toStrictEqual([
      named('Fixture title', { ts: NOW + 9 * MINUTE - 1 }),
    ]);
    expect(replay().poll(NAMED, NOW + 9 * MINUTE, EXPIRE)).toStrictEqual([]);

    // Forgotten 30 minutes after the record: 10 minutes after NOW. Named
    // by the index at first, so that its folder's name is one to send.
    const kept = replay(NAMED);
    expect(kept.poll(NO_NAMES, NOW + 10 * MINUTE - 1, EXPIRE)).toStrictEqual(
      [],
    );
    kept.fromRollouts([activity()], NOW + 10 * MINUTE);
    expect(kept.poll(NO_NAMES, NOW + 11 * MINUTE, EXPIRE)).toStrictEqual([
      named(FOLDER, { ts: NOW + 11 * MINUTE }),
    ]);

    const forgotten = replay(NAMED);
    expect(forgotten.poll(NO_NAMES, NOW + 10 * MINUTE, EXPIRE)).toStrictEqual(
      [],
    );
    forgotten.fromRollouts([activity()], NOW + 10 * MINUTE);
    expect(forgotten.poll(NO_NAMES, NOW + 11 * MINUTE, EXPIRE)).toStrictEqual(
      [],
    );
  });

  it('a replayed record dated after now counts from now', () => {
    const replay = (): NameMerge => {
      const names = createNameMerge();
      const ahead: How = { ts: NOW + HOUR, replay: true };
      names.fromRollouts([started(ahead), named(FOLDER, ahead)], NOW);
      return names;
    };
    expect(
      replay().poll(NAMED, NOW + EXPIRE - MARGIN - 1, EXPIRE),
    ).toStrictEqual([
      named('Fixture title', { ts: NOW + EXPIRE - MARGIN - 1 }),
    ]);
    expect(replay().poll(NAMED, NOW + EXPIRE - MARGIN, EXPIRE)).toStrictEqual(
      [],
    );
  });

  it('the last record is the latest one: an older record replayed after it moves nothing back', () => {
    const names = seen();
    names.fromRollouts([activity(replayed(25 * MINUTE))], NOW + SECOND);
    // By the replayed record it would be 35 minutes old, and forgotten.
    expect(names.poll(NAMED, NOW + 10 * MINUTE, EXPIRE)).toStrictEqual([
      named('Fixture title', { ts: NOW + 10 * MINUTE }),
    ]);
  });

  it('each session by its own last record', () => {
    const names = createNameMerge();
    names.fromRollouts(
      [
        started(replayed(28 * MINUTE)),
        named(FOLDER, replayed(28 * MINUTE)),
        started(replayed(5 * MINUTE, KEY_B)),
        named('other-project', replayed(5 * MINUTE, KEY_B)),
      ],
      NOW,
    );
    const both = new Map([
      [A, 'Fixture title'],
      [B, 'Other title'],
    ]);
    // A's last record is 29 minutes old, B's 6.
    expect(names.poll(both, NOW + MINUTE, EXPIRE)).toStrictEqual([
      named('Other title', { key: KEY_B, ts: NOW + MINUTE }),
    ]);
  });
});
