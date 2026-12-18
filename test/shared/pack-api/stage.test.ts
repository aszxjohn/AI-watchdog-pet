import { describe, expect, it } from 'vitest';
import {
  FACE_DIRECTIONS,
  STAGE_CALL_TYPES,
  stageCallSchema,
  stageFaceCallSchema,
  stageFireCallSchema,
  stageHoldCallSchema,
  stageLogCallSchema,
  stageMoveCallSchema,
} from '../../../src/shared/pack-api';
import { expectRejected, expectRoundTrip } from '../schema-helpers';

/** A valid sample of each `stage.*` call, by type. */
const CALLS = {
  'stage.log': { type: 'stage.log', text: 'hello\nthere' },
  'stage.fire': {
    type: 'stage.fire',
    actorId: 'a1',
    from: { x: -28, y: -70.5 },
    object: 'spark',
    angle: -90,
    target: 'a2',
  },
  'stage.hold': { type: 'stage.hold', actorId: 'a1', on: true },
  'stage.face': { type: 'stage.face', actorId: 'a1', direction: 'left' },
  'stage.move': { type: 'stage.move', actorId: 'a1', move: 'dash' },
} as const;

describe('stage.* calls (Story 3.5)', () => {
  it('lists the five calls a pack sends as messages', () => {
    expect(STAGE_CALL_TYPES).toStrictEqual(Object.keys(CALLS));
    expect(FACE_DIRECTIONS).toStrictEqual(['left', 'right']);
  });

  it.each(Object.entries(CALLS))('round-trips %s', (_type, call) => {
    expectRoundTrip(stageCallSchema, call);
  });

  it('each call has its own schema', () => {
    expectRoundTrip(stageLogCallSchema, CALLS['stage.log']);
    expectRoundTrip(stageFireCallSchema, CALLS['stage.fire']);
    expectRoundTrip(stageHoldCallSchema, CALLS['stage.hold']);
    expectRoundTrip(stageFaceCallSchema, CALLS['stage.face']);
    expectRoundTrip(stageMoveCallSchema, CALLS['stage.move']);
    expectRoundTrip(stageLogCallSchema, { type: 'stage.log', text: '' });
  });

  it.each<[string, unknown]>([
    ['no type', { text: 'x' }],
    ['an unknown type', { type: 'stage.random', actorId: 'a1' }],
    ['a draw', { type: 'draw', seq: 0, actors: {} }],
    ['an extra field', { ...CALLS['stage.log'], level: 'warn' }],
    ['a text that is not a string', { type: 'stage.log', text: 1 }],
    ['an empty actor id', { ...CALLS['stage.hold'], actorId: '' }],
    [
      '__proto__ as the actor',
      { ...CALLS['stage.hold'], actorId: '__proto__' },
    ],
    [
      'an actor id over 64',
      { ...CALLS['stage.hold'], actorId: 'a'.repeat(65) },
    ],
    ['a hold that is not a boolean', { ...CALLS['stage.hold'], on: 1 }],
    ['an unknown direction', { ...CALLS['stage.face'], direction: 'up' }],
    ['a fire at no actor id', { ...CALLS['stage.fire'], target: '' }],
    ['a fire at null', { ...CALLS['stage.fire'], target: null }],
    ['an object that is not a string', { ...CALLS['stage.fire'], object: 1 }],
    ['an angle that is not a number', { ...CALLS['stage.fire'], angle: '90' }],
    ['an infinite angle', { ...CALLS['stage.fire'], angle: Infinity }],
    ['a fire with an extra field', { ...CALLS['stage.fire'], speed: 900 }],
  ])('rejects %s', (_label, value) => {
    expectRejected(stageCallSchema, value);
  });
});

// Story 4.6: what stage.fire takes.
describe('I/O matrix', () => {
  const FIRE = {
    type: 'stage.fire',
    actorId: 'a1',
    from: { x: 0, y: -60 },
  } as const;

  it.each<[string, unknown]>([
    ['照面向: from alone', FIRE],
    ['照角度: an angle', { ...FIRE, angle: 90 }],
    ['朝目標: a target', { ...FIRE, target: 'b1' }],
    [
      '通用物件: an object that is no key of the pack, not even an id,',
      { ...FIRE, object: 'No Such Thing' },
    ],
  ])('%s is a valid call', (_label, call) => {
    expectRoundTrip(stageCallSchema, call);
  });

  it.each<[string, unknown]>([
    ['none', undefined],
    ['null', null],
    ['no y', { x: 1 }],
    ['NaN', { x: NaN, y: 0 }],
    ['an infinity', { x: 0, y: Infinity }],
    ['a string', '0,0'],
    ['a string in it', { x: '1', y: 0 }],
    ['an extra field', { x: 1, y: 2, z: 3 }],
  ])('沒帶 from: a from that is %s is no valid call', (_label, from) => {
    const { from: _from, ...rest } = FIRE;
    expectRejected(
      stageCallSchema,
      from === undefined ? rest : { ...rest, from },
    );
  });
});

// Story 4.9: what stage.move takes.
describe('I/O matrix', () => {
  const MOVE = CALLS['stage.move'];

  it.each<[string, unknown]>([
    ['包觸發: a move key', MOVE],
    ['停止: null', { ...MOVE, move: null }],
    [
      '不認得的招式: a key that is an id but no move of the character',
      { ...MOVE, move: 'no-such-move' },
    ],
  ])('%s is a valid call', (_label, call) => {
    expectRoundTrip(stageCallSchema, call);
  });

  it.each<[string, unknown]>([
    ['no move', { type: 'stage.move', actorId: 'a1' }],
    ['a key that is no id', { ...MOVE, move: 'Dash' }],
    ['a key that is not a string', { ...MOVE, move: 1 }],
    ['no actor', { type: 'stage.move', move: 'dash' }],
    ['an extra field', { ...MOVE, segments: [] }],
  ])('a move with %s is no valid call', (_label, call) => {
    expectRejected(stageCallSchema, call);
  });
});
