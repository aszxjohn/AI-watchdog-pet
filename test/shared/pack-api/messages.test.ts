import { describe, expect, it } from 'vitest';
import {
  ACTOR_ID_MAX_LENGTH,
  actorIdSchema,
  despawnMessageSchema,
  displayNameSchema,
  enterEventSchema,
  frameActorSchema,
  frameEventSchema,
  frameMessageSchema,
  grabEventSchema,
  HIT_PROJECTILE_KINDS,
  hitEventSchema,
  initMessageSchema,
  INTERACT_KINDS,
  INTERACT_SIDES,
  interactEventSchema,
  leaveEventSchema,
  metaMessageSchema,
  otherActorSchema,
  ownActorSchema,
  paramsMessageSchema,
  PROXIMITY_KINDS,
  PROXIMITY_PHASES,
  proximityEventSchema,
  spawnMessageSchema,
  STAGE_MESSAGE_TYPES,
  stageMessageSchema,
  stateBroadcastEventSchema,
} from '../../../src/shared/pack-api';
import { STATE_CODES } from '../../../src/shared/states';
import { expectRejected, expectRoundTrip } from '../schema-helpers';
import { expectRuleIssue } from './issues';
import { changed, removed } from './samples';

const PARAMS = { 'blink-every': 6, sway: 0.3, mood: 'calm', skin: 'body-dots' };

/** A valid sample of each message the stage sends, by type. */
const MESSAGES = {
  init: {
    type: 'init',
    actors: [
      {
        own: true,
        actorId: 'a1',
        characterId: 'probe-b',
        params: PARAMS,
        state: 'working',
        displayName: 'refactor parser',
      },
      { own: false, actorId: 'a2', state: 'idle' },
      {
        own: true,
        actorId: 'a3',
        characterId: 'probe-b',
        params: PARAMS,
        state: 'waiting',
        displayName: null,
      },
    ],
  },
  spawn: {
    type: 'spawn',
    actorId: 'a4',
    characterId: 'probe-a',
    params: { glow: false },
    state: 'thinking',
    displayName: 'docs',
  },
  despawn: { type: 'despawn', actorId: 'a4' },
  params: { type: 'params', characterId: 'probe-b', params: PARAMS },
  meta: { type: 'meta', actorId: 'a1', displayName: 'parser 修正' },
  frame: {
    type: 'frame',
    seq: 42,
    t: 1400.5,
    dt: 33.3,
    actors: [
      { actorId: 'a1', state: 'working' },
      { actorId: 'a3', state: 'waiting' },
    ],
    events: [
      { type: 'enter', actorId: 'a5' },
      { type: 'leave', actorId: 'a2' },
    ],
  },
} as const;

const SCHEMAS = {
  init: initMessageSchema,
  spawn: spawnMessageSchema,
  despawn: despawnMessageSchema,
  params: paramsMessageSchema,
  meta: metaMessageSchema,
  frame: frameMessageSchema,
};

const TYPES = Object.keys(MESSAGES) as (keyof typeof MESSAGES)[];

describe('I/O matrix', () => {
  it.each(TYPES)(
    '訊息與 draw: a valid %s round-trips, alone and as a stage message',
    (type) => {
      expectRoundTrip(SCHEMAS[type], MESSAGES[type]);
      expectRoundTrip(stageMessageSchema, MESSAGES[type]);
    },
  );

  it.each(['hello', 'draw', 'ping', 'fire', 'hold', 'face', 'log', ''])(
    '訊息與 draw: a stage message of unknown type %o is rejected',
    (type) => {
      expectRejected(
        stageMessageSchema,
        changed(MESSAGES.meta, ['type'], type),
      );
    },
  );

  it.each(TYPES)(
    '訊息與 draw: a %s with an extra field is rejected',
    (type) => {
      const extra = changed(MESSAGES[type], ['sessionKey'], 'demo:1');
      expectRejected(SCHEMAS[type], extra);
      expectRejected(stageMessageSchema, extra);
    },
  );
});

describe('stage messages', () => {
  it('has the six types, one per message schema, each with a sample', () => {
    expect([...STAGE_MESSAGE_TYPES]).toStrictEqual(TYPES);
    expect(
      stageMessageSchema.options.map((option) => option.shape.type.value),
    ).toStrictEqual([...STAGE_MESSAGE_TYPES]);
  });

  it.each([
    ['an init lists', MESSAGES.init, ['actors', 2, 'actorId'], 'a1'],
    ['a frame lists', MESSAGES.frame, ['actors', 1, 'actorId'], 'a1'],
    [
      'an init lists another pack’s',
      MESSAGES.init,
      ['actors', 2],
      { own: false, actorId: 'a2', state: 'error' },
    ],
  ] as const)(
    'rejects an actor that %s twice as duplicate-actor-id',
    (_label, message, path, value) => {
      expectRuleIssue(
        stageMessageSchema,
        changed(message, path, value),
        'duplicate-actor-id',
        ['actors'],
      );
    },
  );

  it.each([
    ['an init with no actors', { type: 'init', actors: [] }],
    [
      'a frame with no actors or events, at time 0',
      { type: 'frame', seq: 0, t: 0, dt: 0, actors: [], events: [] },
    ],
    [
      'params with no values',
      { type: 'params', characterId: 'ab', params: {} },
    ],
    [
      'the longest actor id',
      changed(MESSAGES.despawn, ['actorId'], 'x'.repeat(ACTOR_ID_MAX_LENGTH)),
    ],
    [
      'an actor id that is not an id',
      changed(MESSAGES.despawn, ['actorId'], 'Actor #1 / 甲'),
    ],
    ['an empty display name', changed(MESSAGES.meta, ['displayName'], '')],
  ])('round-trips %s', (_label, value) => {
    expectRoundTrip(stageMessageSchema, value);
  });

  it.each<[string, unknown]>([
    [
      'an own actor without its character',
      changed(MESSAGES.init, ['actors', 0], {
        own: true,
        actorId: 'a1',
        state: 'idle',
      }),
    ],
    [
      'another pack’s actor with a character',
      changed(MESSAGES.init, ['actors', 1, 'characterId'], 'probe-a'),
    ],
    [
      'another pack’s actor with a display name',
      changed(MESSAGES.init, ['actors', 1, 'displayName'], null),
    ],
    [
      'an init actor with no own flag',
      removed(MESSAGES.init, ['actors', 1, 'own']),
    ],
    [
      'an init actor with own as a string',
      changed(MESSAGES.init, ['actors', 1, 'own'], 'false'),
    ],
    ['an empty actor id', changed(MESSAGES.despawn, ['actorId'], '')],
    [
      'an actor id past the limit',
      changed(
        MESSAGES.despawn,
        ['actorId'],
        'x'.repeat(ACTOR_ID_MAX_LENGTH + 1),
      ),
    ],
    ['a number for an actor id', changed(MESSAGES.despawn, ['actorId'], 1)],
    ['a bad character id', changed(MESSAGES.spawn, ['characterId'], 'Probe')],
    ['an unknown state', changed(MESSAGES.spawn, ['state'], 'sleeping')],
    ['a missing display name', removed(MESSAGES.spawn, ['displayName'])],
    [
      'a null parameter value',
      changed(MESSAGES.spawn, ['params', 'glow'], null),
    ],
    ['a bad parameter key', changed(MESSAGES.params, ['params', 'Glow'], true)],
    ['a meta with no actor', removed(MESSAGES.meta, ['actorId'])],
    ['a negative seq', changed(MESSAGES.frame, ['seq'], -1)],
    ['a fractional seq', changed(MESSAGES.frame, ['seq'], 1.5)],
    ['a negative t', changed(MESSAGES.frame, ['t'], -1)],
    ['an infinite t', changed(MESSAGES.frame, ['t'], Infinity)],
    ['a NaN dt', changed(MESSAGES.frame, ['dt'], Number.NaN)],
    ['no events', removed(MESSAGES.frame, ['events'])],
    [
      'a frame actor motion that is not moving and facing',
      changed(MESSAGES.frame, ['actors', 0, 'motion'], { vx: 1 }),
    ],
    [
      'a frame actor with no state',
      removed(MESSAGES.frame, ['actors', 0, 'state']),
    ],
    [
      'an event of a later API',
      changed(MESSAGES.frame, ['events', 0], { type: 'near', actorId: 'a5' }),
    ],
    [
      'an event with an extra field',
      changed(MESSAGES.frame, ['events', 0, 'state'], 'idle'),
    ],
    ['no type', removed(MESSAGES.despawn, ['type'])],
    ['a list', [MESSAGES.despawn]],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageMessageSchema, value);
  });
});

describe('actorIdSchema and displayNameSchema', () => {
  it('an actor id is 1 to 64 characters of anything', () => {
    expectRoundTrip(actorIdSchema, 'a');
    expectRejected(actorIdSchema, '');
    expectRejected(actorIdSchema, 'x'.repeat(65));
  });

  it('rejects the actor id __proto__ as reserved-key (Story 3.4)', () => {
    expectRuleIssue(actorIdSchema, '__proto__', 'reserved-key', []);
    expectRoundTrip(actorIdSchema, '__proto');
    expectRoundTrip(actorIdSchema, 'proto__');
    expectRoundTrip(actorIdSchema, '6f1d2c0e-7a1b-4c3d-8e9f-0123456789ab');
  });

  it('rejects a message naming the actor id __proto__ (Story 3.4)', () => {
    expectRuleIssue(
      despawnMessageSchema,
      changed(MESSAGES.despawn, ['actorId'], '__proto__'),
      'reserved-key',
      ['actorId'],
    );
  });

  it('a display name is a string or null', () => {
    expectRoundTrip(displayNameSchema, 'docs');
    expectRoundTrip(displayNameSchema, null);
    expectRejected(displayNameSchema, undefined);
    expectRejected(displayNameSchema, 1);
  });
});

describe('init actors', () => {
  const [OWN, OTHER] = MESSAGES.init.actors;

  it('round-trips one of this pack’s actors and another pack’s', () => {
    expectRoundTrip(ownActorSchema, OWN);
    expectRoundTrip(otherActorSchema, OTHER);
  });

  it.each([
    ['own false', changed(OWN, ['own'], false)],
    ['no params', removed(OWN, ['params'])],
    ['no display name', removed(OWN, ['displayName'])],
    ['a bad character id', changed(OWN, ['characterId'], 'B')],
    ['an extra field', changed(OWN, ['sessionKey'], 'demo:1')],
  ])('one of this pack’s actors rejects %s', (_label, value) => {
    expectRejected(ownActorSchema, value);
  });

  it.each([
    ['own true', changed(OTHER, ['own'], true)],
    ['a character id', changed(OTHER, ['characterId'], 'probe-a')],
    ['an unknown state', changed(OTHER, ['state'], 'sleeping')],
    ['no actor id', removed(OTHER, ['actorId'])],
  ])('another pack’s actor rejects %s', (_label, value) => {
    expectRejected(otherActorSchema, value);
  });
});

describe('frame actors', () => {
  it('round-trips an actor and its state, with no motion (API 1.0)', () => {
    expectRoundTrip(frameActorSchema, { actorId: 'a1', state: 'done' });
  });

  const NO_MOVE = {
    move: null,
    step: 0,
    progress: 0,
    returning: false,
  } as const;

  it.each([
    { moving: true, facing: 'right', held: false, ...NO_MOVE },
    { moving: false, facing: 'left', held: false, ...NO_MOVE },
    // Held by the user (Story 4.4): not moving, the facing kept.
    { moving: false, facing: 'right', held: true, ...NO_MOVE },
    // In a move (Story 4.9): a line segment, then a hold one at its end.
    {
      moving: true,
      facing: 'left',
      held: false,
      move: 'dash',
      step: 0,
      progress: 0,
      returning: false,
    },
    {
      moving: false,
      facing: 'right',
      held: false,
      move: 'dash',
      step: 31,
      progress: 1,
      returning: false,
    },
    {
      moving: true,
      facing: 'right',
      held: false,
      move: 'dash',
      step: 2,
      progress: 0.25,
      returning: false,
    },
    // Going back to where it stood (Story 4.12): moving, in no move.
    {
      moving: true,
      facing: 'left',
      held: false,
      move: null,
      step: 0,
      progress: 0,
      returning: true,
    },
  ])(
    'round-trips an actor with motion %o (API 1.1), alone and in a frame',
    (motion) => {
      expectRoundTrip(frameActorSchema, {
        actorId: 'a1',
        state: 'done',
        motion,
      });
      expectRoundTrip(
        stageMessageSchema,
        changed(MESSAGES.frame, ['actors', 0, 'motion'], motion),
      );
    },
  );

  it.each([
    ['no state', { actorId: 'a1' }],
    ['an unknown state', { actorId: 'a1', state: 'sleeping' }],
    ['an empty actor id', { actorId: '', state: 'done' }],
    ['an empty motion', { actorId: 'a1', state: 'done', motion: {} }],
    [
      'a motion facing up',
      {
        actorId: 'a1',
        state: 'done',
        motion: { moving: true, facing: 'up', held: false },
      },
    ],
    [
      'a motion with moving as a number',
      {
        actorId: 'a1',
        state: 'done',
        motion: { moving: 1, facing: 'left', held: false },
      },
    ],
    [
      'a motion without held (Story 4.4)',
      {
        actorId: 'a1',
        state: 'done',
        motion: { moving: true, facing: 'left' },
      },
    ],
    [
      'a motion with held as a string',
      {
        actorId: 'a1',
        state: 'done',
        motion: { moving: false, facing: 'left', held: 'yes' },
      },
    ],
    [
      'a motion with an extra field',
      {
        actorId: 'a1',
        state: 'done',
        motion: {
          moving: true,
          facing: 'left',
          held: false,
          ...NO_MOVE,
          x: 10,
        },
      },
    ],
    [
      'a motion without the move’s fields (Story 4.9)',
      {
        actorId: 'a1',
        state: 'done',
        motion: { moving: true, facing: 'left', held: false },
      },
    ],
    [
      'a motion without move',
      {
        actorId: 'a1',
        state: 'done',
        motion: {
          moving: true,
          facing: 'left',
          held: false,
          step: 0,
          progress: 0,
        },
      },
    ],
    [
      'a motion whose move is no id',
      {
        actorId: 'a1',
        state: 'done',
        motion: {
          moving: true,
          facing: 'left',
          held: false,
          ...NO_MOVE,
          move: 'Dash',
        },
      },
    ],
    [
      'a motion with a negative step',
      {
        actorId: 'a1',
        state: 'done',
        motion: {
          moving: true,
          facing: 'left',
          held: false,
          ...NO_MOVE,
          step: -1,
        },
      },
    ],
    [
      'a motion with a fractional step',
      {
        actorId: 'a1',
        state: 'done',
        motion: {
          moving: true,
          facing: 'left',
          held: false,
          ...NO_MOVE,
          step: 0.5,
        },
      },
    ],
    [
      'a motion with progress over 1',
      {
        actorId: 'a1',
        state: 'done',
        motion: {
          moving: true,
          facing: 'left',
          held: false,
          ...NO_MOVE,
          progress: 1.01,
        },
      },
    ],
    [
      'a motion with negative progress',
      {
        actorId: 'a1',
        state: 'done',
        motion: {
          moving: true,
          facing: 'left',
          held: false,
          ...NO_MOVE,
          progress: -0.01,
        },
      },
    ],
    [
      'a motion without returning (Story 4.12)',
      {
        actorId: 'a1',
        state: 'done',
        motion: {
          moving: true,
          facing: 'left',
          held: false,
          move: null,
          step: 0,
          progress: 0,
        },
      },
    ],
    [
      'a motion with returning as a string',
      {
        actorId: 'a1',
        state: 'done',
        motion: {
          moving: true,
          facing: 'left',
          held: false,
          ...NO_MOVE,
          returning: 'yes',
        },
      },
    ],
    ['a null motion', { actorId: 'a1', state: 'done', motion: null }],
  ])('rejects %s', (_label, value) => {
    expectRejected(frameActorSchema, value);
  });
});

describe('frameEventSchema', () => {
  it('enter and leave each round-trip alone', () => {
    expectRoundTrip(enterEventSchema, { type: 'enter', actorId: 'a1' });
    expectRoundTrip(leaveEventSchema, { type: 'leave', actorId: 'a1' });
  });

  it.each([
    ['enter', enterEventSchema, { type: 'leave', actorId: 'a1' }],
    ['enter', enterEventSchema, { type: 'enter', actorId: '' }],
    ['enter', enterEventSchema, { type: 'enter', actorId: 'a1', x: 0 }],
    ['leave', leaveEventSchema, { type: 'enter', actorId: 'a1' }],
    ['leave', leaveEventSchema, { type: 'leave' }],
    ['leave', leaveEventSchema, { type: 'leave', actorId: 'a1', x: 0 }],
  ])('%s rejects %o', (_label, schema, value) => {
    expectRejected(schema, value);
  });

  it.each([
    { type: 'enter', actorId: 'a1' },
    { type: 'leave', actorId: 'a1' },
    { type: 'grab', actorId: 'a1', phase: 'begin' },
    { type: 'grab', actorId: 'a1', phase: 'end' },
  ])('round-trips %o', (value) => {
    expectRoundTrip(frameEventSchema, value);
  });

  it('grab (API 1.1, Story 4.4) round-trips alone and in a frame', () => {
    const grab = { type: 'grab', actorId: 'a1', phase: 'begin' };
    expectRoundTrip(grabEventSchema, grab);
    expectRoundTrip(
      stageMessageSchema,
      changed(MESSAGES.frame, ['events', 2], grab),
    );
  });

  it.each([
    [
      'motion (an actor field, not an event)',
      { type: 'motion', actorId: 'a1' },
    ],
    ['no actor', { type: 'enter' }],
    ['an extra field', { type: 'leave', actorId: 'a1', x: 0 }],
    ['a grab with no phase', { type: 'grab', actorId: 'a1' }],
    ['a grab of another phase', { type: 'grab', actorId: 'a1', phase: 'move' }],
    ['a grab with no actor', { type: 'grab', phase: 'begin' }],
    [
      'a grab with where it is',
      { type: 'grab', actorId: 'a1', phase: 'begin', x: 10, y: 20 },
    ],
  ])('rejects %s', (_label, value) => {
    expectRejected(frameEventSchema, value);
  });
});

// Story 4.5: coming close and touching, API 1.1.
describe('proximityEventSchema', () => {
  const NEAR_BEGIN = {
    type: 'proximity',
    actorId: 'a1',
    otherActorId: 'b1',
    phase: 'begin',
    kind: 'near',
  } as const;

  it.each(
    PROXIMITY_PHASES.flatMap((phase) =>
      PROXIMITY_KINDS.map((kind) => ({ ...NEAR_BEGIN, phase, kind })),
    ),
  )('round-trips %o alone, as a frame event and in a frame', (event) => {
    expectRoundTrip(proximityEventSchema, event);
    expectRoundTrip(frameEventSchema, event);
    expectRoundTrip(
      stageMessageSchema,
      changed(MESSAGES.frame, ['events', 2], event),
    );
  });

  it.each<[string, unknown]>([
    ['a pack id', changed(NEAR_BEGIN, ['packId'], 'other-pack')],
    ['a character id', changed(NEAR_BEGIN, ['characterId'], 'probe-a')],
    ['a display name', changed(NEAR_BEGIN, ['displayName'], 'docs')],
    ['a session key', changed(NEAR_BEGIN, ['sessionKey'], 'demo:1')],
    ['a distance', changed(NEAR_BEGIN, ['distance'], 12)],
    ['where it is', changed(NEAR_BEGIN, ['x'], 10)],
    ['no other actor', removed(NEAR_BEGIN, ['otherActorId'])],
    ['an empty other actor', changed(NEAR_BEGIN, ['otherActorId'], '')],
    ['no actor', removed(NEAR_BEGIN, ['actorId'])],
    ['no phase', removed(NEAR_BEGIN, ['phase'])],
    ['another phase', changed(NEAR_BEGIN, ['phase'], 'move')],
    ['another kind', changed(NEAR_BEGIN, ['kind'], 'hit')],
  ])('rejects one with %s', (_label, value) => {
    expectRejected(proximityEventSchema, value);
    expectRejected(frameEventSchema, value);
  });
});

// Story 4.6: hit by something another actor fired, API 1.1.
describe('hitEventSchema', () => {
  const HIT = {
    type: 'hit',
    actorId: 'b1',
    byActorId: 'a1',
    projectile: 'custom',
  } as const;

  it.each(HIT_PROJECTILE_KINDS.map((projectile) => ({ ...HIT, projectile })))(
    'round-trips %o alone and in a frame',
    (event) => {
      expectRoundTrip(hitEventSchema, event);
      expectRoundTrip(
        stageMessageSchema,
        changed(MESSAGES.frame, ['events', 2], event),
      );
    },
  );

  it.each<[string, unknown]>([
    ['a pack id', changed(HIT, ['packId'], 'other-pack')],
    ['a character id', changed(HIT, ['characterId'], 'probe-a')],
    ['the projectiles key', changed(HIT, ['object'], 'zap')],
    ['where it is', changed(HIT, ['x'], 10)],
    ['no one who fired it', removed(HIT, ['byActorId'])],
    ['no projectile', removed(HIT, ['projectile'])],
    ['another projectile', changed(HIT, ['projectile'], 'zap')],
  ])('rejects one with %s', (_label, value) => {
    expectRejected(hitEventSchema, value);
    expectRejected(frameEventSchema, value);
  });
});

// Story 4.10: an actor's state changing (any pack's, its own included),
// API 1.1.
describe('stateBroadcastEventSchema', () => {
  const FAILED = {
    type: 'state-broadcast',
    actorId: 'b1',
    state: 'error',
  } as const;

  it.each(STATE_CODES)(
    'round-trips one with %s alone, as a frame event and in a frame',
    (state) => {
      const event = { ...FAILED, state };
      expectRoundTrip(stateBroadcastEventSchema, event);
      expectRoundTrip(frameEventSchema, event);
      expectRoundTrip(
        stageMessageSchema,
        changed(MESSAGES.frame, ['events', 2], event),
      );
    },
  );

  it.each<[string, unknown]>([
    ['a pack id', changed(FAILED, ['packId'], 'other-pack')],
    ['a character id', changed(FAILED, ['characterId'], 'probe-a')],
    ['a display name', changed(FAILED, ['displayName'], 'docs')],
    ['a session key', changed(FAILED, ['sessionKey'], 'demo:1')],
    ['the state before', changed(FAILED, ['from'], 'working')],
    ['no actor', removed(FAILED, ['actorId'])],
    ['an empty actor', changed(FAILED, ['actorId'], '')],
    ['no state', removed(FAILED, ['state'])],
    ['an unknown state', changed(FAILED, ['state'], 'sleeping')],
  ])('rejects one with %s', (_label, value) => {
    expectRejected(stateBroadcastEventSchema, value);
    expectRejected(frameEventSchema, value);
  });
});

// Story 4.11: one actor did something to another (any pack's), API 1.1.
describe('interactEventSchema', () => {
  const GREET = {
    type: 'interact',
    actorId: 'a1',
    targetId: 'b1',
    kind: 'greet',
    side: 'right',
  } as const;

  it.each(
    INTERACT_KINDS.flatMap((kind) =>
      INTERACT_SIDES.map((side) => ({ ...GREET, kind, side })),
    ),
  )('round-trips %o alone, as a frame event and in a frame', (event) => {
    expectRoundTrip(interactEventSchema, event);
    expectRoundTrip(frameEventSchema, event);
    expectRoundTrip(
      stageMessageSchema,
      changed(MESSAGES.frame, ['events', 2], event),
    );
  });

  it.each<[string, unknown]>([
    ['a pack id', changed(GREET, ['packId'], 'other-pack')],
    ['a character id', changed(GREET, ['characterId'], 'probe-a')],
    ['how far apart', changed(GREET, ['distance'], 10)],
    ['where it is', changed(GREET, ['x'], 10)],
    ['no target', removed(GREET, ['targetId'])],
    ['no side', removed(GREET, ['side'])],
    ['another side', changed(GREET, ['side'], 'up')],
    ['a kind not in the list', changed(GREET, ['kind'], 'hug')],
  ])('rejects one with %s', (_label, value) => {
    expectRejected(interactEventSchema, value);
    expectRejected(frameEventSchema, value);
  });
});
