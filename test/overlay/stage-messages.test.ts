/**
 * pack-host's stage messages (Story 3.6): what one pack is sent at each
 * tick, from what it was sent before (composeTick), with each actor's
 * `motion` for a pack declaring API 1.1 (Story 4.1), `held` and the `grab`
 * events in it (Story 4.4), and the `proximity` (Story 4.5), `hit`
 * (Story 4.6) and `state-broadcast` (Story 4.10) events. Every message is
 * also checked against the pack API's stageMessageSchema and for what a
 * pack must never see.
 */
import { describe, expect, it } from 'vitest';
import { FRAME_EVENTS_MAX } from '../../src/shared/constants';
import {
  composeTick,
  newPackStageState,
  type PackStageState,
  type PackTickInput,
} from '../../src/overlay/pack-host/stage-messages';
import {
  type ActorMotion,
  type FrameEvent,
  manifestSchema,
  type PackCharacter,
  type StageMessage,
  stageMessageSchema,
} from '../../src/shared/pack-api';
import type { StageActor } from '../../src/shared/pool';
import type {
  StageCharacter,
  StageCharacters,
} from '../../src/shared/stage-view';
import { contractManifest } from '../helpers/awpet';

const PACK = 'contract-pack';
const OTHER = 'other-pack';
const MANIFEST = manifestSchema.parse(contractManifest());

function character(characterId: string): PackCharacter | undefined {
  return MANIFEST.characters.find((each) => each.id === characterId);
}

const FIXED: StageCharacter['fixed'] = {
  scale: 1,
  inPool: true,
  badges: true,
  wander: {
    enabled: true,
    activity: 'medium',
    speed: 'medium',
    areas: [6, 7, 8],
  },
};

const ONE_PARAMS = { glow: true, bob: 2, skin: 'probe-one-plain' };
const TWO_PARAMS = { 'blink-every': 3, mood: 'calm' };

const CHARACTERS: StageCharacters = {
  [`${PACK}/probe-one`]: { params: ONE_PARAMS, fixed: FIXED },
  [`${PACK}/probe-two`]: {
    params: TWO_PARAMS,
    fixed: { ...FIXED, scale: 0.9 },
  },
};

function actor(
  actorId: string,
  characterKey: `${string}/${string}`,
  state: StageActor['state'] = 'working',
  displayName: string | null = `name ${actorId}`,
): Pick<StageActor, 'actorId' | 'characterKey' | 'state' | 'displayName'> {
  return { actorId, characterKey, state, displayName };
}

/** What the stage says of every actor unless a case says otherwise. */
const WALKING_RIGHT: ActorMotion = {
  moving: true,
  facing: 'right',
  held: false,
};

function input(
  actors: PackTickInput['actors'],
  options: {
    t?: number;
    events?: readonly FrameEvent[];
    characters?: StageCharacters;
    /** The contract pack's, 1.0, by default. */
    apiVersion?: string;
    motion?: PackTickInput['motion'];
  } = {},
): PackTickInput {
  return {
    packId: PACK,
    actors,
    characters: options.characters ?? CHARACTERS,
    character,
    apiVersion: options.apiVersion ?? MANIFEST.apiVersion,
    motion: options.motion ?? (() => WALKING_RIGHT),
    t: options.t ?? 0,
    events: options.events ?? [],
  };
}

/** composeTick, checking each message against the shared schema. */
function tick(state: PackStageState, tickInput: PackTickInput): StageMessage[] {
  const messages = composeTick(state, tickInput);
  for (const message of messages) {
    expect(stageMessageSchema.parse(structuredClone(message))).toStrictEqual(
      message,
    );
  }
  return messages;
}

/** Answers the frame in flight, as a draw would. */
function answer(state: PackStageState): void {
  state.inFlight = null;
}

const FORBIDDEN = [
  'sessionKey',
  'source',
  'confidence',
  'motion',
  'fixed',
  'scale',
  'inPool',
  'badges',
  'wander',
  'characterKey',
];

/** Every key anywhere in `value`. */
function keysIn(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(keysIn);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, inner]) => [
      key,
      ...keysIn(inner),
    ]);
  }
  return [];
}

describe('I/O matrix', () => {
  it('出現: the first tick sends init (own actor with characterId, full params, mapped state, display name; another pack’s with id and state only), then a frame', () => {
    const state = newPackStageState();

    const messages = tick(
      state,
      input(
        [
          actor('b1', `${OTHER}/someone`, 'approval'),
          actor('a1', `${PACK}/probe-one`, 'done', 'project'),
        ],
        { t: 500, events: [{ type: 'enter', actorId: 'a1' }] },
      ),
    );

    expect(messages).toStrictEqual([
      {
        type: 'init',
        actors: [
          { own: false, actorId: 'b1', state: 'approval' },
          {
            own: true,
            actorId: 'a1',
            characterId: 'probe-one',
            params: ONE_PARAMS,
            state: 'waiting',
            displayName: 'project',
          },
        ],
      },
      {
        type: 'frame',
        seq: 0,
        t: 500,
        dt: 0,
        actors: [{ actorId: 'a1', state: 'waiting' }],
        events: [],
      },
    ]);
    expect(state.inFlight).toStrictEqual({ seq: 0, actors: new Set(['a1']) });
  });

  it('出現: every later tick sends one frame, seq counting up, dt since the previous frame', () => {
    const state = newPackStageState();
    const actors = [actor('a1', `${PACK}/probe-one`)];
    tick(state, input(actors, { t: 0 }));
    answer(state);

    expect(tick(state, input(actors, { t: 33 }))).toStrictEqual([
      {
        type: 'frame',
        seq: 1,
        t: 33,
        dt: 33,
        actors: [{ actorId: 'a1', state: 'working' }],
        events: [],
      },
    ]);
    answer(state);
    expect(tick(state, input(actors, { t: 70 }))).toMatchObject([
      { type: 'frame', seq: 2, dt: 37 },
    ]);
  });

  it('加入與移出: a new own actor gets spawn (params, state, name) and the enter event; one leaving gets despawn and leave', () => {
    const state = newPackStageState();
    tick(state, input([actor('a1', `${PACK}/probe-one`)]));
    answer(state);

    const joined = tick(
      state,
      input(
        [
          actor('a1', `${PACK}/probe-one`),
          actor('a2', `${PACK}/probe-two`, 'thinking', null),
        ],
        { t: 33, events: [{ type: 'enter', actorId: 'a2' }] },
      ),
    );
    expect(joined).toStrictEqual([
      {
        type: 'spawn',
        actorId: 'a2',
        characterId: 'probe-two',
        params: TWO_PARAMS,
        state: 'working',
        displayName: null,
      },
      {
        type: 'frame',
        seq: 1,
        t: 33,
        dt: 33,
        actors: [
          { actorId: 'a1', state: 'working' },
          { actorId: 'a2', state: 'working' },
        ],
        events: [{ type: 'enter', actorId: 'a2' }],
      },
    ]);
    answer(state);

    const left = tick(
      state,
      input([actor('a2', `${PACK}/probe-two`, 'thinking', null)], {
        t: 66,
        events: [{ type: 'leave', actorId: 'a1' }],
      }),
    );
    expect(left).toStrictEqual([
      { type: 'despawn', actorId: 'a1' },
      {
        type: 'frame',
        seq: 2,
        t: 66,
        dt: 33,
        actors: [{ actorId: 'a2', state: 'working' }],
        events: [{ type: 'leave', actorId: 'a1' }],
      },
    ]);
  });

  it('加入與移出: the last own actor leaving gets its despawn and one more frame, with no actors, carrying its leave; then no frame and no event kept until an own actor comes back', () => {
    const state = newPackStageState();
    tick(state, input([actor('a1', `${PACK}/probe-one`)]));
    answer(state);

    expect(
      tick(
        state,
        input([actor('b1', `${OTHER}/someone`)], {
          t: 33,
          events: [
            { type: 'enter', actorId: 'b1' },
            { type: 'leave', actorId: 'a1' },
          ],
        }),
      ),
    ).toStrictEqual([
      { type: 'despawn', actorId: 'a1' },
      {
        type: 'frame',
        seq: 1,
        t: 33,
        dt: 33,
        actors: [],
        events: [
          { type: 'enter', actorId: 'b1' },
          { type: 'leave', actorId: 'a1' },
        ],
      },
    ]);
    answer(state);
    expect(
      tick(
        state,
        input([], { t: 66, events: [{ type: 'leave', actorId: 'b1' }] }),
      ),
    ).toStrictEqual([]);
    expect(state.events).toStrictEqual([]);

    const back = tick(
      state,
      input([actor('a2', `${PACK}/probe-one`)], {
        t: 100,
        events: [{ type: 'enter', actorId: 'a2' }],
      }),
    );
    expect(back.map((message) => message.type)).toStrictEqual([
      'spawn',
      'frame',
    ]);
    expect(back[1]).toMatchObject({
      seq: 2,
      dt: 67,
      events: [{ type: 'enter', actorId: 'a2' }],
    });
  });

  it('加入與移出: the last own actor leaving while a frame is unanswered: the frame with its leave comes once that one is answered', () => {
    const state = newPackStageState();
    tick(state, input([actor('a1', `${PACK}/probe-one`)]));

    expect(
      tick(
        state,
        input([], { t: 33, events: [{ type: 'leave', actorId: 'a1' }] }),
      ),
    ).toStrictEqual([{ type: 'despawn', actorId: 'a1' }]);
    answer(state);
    expect(tick(state, input([], { t: 66 }))).toStrictEqual([
      {
        type: 'frame',
        seq: 1,
        t: 66,
        dt: 66,
        actors: [],
        events: [{ type: 'leave', actorId: 'a1' }],
      },
    ]);
    answer(state);
    expect(tick(state, input([], { t: 100 }))).toStrictEqual([]);
  });

  it(`在途: a frame left unanswered keeps only the latest ${FRAME_EVENTS_MAX} events`, () => {
    const state = newPackStageState();
    const actors = [actor('a1', `${PACK}/probe-one`)];
    tick(state, input(actors));
    for (let i = 0; i < FRAME_EVENTS_MAX + 10; i += 1) {
      tick(
        state,
        input(actors, { events: [{ type: 'enter', actorId: `x${i}` }] }),
      );
    }
    answer(state);

    const [frame] = tick(state, input(actors));
    const events = frame?.type === 'frame' ? frame.events : [];
    expect(events).toHaveLength(FRAME_EVENTS_MAX);
    expect(events[0]).toStrictEqual({ type: 'enter', actorId: 'x10' });
    expect(events.at(-1)).toStrictEqual({
      type: 'enter',
      actorId: `x${FRAME_EVENTS_MAX + 9}`,
    });
  });

  it("加入與移出: another pack's actors are only events, never spawned", () => {
    const state = newPackStageState();
    tick(state, input([actor('a1', `${PACK}/probe-one`)]));
    answer(state);

    const messages = tick(
      state,
      input(
        [actor('a1', `${PACK}/probe-one`), actor('b1', `${OTHER}/someone`)],
        { events: [{ type: 'enter', actorId: 'b1' }] },
      ),
    );
    expect(messages.map((message) => message.type)).toStrictEqual(['frame']);
    expect(messages[0]).toMatchObject({
      events: [{ type: 'enter', actorId: 'b1' }],
    });
  });

  it('狀態改變: the next frame carries the new state, mapped through fallback', () => {
    const state = newPackStageState();
    tick(state, input([actor('a1', `${PACK}/probe-two`, 'working')]));
    answer(state);

    expect(
      tick(state, input([actor('a1', `${PACK}/probe-two`, 'thinking')])),
    ).toMatchObject([
      { type: 'frame', actors: [{ actorId: 'a1', state: 'working' }] },
    ]);
    answer(state);
    expect(
      tick(state, input([actor('a1', `${PACK}/probe-two`, 'error')])),
    ).toMatchObject([
      { type: 'frame', actors: [{ actorId: 'a1', state: 'error' }] },
    ]);
  });

  it('狀態對應不到: a state in neither states nor fallback goes to the pack as it is', () => {
    const state = newPackStageState();
    const messages = tick(
      state,
      input([actor('a1', `${PACK}/probe-one`, 'approval')]),
    );
    expect(messages[0]).toMatchObject({
      actors: [{ own: true, actorId: 'a1', state: 'approval' }],
    });
    expect(messages[1]).toMatchObject({
      actors: [{ actorId: 'a1', state: 'approval' }],
    });
  });

  it('fallback: with the contract pack’s manifest, probe-one’s done and waiting both go to the pack as waiting, and probe-two’s waiting as done, in init and frame', () => {
    const state = newPackStageState();

    const messages = tick(
      state,
      input([
        actor('a1', `${PACK}/probe-one`, 'done'),
        actor('a2', `${PACK}/probe-one`, 'waiting'),
        actor('a3', `${PACK}/probe-two`, 'waiting'),
      ]),
    );

    expect(messages).toMatchObject([
      {
        type: 'init',
        actors: [
          {
            own: true,
            actorId: 'a1',
            characterId: 'probe-one',
            state: 'waiting',
          },
          {
            own: true,
            actorId: 'a2',
            characterId: 'probe-one',
            state: 'waiting',
          },
          { own: true, actorId: 'a3', characterId: 'probe-two', state: 'done' },
        ],
      },
      {
        type: 'frame',
        actors: [
          { actorId: 'a1', state: 'waiting' },
          { actorId: 'a2', state: 'waiting' },
          { actorId: 'a3', state: 'done' },
        ],
      },
    ]);
  });

  it('佔位: with the contract pack’s manifest, a state in neither states nor fallback (probe-one’s error and decision, probe-two’s idle) goes to the pack as it is, in init, spawn and frame; probe-two’s error, which it draws, as it is too', () => {
    const state = newPackStageState();
    const first = tick(
      state,
      input([actor('a1', `${PACK}/probe-one`, 'error')]),
    );
    expect(first).toMatchObject([
      { type: 'init', actors: [{ own: true, actorId: 'a1', state: 'error' }] },
      { type: 'frame', actors: [{ actorId: 'a1', state: 'error' }] },
    ]);
    answer(state);

    const joined = tick(
      state,
      input([
        actor('a1', `${PACK}/probe-one`, 'error'),
        actor('a2', `${PACK}/probe-one`, 'decision'),
        actor('a3', `${PACK}/probe-two`, 'idle'),
        actor('a4', `${PACK}/probe-two`, 'error'),
      ]),
    );

    expect(joined).toMatchObject([
      { type: 'spawn', actorId: 'a2', state: 'decision' },
      { type: 'spawn', actorId: 'a3', state: 'idle' },
      { type: 'spawn', actorId: 'a4', state: 'error' },
      {
        type: 'frame',
        actors: [
          { actorId: 'a1', state: 'error' },
          { actorId: 'a2', state: 'decision' },
          { actorId: 'a3', state: 'idle' },
          { actorId: 'a4', state: 'error' },
        ],
      },
    ]);
  });

  it('狀態變回: into the placeholder and back, the pack gets a frame every tick, with the state as it is while in the placeholder and mapped again after', () => {
    const state = newPackStageState();
    const states: string[] = [];
    for (const each of ['working', 'approval', 'done'] as const) {
      const messages = tick(
        state,
        input([actor('a1', `${PACK}/probe-one`, each)]),
      );
      const frame = messages.find((message) => message.type === 'frame');
      expect(frame).toBeDefined();
      if (frame?.type === 'frame') {
        states.push(...frame.actors.map((one) => one.state));
      }
      answer(state);
    }

    expect(states).toStrictEqual(['working', 'approval', 'waiting']);
  });

  it('參數與名稱: a character whose params changed gets one params that tick, however many actors play it; a changed name gets meta', () => {
    const state = newPackStageState();
    const actors = [
      actor('a1', `${PACK}/probe-one`),
      actor('a2', `${PACK}/probe-one`),
      actor('a3', `${PACK}/probe-two`),
    ];
    tick(state, input(actors));
    answer(state);
    const changed = { glow: false, bob: 4, skin: 'probe-one-dots' };

    const messages = tick(
      state,
      input(
        [
          actor('a1', `${PACK}/probe-one`),
          actor('a2', `${PACK}/probe-one`, 'working', 'renamed'),
          actor('a3', `${PACK}/probe-two`),
        ],
        {
          characters: {
            ...CHARACTERS,
            [`${PACK}/probe-one`]: { params: changed, fixed: FIXED },
          },
        },
      ),
    );

    expect(messages.slice(0, -1)).toStrictEqual([
      { type: 'params', characterId: 'probe-one', params: changed },
      { type: 'meta', actorId: 'a2', displayName: 'renamed' },
    ]);
    answer(state);
    // Nothing changed since: only a frame.
    expect(
      tick(
        state,
        input(
          [
            actor('a1', `${PACK}/probe-one`),
            actor('a2', `${PACK}/probe-one`, 'working', 'renamed'),
            actor('a3', `${PACK}/probe-two`),
          ],
          {
            characters: {
              ...CHARACTERS,
              [`${PACK}/probe-one`]: { params: changed, fixed: FIXED },
            },
          },
        ),
      ).map((message) => message.type),
    ).toStrictEqual(['frame']);
  });

  it('參數與名稱: a new actor of a character whose params changed carries them in its spawn; no params for a character with no actor sent', () => {
    const state = newPackStageState();
    tick(state, input([actor('a1', `${PACK}/probe-one`)]));
    answer(state);
    const changed = { 'blink-every': 5, mood: 'busy' };

    const messages = tick(
      state,
      input(
        [actor('a1', `${PACK}/probe-one`), actor('a2', `${PACK}/probe-two`)],
        {
          characters: {
            ...CHARACTERS,
            [`${PACK}/probe-two`]: { params: changed, fixed: FIXED },
          },
        },
      ),
    );
    expect(messages.map((message) => message.type)).toStrictEqual([
      'spawn',
      'frame',
    ]);
    expect(messages[0]).toMatchObject({ params: changed });
  });

  it('在途: while the previous frame is unanswered, a tick sends no frame (no queue), only the other messages; no event is lost', () => {
    const state = newPackStageState();
    tick(state, input([actor('a1', `${PACK}/probe-one`)], { t: 0 }));

    const skipped = tick(
      state,
      input([actor('a1', `${PACK}/probe-one`, 'working', 'renamed')], {
        t: 33,
        events: [{ type: 'enter', actorId: 'b1' }],
      }),
    );
    expect(skipped).toStrictEqual([
      { type: 'meta', actorId: 'a1', displayName: 'renamed' },
    ]);
    expect(
      tick(
        state,
        input([actor('a1', `${PACK}/probe-one`, 'working', 'renamed')], {
          t: 66,
          events: [{ type: 'leave', actorId: 'b1' }],
        }),
      ),
    ).toStrictEqual([]);

    answer(state);
    expect(
      tick(
        state,
        input([actor('a1', `${PACK}/probe-one`, 'working', 'renamed')], {
          t: 100,
        }),
      ),
    ).toStrictEqual([
      {
        type: 'frame',
        seq: 1,
        t: 100,
        dt: 100,
        actors: [{ actorId: 'a1', state: 'working' }],
        events: [
          { type: 'enter', actorId: 'b1' },
          { type: 'leave', actorId: 'b1' },
        ],
      },
    ]);
  });

  it('找不到: an own actor whose character is not in characters (or not in the manifest) is not sent at all, not even as another pack’s', () => {
    const state = newPackStageState();
    const messages = tick(
      state,
      input(
        [
          actor('a1', `${PACK}/probe-one`),
          actor('a2', `${PACK}/gone-one`),
          actor('a3', `${PACK}/probe-two`),
        ],
        {
          characters: {
            [`${PACK}/probe-one`]: CHARACTERS[
              `${PACK}/probe-one`
            ] as StageCharacter,
          },
        },
      ),
    );

    expect(messages[0]).toStrictEqual({
      type: 'init',
      actors: [
        {
          own: true,
          actorId: 'a1',
          characterId: 'probe-one',
          params: ONE_PARAMS,
          state: 'working',
          displayName: 'name a1',
        },
      ],
    });
    expect(messages[1]).toMatchObject({
      actors: [{ actorId: 'a1', state: 'working' }],
    });
  });

  it('隱私: nothing sent has a session key, source, confidence, fixed parameter or another pack’s characterId; nothing sent to a 1.0 pack has a motion, though the stage has one for each actor', () => {
    const state = newPackStageState();
    const all: StageMessage[] = [];
    const actors = [
      actor('b1', `${OTHER}/secret-character`),
      actor('a1', `${PACK}/probe-one`),
    ];
    all.push(...tick(state, input(actors)));
    answer(state);
    all.push(
      ...tick(
        state,
        input([...actors, actor('a2', `${PACK}/probe-two`)], {
          events: [{ type: 'enter', actorId: 'a2' }],
        }),
      ),
    );
    answer(state);
    all.push(
      ...tick(
        state,
        input([actor('a2', `${PACK}/probe-two`, 'done', 'other name')], {
          characters: {
            ...CHARACTERS,
            [`${PACK}/probe-two`]: {
              params: { 'blink-every': 7, mood: 'busy' },
              fixed: FIXED,
            },
          },
        }),
      ),
    );

    expect(all.map((message) => message.type)).toStrictEqual([
      'init',
      'frame',
      'spawn',
      'frame',
      'despawn',
      'params',
      'meta',
      'frame',
    ]);
    const keys = new Set(all.flatMap(keysIn));
    for (const key of FORBIDDEN) {
      expect(keys.has(key), key).toBe(false);
    }
    expect(JSON.stringify(all)).not.toContain('secret-character');
    expect(JSON.stringify(all)).not.toContain(OTHER);
  });
});

// Story 4.1: a frame actor's motion, API 1.1.
describe('I/O matrix', () => {
  it('1.1 包往右走: a pack declaring 1.1 gets each own actor’s motion in every frame, as the stage has it this tick (walking right: moving, right), standing and facing left for one it has no place for yet; init and spawn carry none; a 1.0 pack gets none', () => {
    const motions = new Map<string, ActorMotion>([['a1', WALKING_RIGHT]]);
    const motion = (actorId: string) => motions.get(actorId);
    const state = newPackStageState();
    const one = [actor('a1', `${PACK}/probe-one`)];

    const first = tick(state, input(one, { apiVersion: '1.1', motion }));

    expect(first.map((message) => message.type)).toStrictEqual([
      'init',
      'frame',
    ]);
    expect(keysIn(first[0])).not.toContain('motion');
    expect(first[1]).toMatchObject({
      actors: [
        {
          actorId: 'a1',
          state: 'working',
          motion: { moving: true, facing: 'right' },
        },
      ],
    });

    answer(state);
    motions.set('a1', { moving: false, facing: 'right', held: false });
    const second = tick(
      state,
      input([...one, actor('a2', `${PACK}/probe-one`)], {
        apiVersion: '1.1',
        motion,
        events: [{ type: 'enter', actorId: 'a2' }],
      }),
    );

    expect(second.map((message) => message.type)).toStrictEqual([
      'spawn',
      'frame',
    ]);
    expect(keysIn(second[0])).not.toContain('motion');
    expect(second[1]).toMatchObject({
      actors: [
        {
          actorId: 'a1',
          state: 'working',
          motion: { moving: false, facing: 'right' },
        },
        {
          actorId: 'a2',
          state: 'working',
          motion: { moving: false, facing: 'left' },
        },
      ],
    });

    // The same motions, to a 1.0 pack: none.
    const old = tick(
      newPackStageState(),
      input(one, { apiVersion: '1.0', motion }),
    );
    expect(old[1]).toMatchObject({
      type: 'frame',
      actors: [{ actorId: 'a1', state: 'working' }],
    });
    expect(keysIn(old)).not.toContain('motion');
  });
});

// Story 4.4: picked up with the mouse.
describe('I/O matrix', () => {
  const GRAB_BEGIN: FrameEvent = {
    type: 'grab',
    actorId: 'a1',
    phase: 'begin',
  };

  it('捏起來: a pack declaring 1.1 gets each own actor’s motion with held as the stage has it this tick (held: not moving, its facing kept), not held for one it has no place for; the grab event in its next frame after enter and leave, for any pack’s actor', () => {
    const motions = new Map<string, ActorMotion>([
      ['a1', { moving: false, facing: 'right', held: true }],
    ]);
    const motion = (actorId: string) => motions.get(actorId);
    const state = newPackStageState();
    const one = [actor('a1', `${PACK}/probe-one`)];
    tick(state, input(one, { apiVersion: '1.1', motion }));
    answer(state);

    const events: FrameEvent[] = [
      { type: 'enter', actorId: 'a2' },
      GRAB_BEGIN,
      { type: 'grab', actorId: 'b1', phase: 'end' },
    ];
    const held = tick(
      state,
      input([...one, actor('a2', `${PACK}/probe-one`)], {
        apiVersion: '1.1',
        motion,
        t: 33,
        events,
      }),
    );

    expect(held.at(-1)).toStrictEqual({
      type: 'frame',
      seq: 1,
      t: 33,
      dt: 33,
      actors: [
        {
          actorId: 'a1',
          state: 'working',
          motion: {
            moving: false,
            facing: 'right',
            held: true,
            move: null,
            step: 0,
            progress: 0,
            returning: false,
          },
        },
        {
          actorId: 'a2',
          state: 'working',
          motion: {
            moving: false,
            facing: 'left',
            held: false,
            move: null,
            step: 0,
            progress: 0,
            returning: false,
          },
        },
      ],
      events,
    });

    answer(state);
    motions.set('a1', { moving: false, facing: 'right', held: false });
    const dropped = tick(
      state,
      input(one, {
        apiVersion: '1.1',
        motion,
        t: 66,
        events: [{ type: 'grab', actorId: 'a1', phase: 'end' }],
      }),
    );
    expect(dropped.at(-1)).toMatchObject({
      actors: [{ actorId: 'a1', motion: { held: false } }],
      events: [{ type: 'grab', actorId: 'a1', phase: 'end' }],
    });
  });

  it('1.0 包: a pack declaring 1.0 gets no grab event (nor any motion), its enter and leave all the same; none is kept for its later frames', () => {
    const state = newPackStageState();
    const one = [actor('a1', `${PACK}/probe-one`)];
    tick(state, input(one, { apiVersion: '1.0' }));
    answer(state);

    const first = tick(
      state,
      input([...one, actor('a2', `${PACK}/probe-one`)], {
        apiVersion: '1.0',
        t: 33,
        events: [GRAB_BEGIN, { type: 'enter', actorId: 'a2' }],
      }),
    );
    expect(first.at(-1)).toMatchObject({
      type: 'frame',
      events: [{ type: 'enter', actorId: 'a2' }],
    });

    // Its frame unanswered: the grab end is not kept for the next one.
    tick(
      state,
      input(one, {
        apiVersion: '1.0',
        t: 66,
        events: [
          { type: 'leave', actorId: 'a2' },
          { type: 'grab', actorId: 'a1', phase: 'end' },
        ],
      }),
    );
    answer(state);
    const later = tick(state, input(one, { apiVersion: '1.0', t: 99 }));
    expect(later.at(-1)).toMatchObject({
      type: 'frame',
      events: [{ type: 'leave', actorId: 'a2' }],
    });
    expect(JSON.stringify([first, later])).not.toContain('grab');
    expect(keysIn([first, later])).not.toContain('motion');
  });
});

// Story 4.5: coming close and touching (proximity), API 1.1; Story 4.10:
// an actor's state changing (any pack's, its own included; state-broadcast),
// API 1.1.
describe('I/O matrix', () => {
  /** a1 and b1 come close and touch, as overlay/world says it. */
  const CLOSE_AND_TOUCH: FrameEvent[] = [
    {
      type: 'proximity',
      actorId: 'a1',
      otherActorId: 'b1',
      phase: 'begin',
      kind: 'near',
    },
    {
      type: 'proximity',
      actorId: 'b1',
      otherActorId: 'a1',
      phase: 'begin',
      kind: 'near',
    },
    {
      type: 'proximity',
      actorId: 'a1',
      otherActorId: 'b1',
      phase: 'begin',
      kind: 'touch',
    },
    {
      type: 'proximity',
      actorId: 'b1',
      otherActorId: 'a1',
      phase: 'begin',
      kind: 'touch',
    },
  ];

  /** a1 and b1 change state, as pack-host says it. */
  const STATES_CHANGED: FrameEvent[] = [
    { type: 'state-broadcast', actorId: 'a1', state: 'working' },
    { type: 'state-broadcast', actorId: 'b1', state: 'thinking' },
  ];

  /** The only fields a `frame` event may have. */
  const EVENT_KEYS = [
    'type',
    'actorId',
    'otherActorId',
    'phase',
    'kind',
    'state',
  ];

  /** The events of the last message, which is a `frame`. */
  function lastFrameEvents(messages: StageMessage[]): readonly FrameEvent[] {
    const last = messages.at(-1);
    expect(last?.type).toBe('frame');
    return last?.type === 'frame' ? last.events : [];
  }

  it('1.0 包: a pack declaring 1.0 gets no proximity or state-broadcast event (nor grab), its enter and leave all the same; a 1.1 pack gets every event, in the order given', () => {
    const events: FrameEvent[] = [
      { type: 'enter', actorId: 'b1' },
      { type: 'leave', actorId: 'b0' },
      { type: 'grab', actorId: 'b1', phase: 'begin' },
      ...CLOSE_AND_TOUCH,
      ...STATES_CHANGED,
    ];
    const one = [actor('a1', `${PACK}/probe-one`)];
    const secondFrame = (apiVersion: string): StageMessage[] => {
      const state = newPackStageState();
      tick(state, input(one, { apiVersion }));
      answer(state);
      return tick(state, input(one, { apiVersion, t: 33, events }));
    };

    expect(lastFrameEvents(secondFrame('1.1'))).toStrictEqual(events);
    const old = secondFrame('1.0');
    expect(lastFrameEvents(old)).toStrictEqual([
      { type: 'enter', actorId: 'b1' },
      { type: 'leave', actorId: 'b0' },
    ]);
    expect(JSON.stringify(old)).not.toContain('proximity');
    expect(JSON.stringify(old)).not.toContain('state-broadcast');
  });

  it('1.0 包: a pack declaring 1.0 whose actor is hit gets no hit event, only its frame as before; a 1.1 pack gets it, about another pack’s actors too (Story 4.6)', () => {
    const events: FrameEvent[] = [
      { type: 'hit', actorId: 'a1', byActorId: 'b1', projectile: 'custom' },
      { type: 'hit', actorId: 'b2', byActorId: 'b1', projectile: 'generic' },
    ];
    const one = [actor('a1', `${PACK}/probe-one`)];
    const secondFrame = (apiVersion: string): StageMessage[] => {
      const state = newPackStageState();
      tick(state, input(one, { apiVersion }));
      answer(state);
      return tick(state, input(one, { apiVersion, t: 33, events }));
    };

    expect(lastFrameEvents(secondFrame('1.1'))).toStrictEqual(events);
    expect(lastFrameEvents(secondFrame('1.0'))).toStrictEqual([]);
  });

  it('1.0 包: a pack declaring 1.0 gets no interact event, even one its own actor did; a 1.1 pack gets each, in order (Story 4.11)', () => {
    const events: FrameEvent[] = [
      {
        type: 'interact',
        actorId: 'a1',
        targetId: 'b1',
        kind: 'greet',
        side: 'left',
      },
      {
        type: 'interact',
        actorId: 'a1',
        targetId: 'b2',
        kind: 'greet',
        side: 'right',
      },
    ];
    const one = [actor('a1', `${PACK}/probe-one`)];
    const secondFrame = (apiVersion: string): StageMessage[] => {
      const state = newPackStageState();
      tick(state, input(one, { apiVersion }));
      answer(state);
      return tick(state, input(one, { apiVersion, t: 33, events }));
    };

    expect(lastFrameEvents(secondFrame('1.1'))).toStrictEqual(events);
    expect(lastFrameEvents(secondFrame('1.0'))).toStrictEqual([]);
  });

  it('隱私: two packs on stage, both 1.1: what each is sent, the proximity and state-broadcast events about both packs’ actors included, has no session key and none of the other pack’s packId, characterId or display name; every event has only type, actorId, otherActorId, phase, kind and state', () => {
    const secret = 'secret-character';
    const stage: StageActor[] = [
      {
        actorId: 'a1',
        sessionKey: 'demo:own-session',
        characterKey: `${PACK}/probe-one`,
        state: 'working',
        confidence: 'exact',
        displayName: 'own task',
      },
      {
        actorId: 'b1',
        sessionKey: 'demo:secret-session',
        characterKey: `${OTHER}/${secret}`,
        state: 'thinking',
        confidence: 'exact',
        displayName: 'secret task',
      },
    ];
    const characters: StageCharacters = {
      ...CHARACTERS,
      [`${OTHER}/${secret}`]: { params: { glow: false }, fixed: FIXED },
    };
    const probeOne = character('probe-one');
    expect(probeOne).toBeDefined();
    const packs = [
      {
        packId: PACK,
        character,
        others: [OTHER, secret, 'secret task'],
      },
      {
        packId: OTHER,
        character: (characterId: string): PackCharacter | undefined =>
          characterId === secret && probeOne !== undefined
            ? { ...probeOne, id: secret }
            : undefined,
        others: [PACK, 'probe-one', 'own task'],
      },
    ];

    const events = [...CLOSE_AND_TOUCH, ...STATES_CHANGED];
    for (const pack of packs) {
      const state = newPackStageState();
      const at = (t: number, now: readonly FrameEvent[]): PackTickInput => ({
        ...input(stage, { apiVersion: '1.1', characters, t, events: now }),
        packId: pack.packId,
        character: pack.character,
      });
      const sent = tick(state, at(0, []));
      answer(state);
      sent.push(...tick(state, at(33, events)));

      expect(sent.map((message) => message.type)).toStrictEqual([
        'init',
        'frame',
        'frame',
      ]);
      expect(lastFrameEvents(sent)).toStrictEqual(events);
      const json = JSON.stringify(sent);
      for (const other of [
        ...pack.others,
        'demo:own-session',
        'demo:secret-session',
      ]) {
        expect(json, `${pack.packId}: ${other}`).not.toContain(other);
      }
      for (const event of lastFrameEvents(sent)) {
        for (const key of Object.keys(event)) {
          expect(EVENT_KEYS, key).toContain(key);
        }
      }
    }
  });
});

// Story 4.9: a move's fields in a frame actor's motion.
describe('I/O matrix', () => {
  it('包觸發: a pack declaring 1.1 gets the move, step and progress the stage has for its actor this tick, as they are; null, 0 and 0 when the stage leaves them out', () => {
    const motions = new Map<string, ActorMotion>([
      [
        'a1',
        {
          moving: true,
          facing: 'left',
          held: false,
          move: 'dash',
          step: 1,
          progress: 0.25,
        },
      ],
      ['a2', WALKING_RIGHT],
    ]);
    const state = newPackStageState();

    const sent = tick(
      state,
      input(
        [actor('a1', `${PACK}/probe-one`), actor('a2', `${PACK}/probe-one`)],
        { apiVersion: '1.1', motion: (actorId) => motions.get(actorId) },
      ),
    );

    expect(sent.at(-1)).toMatchObject({
      type: 'frame',
      actors: [
        {
          actorId: 'a1',
          motion: {
            moving: true,
            facing: 'left',
            held: false,
            move: 'dash',
            step: 1,
            progress: 0.25,
          },
        },
        {
          actorId: 'a2',
          motion: {
            moving: true,
            facing: 'right',
            held: false,
            move: null,
            step: 0,
            progress: 0,
          },
        },
      ],
    });
  });
});

// Story 4.12: going back to where an actor stays.
describe('I/O matrix', () => {
  it('停留回位: a pack declaring 1.1 gets returning as the stage has it for its actor this tick; false when the stage leaves it out', () => {
    const motions = new Map<string, ActorMotion>([
      ['a1', { moving: true, facing: 'right', held: false, returning: true }],
      ['a2', WALKING_RIGHT],
    ]);
    const state = newPackStageState();

    const sent = tick(
      state,
      input(
        [actor('a1', `${PACK}/probe-one`), actor('a2', `${PACK}/probe-one`)],
        { apiVersion: '1.1', motion: (actorId) => motions.get(actorId) },
      ),
    );

    expect(sent.at(-1)).toMatchObject({
      type: 'frame',
      actors: [
        {
          actorId: 'a1',
          motion: { moving: true, move: null, returning: true },
        },
        { actorId: 'a2', motion: { returning: false } },
      ],
    });
  });
});
