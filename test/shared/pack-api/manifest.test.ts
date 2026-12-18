import { describe, expect, it } from 'vitest';
import {
  assetSchema,
  CHARACTER_HEIGHT_MAX,
  entryPathSchema,
  type LocalBox,
  localBoxSchema,
  localPointSchema,
  MANIFEST_CHARACTERS_MAX,
  manifestSchema,
  MOVE_DISTANCE_MAX,
  MOVE_SEGMENT_SECONDS_MAX,
  MOVE_SEGMENT_SECONDS_MIN,
  MOVE_SEGMENTS_MAX,
  MOVE_SPEED_MAX,
  moveOf,
  MOVES_MAX,
  NEAR_BOXES_MAX,
  type PackApiIssueRule,
  packIdSchema,
  packPathSchema,
  PACK_VERSION_MAX_LENGTH,
  packVersionSchema,
  PROJECTILE_RANGE_MAX,
  PROJECTILE_RANGE_MIN,
  PROJECTILE_SPEED_MAX,
  PROJECTILE_SPEED_MIN,
  projectileOf,
} from '../../../src/shared/pack-api';
import { expectRejected, expectRoundTrip } from '../schema-helpers';
import { expectRuleIssue, ruleIssues } from './issues';
import {
  changed,
  MINIMAL_MANIFEST,
  PROBE_A,
  removed,
  SAMPLE_MANIFEST,
  type SamplePath,
  withProtoKey,
} from './samples';

const A = ['characters', 0] as const;
const B = ['characters', 1] as const;

/** SAMPLE_MANIFEST with the value at `path` set to `value`. */
function manifestWith(path: SamplePath, value: unknown): unknown {
  return changed(SAMPLE_MANIFEST, path, value);
}

/** `count` valid `near` boxes side by side (Story 4.5). */
function nearBoxes(count: number): LocalBox[] {
  return Array.from({ length: count }, (_, i) => ({
    x: -40 * (i + 1),
    y: -100,
    width: 40,
    height: 100,
  }));
}

describe('I/O matrix', () => {
  it('完整 manifest: the two-character sample with every parameter type passes', () => {
    const types = SAMPLE_MANIFEST.characters.flatMap((c) =>
      c.params.map((p) => p.type),
    );
    expect(SAMPLE_MANIFEST.characters).toHaveLength(2);
    expect(new Set(types)).toStrictEqual(
      new Set(['bool', 'int', 'number', 'choice', 'asset']),
    );
    expectRoundTrip(manifestSchema, SAMPLE_MANIFEST);
  });

  it.each<[string, SamplePath, unknown, PackApiIssueRule, SamplePath]>([
    [
      'an asset option',
      [...B, 'params', 3, 'options', 1],
      'body-stripes',
      'missing-asset-option',
      [...B, 'params', 3, 'options', 1],
    ],
    [
      'an asset default (and option)',
      [...B, 'params', 3],
      {
        key: 'skin',
        label: '外觀',
        type: 'asset',
        options: ['body-plain', 'body-stripes'],
        default: 'body-stripes',
      },
      'missing-asset-default',
      [...B, 'params', 3, 'default'],
    ],
    [
      'a projectile',
      ['projectiles', 'zap'],
      'bolt',
      'missing-projectile-asset',
      ['projectiles', 'zap'],
    ],
    [
      'a projectile with its speed',
      ['projectiles', 'zap'],
      { asset: 'bolt', speed: 900 },
      'missing-projectile-asset',
      ['projectiles', 'zap', 'asset'],
    ],
  ])(
    '參照不存在: %s naming a key not in assets is rejected',
    (_label, path, value, rule, issuePath) => {
      expectRuleIssue(manifestSchema, manifestWith(path, value), rule, [
        ...issuePath,
      ]);
    },
  );

  it('參照不存在: an asset parameter on a manifest with no assets is rejected for its options and default only', () => {
    const manifest = removed(changed(SAMPLE_MANIFEST, ['assets'], {}), [
      'projectiles',
    ]);
    const skin = [...B, 'params', 3];
    expect(ruleIssues(manifestSchema, manifest)).toStrictEqual([
      { rule: 'missing-asset-option', path: [...skin, 'options', 0] },
      { rule: 'missing-asset-option', path: [...skin, 'options', 1] },
      { rule: 'missing-asset-default', path: [...skin, 'default'] },
    ]);
  });

  it.each<[string, SamplePath, unknown, PackApiIssueRule, SamplePath]>([
    [
      'a character id',
      [...B, 'id'],
      'probe-a',
      'duplicate-character-id',
      ['characters', 1, 'id'],
    ],
    [
      'a parameter key within one character',
      [...B, 'params', 1, 'key'],
      'blink-every',
      'duplicate-param-key',
      [...B, 'params', 1, 'key'],
    ],
    [
      'a state',
      [...A, 'states'],
      ['thinking', 'working', 'thinking', 'waiting'],
      'duplicate-state',
      [...A, 'states', 2],
    ],
  ])('重複: %s twice is rejected', (_label, path, value, rule, issuePath) => {
    expectRuleIssue(manifestSchema, manifestWith(path, value), rule, [
      ...issuePath,
    ]);
  });

  it('重複: the same parameter key on two characters is fine', () => {
    expectRoundTrip(
      manifestSchema,
      manifestWith([...B, 'params', 0, 'key'], 'glow'),
    );
  });

  it.each<[string, Record<string, string>, PackApiIssueRule]>([
    [
      'a key that is in states',
      { thinking: 'waiting' },
      'fallback-key-in-states',
    ],
    [
      'a value that is not in states',
      { done: 'error' },
      'fallback-value-not-in-states',
    ],
    [
      'a value that is another missing state',
      { done: 'idle' },
      'fallback-value-not-in-states',
    ],
  ])('fallback: %s is rejected', (_label, fallback, rule) => {
    const [key] = Object.keys(fallback);
    expectRuleIssue(
      manifestSchema,
      manifestWith([...A, 'fallback'], fallback),
      rule,
      [...A, 'fallback', key],
    );
  });

  it.each([
    ['an unknown state as a key', { sleeping: 'waiting' }],
    ['an unknown state as a value', { done: 'sleeping' }],
    ['a list', ['waiting']],
  ])('fallback: %s is rejected', (_label, fallback) => {
    expectRejected(manifestSchema, manifestWith([...A, 'fallback'], fallback));
  });

  it.each([
    ['inPool', { inPool: false }],
    ['badges', { badges: true }],
    ['an unknown field', { scale: 1, speed: 'fast' }],
  ])('defaults: a character default for %s is rejected', (_label, defaults) => {
    expectRejected(manifestSchema, manifestWith([...B, 'defaults'], defaults));
  });

  it.each<[string, SamplePath, string]>([
    ['two assets', ['assets', 'spark', 'path'], 'IMG/Body-Plain.png'],
    ['an asset and the entry', ['assets', 'spark', 'path'], 'Dist/Entry.js'],
  ])(
    '大小寫衝突: %s whose paths differ only in case are rejected, at the later one',
    (_label, path, value) => {
      const manifest = manifestWith(path, value);
      expect(
        ruleIssues(manifestSchema, manifest).filter(
          (issue) => issue.rule === 'pack-path-case-conflict',
        ),
      ).toStrictEqual([{ rule: 'pack-path-case-conflict', path: [...path] }]);
    },
  );

  it('大小寫衝突: two asset keys with the same path, case and all, are fine', () => {
    expectRoundTrip(
      manifestSchema,
      manifestWith(['assets', 'spark', 'path'], 'img/body-plain.png'),
    );
  });

  it('defaults: scale and part of wander are accepted', () => {
    expectRoundTrip(
      manifestSchema,
      manifestWith([...A, 'defaults'], {
        scale: 2,
        wander: { enabled: false },
      }),
    );
  });
});

// Story 4.5: a character's near area.
describe('I/O matrix', () => {
  it.each<[string, unknown, SamplePath]>([
    ['an empty near', [], [...A, 'near']],
    [
      `a near of more than ${NEAR_BOXES_MAX} boxes`,
      nearBoxes(NEAR_BOXES_MAX + 1),
      [...A, 'near'],
    ],
    [
      'a near box of width 0',
      [{ x: -40, y: -100, width: 0, height: 100 }],
      [...A, 'near', 0, 'width'],
    ],
    [
      'a near box of negative height',
      [...nearBoxes(1), { x: -80, y: -100, width: 40, height: -1 }],
      [...A, 'near', 1, 'height'],
    ],
  ])(
    'manifest 不合規: %s is rejected, its one issue pointing at it',
    (_label, near, path) => {
      const result = manifestSchema.safeParse(
        manifestWith([...A, 'near'], near),
      );
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((issue) => issue.path)).toStrictEqual([
        path,
      ]);
    },
  );
});

describe('manifestSchema', () => {
  it.each([
    ['the minimal manifest', MINIMAL_MANIFEST],
    [
      'the most characters',
      changed(
        MINIMAL_MANIFEST,
        ['characters'],
        Array.from({ length: MANIFEST_CHARACTERS_MAX }, (_, i) => ({
          ...MINIMAL_MANIFEST.characters[0],
          id: `c${i}`,
        })),
      ),
    ],
    [
      'the tallest character',
      changed(
        MINIMAL_MANIFEST,
        ['characters', 0, 'height'],
        CHARACTER_HEIGHT_MAX,
      ),
    ],
    ['an empty fallback', manifestWith([...A, 'fallback'], {})],
    ['no projectiles', removed(SAMPLE_MANIFEST, ['projectiles'])],
    ['no fallback', removed(SAMPLE_MANIFEST, [...A, 'fallback'])],
    ['advancedBitmap false', manifestWith([...A, 'advancedBitmap'], false)],
    [
      'an asset used only as a projectile',
      manifestWith(['projectiles', 'zap'], 'sheet'),
    ],
    [
      'negative and fractional coordinates',
      manifestWith([...A, 'anchor'], { x: -0.5, y: -130.25 }),
    ],
    ['no near', removed(SAMPLE_MANIFEST, [...B, 'near'])],
    ['a near of one box', manifestWith([...A, 'near'], nearBoxes(1))],
    [
      `a near of ${NEAR_BOXES_MAX} boxes`,
      manifestWith([...A, 'near'], nearBoxes(NEAR_BOXES_MAX)),
    ],
    [
      'a near box wholly outside the bounds',
      manifestWith([...A, 'near'], [{ x: 500, y: 500, width: 1, height: 1 }]),
    ],
  ])('round-trips %s', (_label, value) => {
    expectRoundTrip(manifestSchema, value);
  });

  it.each<[string, unknown]>([
    ['no characters', changed(SAMPLE_MANIFEST, ['characters'], [])],
    [
      'too many characters',
      changed(
        MINIMAL_MANIFEST,
        ['characters'],
        Array.from({ length: MANIFEST_CHARACTERS_MAX + 1 }, (_, i) => ({
          ...MINIMAL_MANIFEST.characters[0],
          id: `c${i}`,
        })),
      ),
    ],
    ['a bad pack id', manifestWith(['id'], 'Sample')],
    ['an empty name', manifestWith(['name'], '')],
    ['a 65-character name', manifestWith(['name'], 'x'.repeat(65))],
    ['a bad version', manifestWith(['version'], '1.4')],
    ['a bad apiVersion', manifestWith(['apiVersion'], '1')],
    ['an entry that is not .js', manifestWith(['entry'], 'dist/entry.mjs')],
    ['an unknown top-level field', manifestWith(['author'], 'x')],
    ['no entry', removed(SAMPLE_MANIFEST, ['entry'])],
    ['no assets', removed(SAMPLE_MANIFEST, ['assets'])],
    [
      'a bad asset key',
      manifestWith(['assets', 'Body'], { kind: 'image', path: 'a.png' }),
    ],
    ['a bad asset', manifestWith(['assets', 'spark', 'kind'], 'sound')],
    ['a bad projectile id', manifestWith(['projectiles', 'Zap'], 'spark')],
    ['a projectile set to undefined', manifestWith(['projectiles'], undefined)],
    ['a bad character id', manifestWith([...A, 'id'], 'Probe')],
    ['an empty character name', manifestWith([...A, 'name'], '')],
    ['a height of 0', manifestWith([...A, 'height'], 0)],
    [
      'a height above the most',
      manifestWith([...A, 'height'], CHARACTER_HEIGHT_MAX + 1),
    ],
    ['an infinite height', manifestWith([...A, 'height'], Infinity)],
    ['no states', manifestWith([...A, 'states'], [])],
    ['an unknown state', manifestWith([...A, 'states'], ['sleeping'])],
    ['no params list', removed(SAMPLE_MANIFEST, [...A, 'params'])],
    ['a bad parameter', manifestWith([...A, 'params', 0, 'type'], 'color')],
    ['no hitbox', removed(SAMPLE_MANIFEST, [...A, 'hitbox'])],
    ['a hitbox of width 0', manifestWith([...A, 'hitbox', 'width'], 0)],
    ['bounds of negative height', manifestWith([...A, 'bounds', 'height'], -1)],
    ['an infinite anchor', manifestWith([...A, 'anchor', 'y'], -Infinity)],
    ['an anchor with an extra field', manifestWith([...A, 'anchor', 'z'], 0)],
    [
      'advancedBitmap as a string',
      manifestWith([...A, 'advancedBitmap'], 'yes'),
    ],
    ['an unknown character field', manifestWith([...A, 'color'], 'red')],
    ['a list', [SAMPLE_MANIFEST]],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expectRejected(manifestSchema, value);
  });

  it('names each repeat and missing reference by its rule and path', () => {
    const manifest = changed(
      changed(
        changed(SAMPLE_MANIFEST, ['characters', 2], PROBE_A),
        ['projectiles', 'zap'],
        'bolt',
      ),
      [...A, 'fallback', 'done'],
      'error',
    );
    expect(ruleIssues(manifestSchema, manifest)).toStrictEqual([
      { rule: 'duplicate-character-id', path: ['characters', 2, 'id'] },
      {
        rule: 'fallback-value-not-in-states',
        path: [...A, 'fallback', 'done'],
      },
      { rule: 'missing-projectile-asset', path: ['projectiles', 'zap'] },
    ]);
  });

  it.each<[string, SamplePath, unknown]>([
    ['assets', ['assets'], { kind: 'image', path: 'img/x.png' }],
    ['projectiles', ['projectiles'], 'spark'],
    ['a fallback', [...A, 'fallback'], 'waiting'],
  ])(
    'rejects %s with a __proto__ key as reserved-key',
    (_label, path, value) => {
      let record: unknown = SAMPLE_MANIFEST;
      for (const step of path) {
        record = (record as Record<string | number, unknown>)[step];
      }
      const manifest = manifestWith(
        path,
        withProtoKey(record as object, value),
      );
      expectRuleIssue(manifestSchema, manifest, 'reserved-key', [...path]);
    },
  );

  it.each([
    ['equal to the bounds', { x: -60, y: -140, width: 120, height: 140 }],
    ['touching the left edge', { x: -60, y: -110, width: 60, height: 110 }],
  ])('accepts a hitbox %s', (_label, hitbox) => {
    expectRoundTrip(manifestSchema, manifestWith([...A, 'hitbox'], hitbox));
  });

  it.each([
    ['past the left edge', { x: -61, y: -110, width: 60, height: 110 }],
    ['past the right edge', { x: 1, y: -110, width: 60, height: 110 }],
    ['past the top', { x: -30, y: -141, width: 60, height: 110 }],
    ['below the feet', { x: -30, y: -110, width: 60, height: 111 }],
    ['wholly outside', { x: 100, y: 100, width: 1, height: 1 }],
  ])('rejects a hitbox %s of the bounds', (_label, hitbox) => {
    expectRuleIssue(
      manifestSchema,
      manifestWith([...A, 'hitbox'], hitbox),
      'hitbox-outside-bounds',
      [...A, 'hitbox'],
    );
  });

  it.each<[string, SamplePath]>([
    ['a pack name', ['name']],
    ['a character name', [...A, 'name']],
  ])('rejects %s of only white space as blank-label', (_label, path) => {
    for (const blank of ['  ', '\u3000', '\t']) {
      expectRuleIssue(
        manifestSchema,
        manifestWith(path, blank),
        'blank-label',
        [...path],
      );
    }
  });

  it.each([
    ['all digits', '123', 'pack-id-all-digits'],
    ['0x', '0x', 'pack-id-hex-prefix'],
    ['a 0x prefix', '0x1f', 'pack-id-hex-prefix'],
    ['con', 'con', 'pack-id-device-name'],
  ] as const)('rejects a pack id that is %s as %s', (_label, id, rule) => {
    expectRuleIssue(manifestSchema, manifestWith(['id'], id), rule, ['id']);
  });

  it('allows the ids a pack id may not be on characters and asset keys', () => {
    const manifest = changed(
      changed(
        changed(SAMPLE_MANIFEST, [...A, 'id'], '123'),
        [...B, 'id'],
        'con',
      ),
      ['assets', '0x1f'],
      { kind: 'image', path: 'img/x.png' },
    );
    expectRoundTrip(manifestSchema, manifest);
  });
});

describe('packIdSchema', () => {
  it.each(['ab', 'a1', '1a', '1-2', 'x0', '0y', 'com10', 'con1', 'lpt'])(
    'accepts %s',
    (id) => {
      expectRoundTrip(packIdSchema, id);
    },
  );

  it.each<[string, PackApiIssueRule]>([
    ['00', 'pack-id-all-digits'],
    ['123', 'pack-id-all-digits'],
    ['1'.repeat(64), 'pack-id-all-digits'],
    ['0x', 'pack-id-hex-prefix'],
    ['0x1', 'pack-id-hex-prefix'],
    ['0xzz', 'pack-id-hex-prefix'],
    ['0x-a', 'pack-id-hex-prefix'],
    ['con', 'pack-id-device-name'],
    ['prn', 'pack-id-device-name'],
    ['aux', 'pack-id-device-name'],
    ['nul', 'pack-id-device-name'],
    ['com0', 'pack-id-device-name'],
    ['com1', 'pack-id-device-name'],
    ['com9', 'pack-id-device-name'],
    ['lpt0', 'pack-id-device-name'],
    ['lpt1', 'pack-id-device-name'],
    ['lpt9', 'pack-id-device-name'],
  ])('rejects %s as %s', (id, rule) => {
    expectRuleIssue(packIdSchema, id, rule, []);
  });

  it.each([
    ['not an id', 'Con'],
    ['one character', '0'],
    ['empty', ''],
  ])('rejects %s', (_label, id) => {
    expectRejected(packIdSchema, id);
  });
});

describe('packVersionSchema', () => {
  it.each(['0.0.0', '1.4.0', '10.20.300', '2026.11.13'])(
    'round-trips %s',
    (version) => {
      expectRoundTrip(packVersionSchema, version);
    },
  );

  it('takes up to PACK_VERSION_MAX_LENGTH (32) characters', () => {
    expect(PACK_VERSION_MAX_LENGTH).toBe(32);
    const longest = `1.0.${'9'.repeat(PACK_VERSION_MAX_LENGTH - 4)}`;
    expect(longest).toHaveLength(32);
    expectRoundTrip(packVersionSchema, longest);
    expectRejected(packVersionSchema, `${longest}9`);
    expectRejected(packVersionSchema, `1.0.${'9'.repeat(400)}`);
  });

  it.each([
    ['two parts', '1.4'],
    ['four parts', '1.4.0.0'],
    ['a prerelease', '1.4.0-beta.1'],
    ['build metadata', '1.4.0+abc'],
    ['a leading zero', '01.4.0'],
    ['a leading v', 'v1.4.0'],
    ['a slash', '1/4/0'],
    ['empty', ''],
    ['a number', 1.4],
  ])('rejects %s', (_label, version) => {
    expectRejected(packVersionSchema, version);
  });
});

describe('pack paths', () => {
  it.each([
    'a.png',
    'img/sheet.json',
    'img/a.b/c.png',
    'x',
    'Img/A_b-C.PNG',
    'img/a..png',
    '.hidden/a.png',
    '.hidden.png',
    'img/.a.b-c_d',
    'img/com10.png',
    'console.js',
    'img/.con.png',
    'auxiliary/a.png',
  ])('a pack path may be %s', (path) => {
    expectRoundTrip(packPathSchema, path);
  });

  it.each([
    ['empty', ''],
    ['a leading /', '/img/a.png'],
    ['a trailing /', 'img/'],
    ['a .. segment', 'img/../a.png'],
    ['a leading ..', '../a.png'],
    ['a drive letter', 'C:/x.js'],
    ['a backslash', 'img\\a.png'],
    ['a leading ./', './a.js'],
    ['a doubled /', 'a//b.js'],
    ['a . segment', 'a/./b.js'],
    ['a name ending in .', 'a.'],
    ['a name of only dots', '...'],
    ['a folder ending in .', 'img/a./b.png'],
    ['a NUL', 'a\0.png'],
    ['a control character', 'a\n.png'],
    ['a #', 'a#b.png'],
    ['a ?', 'a?b.png'],
    ['a %', 'a%2e.png'],
    ['a space', 'a b.png'],
    ['a non-ASCII letter', '圖/a.png'],
  ])('a pack path may not have %s', (_label, path) => {
    expectRuleIssue(packPathSchema, path, 'invalid-pack-path', []);
  });

  it.each([
    'con',
    'con.png',
    'img/NUL.js',
    'aux/a.png',
    'img/Prn.sheet.json',
    'com0.png',
    'img/lpt9',
    'COM1.js',
  ])(
    'a pack path may not have a Windows device name before a segment’s first . (%s)',
    (path) => {
      expect(ruleIssues(packPathSchema, path)).toStrictEqual([
        { rule: 'pack-path-device-name', path: [] },
      ]);
    },
  );

  it('an entry may not be named after a Windows device either', () => {
    expectRuleIssue(entryPathSchema, 'nul.js', 'pack-path-device-name', []);
  });

  it('a pack path is a string', () => {
    expectRejected(packPathSchema, 1);
  });

  it.each(['entry.js', 'dist/entry.js', 'a/b/c.min.js'])(
    'an entry may be %s',
    (path) => {
      expectRoundTrip(entryPathSchema, path);
    },
  );

  it.each([
    ['not .js', 'entry.mjs'],
    ['no extension', 'entry'],
    ['.js in the middle', 'entry.js.map'],
  ])('an entry may not be %s', (_label, path) => {
    expectRuleIssue(entryPathSchema, path, 'entry-not-js', []);
  });

  it.each([
    ['a leading /', '/entry.js'],
    ['a .. segment', '../entry.js'],
    ['a drive letter', 'C:/x.js'],
  ])('an entry may not have %s', (_label, path) => {
    expectRuleIssue(entryPathSchema, path, 'invalid-pack-path', []);
  });
});

describe('assetSchema', () => {
  it.each([
    { kind: 'image', path: 'img/a.png' },
    { kind: 'spritesheet', path: 'img/a.json' },
  ])('round-trips %o', (value) => {
    expectRoundTrip(assetSchema, value);
  });

  it.each([
    ['an unknown kind', { kind: 'sound', path: 'a.wav' }],
    ['a bad path', { kind: 'image', path: '../a.png' }],
    ['no path', { kind: 'image' }],
    ['an extra field', { kind: 'image', path: 'a.png', width: 10 }],
  ])('rejects %s', (_label, value) => {
    expectRejected(assetSchema, value);
  });
});

describe('local geometry', () => {
  it('round-trips a box and a point', () => {
    expectRoundTrip(localBoxSchema, { x: -1.5, y: -2, width: 0.5, height: 3 });
    expectRoundTrip(localPointSchema, { x: 0, y: -120 });
  });

  it.each([
    ['width 0', { x: 0, y: 0, width: 0, height: 1 }],
    ['negative height', { x: 0, y: 0, width: 1, height: -1 }],
    ['an infinite x', { x: Infinity, y: 0, width: 1, height: 1 }],
    ['NaN y', { x: 0, y: Number.NaN, width: 1, height: 1 }],
    ['no height', { x: 0, y: 0, width: 1 }],
    ['an extra field', { x: 0, y: 0, width: 1, height: 1, r: 0 }],
  ])('a box rejects %s', (_label, value) => {
    expectRejected(localBoxSchema, value);
  });

  it.each([
    ['no y', { x: 0 }],
    ['an infinite y', { x: 0, y: Infinity }],
    ['an extra field', { x: 0, y: 0, z: 0 }],
  ])('a point rejects %s', (_label, value) => {
    expectRejected(localPointSchema, value);
  });
});

// Story 4.6: a projectile with how fast and how far it flies.
describe('I/O matrix', () => {
  const ZAP = ['projectiles', 'zap'] as const;

  it.each<[string, unknown]>([
    ['an asset key', 'spark'],
    ['an object with only its asset', { asset: 'spark' }],
    [
      'an object with the lowest speed and range',
      {
        asset: 'spark',
        speed: PROJECTILE_SPEED_MIN,
        range: PROJECTILE_RANGE_MIN,
      },
    ],
    [
      'an object with the highest speed and range',
      {
        asset: 'spark',
        speed: PROJECTILE_SPEED_MAX,
        range: PROJECTILE_RANGE_MAX,
      },
    ],
  ])('manifest 兩種寫法: %s is taken', (_label, value) => {
    expectRoundTrip(manifestSchema, manifestWith(ZAP, value));
  });

  it.each<[string, unknown, string, SamplePath]>([
    [
      'a speed over the most',
      { asset: 'spark', speed: PROJECTILE_SPEED_MAX + 1 },
      'too_big',
      [...ZAP, 'speed'],
    ],
    [
      'a speed under the least',
      { asset: 'spark', speed: PROJECTILE_SPEED_MIN - 1 },
      'too_small',
      [...ZAP, 'speed'],
    ],
    [
      'a range over the most',
      { asset: 'spark', range: PROJECTILE_RANGE_MAX + 1 },
      'too_big',
      [...ZAP, 'range'],
    ],
    [
      'a range under the least',
      { asset: 'spark', range: PROJECTILE_RANGE_MIN - 1 },
      'too_small',
      [...ZAP, 'range'],
    ],
    ['no asset', { speed: 900 }, 'invalid_union', ZAP],
    ['an extra field', { asset: 'spark', arc: 1 }, 'unrecognized_keys', ZAP],
  ])(
    'manifest 兩種寫法: %s is rejected, naming the field',
    (_label, value, code, path) => {
      const result = manifestSchema.safeParse(manifestWith(ZAP, value));
      expect(
        result.error?.issues.map((issue) => [issue.code, issue.path]),
      ).toStrictEqual([[code, path]]);
    },
  );

  it('manifest 兩種寫法: projectileOf gives both in the long form, and nothing for a name that is not one of the manifest’s own keys', () => {
    const projectiles = {
      zap: 'spark',
      bolt: { asset: 'sheet', speed: 900 },
    };

    expect(projectileOf({ projectiles }, 'zap')).toStrictEqual({
      asset: 'spark',
    });
    expect(projectileOf({ projectiles }, 'bolt')).toStrictEqual({
      asset: 'sheet',
      speed: 900,
    });
    for (const key of ['spark', 'constructor', '__proto__', '']) {
      expect(projectileOf({ projectiles }, key), key).toBeUndefined();
    }
    expect(projectileOf({}, 'zap')).toBeUndefined();
  });
});

// Story 4.9: a character's moves.
describe('I/O matrix', () => {
  const MOVES = [...A, 'moves'] as const;
  const DASH = [...MOVES, 'dash'] as const;
  const HOLD = { type: 'hold', duration: 0.5 } as const;
  const LINE = { type: 'line', dx: 300, duration: 0.4 } as const;

  /** `count` valid moves, `m0`, `m1` and on, of one hold each. */
  function moves(count: number): Record<string, unknown> {
    return Object.fromEntries(
      Array.from({ length: count }, (_, i) => [`m${i}`, [HOLD]]),
    );
  }

  it.each<[string, unknown]>([
    ['舊包: no moves', removed(SAMPLE_MANIFEST, MOVES)],
    [
      'every kind of segment and easing',
      manifestWith(MOVES, {
        dash: [
          HOLD,
          LINE,
          { type: 'line', dx: -40, dy: 20, duration: 1, easing: 'linear' },
          { type: 'line', dx: 100, duration: 1, easing: 'in' },
          { type: 'line', dx: 100, dy: -50, duration: 1, easing: 'out' },
          { type: 'line', dx: 0, duration: 1, easing: 'in-out' },
        ],
      }),
    ],
    [`${MOVES_MAX} moves`, manifestWith(MOVES, moves(MOVES_MAX))],
    [
      `a move of ${MOVE_SEGMENTS_MAX} segments`,
      manifestWith(MOVES, { dash: Array(MOVE_SEGMENTS_MAX).fill(HOLD) }),
    ],
    [
      'the shortest and the longest segment',
      manifestWith(MOVES, {
        dash: [
          { type: 'hold', duration: MOVE_SEGMENT_SECONDS_MIN },
          { type: 'hold', duration: MOVE_SEGMENT_SECONDS_MAX },
        ],
      }),
    ],
    [
      'a line exactly as far as the most, dx and dy together',
      manifestWith(MOVES, {
        dash: [{ type: 'line', dx: -900, dy: 1200, duration: 1 }],
      }),
    ],
    [
      'a line exactly as fast as the most',
      manifestWith(MOVES, {
        dash: [
          {
            type: 'line',
            dx: MOVE_SPEED_MAX * MOVE_SEGMENT_SECONDS_MIN,
            duration: MOVE_SEGMENT_SECONDS_MIN,
          },
        ],
      }),
    ],
  ])('宣告招式: %s is taken', (_label, manifest) => {
    expectRoundTrip(manifestSchema, manifest);
  });

  it.each<[string, unknown, PackApiIssueRule, SamplePath]>([
    [
      `${MOVES_MAX + 1} moves`,
      moves(MOVES_MAX + 1),
      'too-many-moves',
      [...MOVES],
    ],
    [
      `${MOVES_MAX + 2} moves, integer-like keys among them`,
      {
        ...moves(MOVES_MAX),
        '70': [HOLD],
        '12': [HOLD],
      },
      'too-many-moves',
      [...MOVES],
    ],
    [
      'a line farther than the most',
      { dash: [HOLD, { type: 'line', dx: 900, dy: 1201, duration: 30 }] },
      'move-too-far',
      [...DASH, 1],
    ],
    [
      'a line faster than the most on average',
      {
        dash: [{ type: 'line', dx: -201, duration: MOVE_SEGMENT_SECONDS_MIN }],
      },
      'move-too-fast',
      [...DASH, 0],
    ],
    [
      'a line faster than the most by its dy',
      { dash: [{ type: 'line', dx: 0, dy: 1001, duration: 0.5 }] },
      'move-too-fast',
      [...DASH, 0],
    ],
  ])(
    '宣告超過上限: %s is rejected, naming the moves, or the move and segment',
    (_label, value, rule, path) => {
      const manifest = manifestWith(MOVES, value);
      expectRuleIssue(manifestSchema, manifest, rule, [...path]);
      expect(ruleIssues(manifestSchema, manifest)).toHaveLength(1);
    },
  );

  it('宣告超過上限: a line both too far and too fast has both issues', () => {
    expect(
      ruleIssues(
        manifestSchema,
        manifestWith(MOVES, {
          dash: [{ type: 'line', dx: MOVE_DISTANCE_MAX + 1, duration: 0.5 }],
        }),
      ).map((issue) => issue.rule),
    ).toStrictEqual(['move-too-far', 'move-too-fast']);
  });

  it.each<[string, unknown, string, SamplePath]>([
    ['a move of no segment', { dash: [] }, 'too_small', DASH],
    [
      `a move of ${MOVE_SEGMENTS_MAX + 1} segments`,
      { dash: Array(MOVE_SEGMENTS_MAX + 1).fill(HOLD) },
      'too_big',
      DASH,
    ],
    [
      'a segment shorter than the least',
      { dash: [{ type: 'hold', duration: MOVE_SEGMENT_SECONDS_MIN - 0.01 }] },
      'too_small',
      [...DASH, 0, 'duration'],
    ],
    [
      'a segment longer than the most',
      { dash: [{ ...LINE, duration: MOVE_SEGMENT_SECONDS_MAX + 0.01 }] },
      'too_big',
      [...DASH, 0, 'duration'],
    ],
    [
      'an unknown easing',
      { dash: [{ ...LINE, easing: 'bounce' }] },
      'invalid_value',
      [...DASH, 0, 'easing'],
    ],
    [
      'an unknown kind of segment (no arcs or jumps)',
      { dash: [{ type: 'arc', dx: 10, duration: 1 }] },
      'invalid_union',
      [...DASH, 0, 'type'],
    ],
    [
      'a line with no dx',
      { dash: [{ type: 'line', duration: 1 }] },
      'invalid_type',
      [...DASH, 0, 'dx'],
    ],
    [
      'a hold with a dx',
      { dash: [{ ...HOLD, dx: 10 }] },
      'unrecognized_keys',
      [...DASH, 0],
    ],
    [
      'a key that is no id',
      { Dash: [HOLD] },
      'invalid_key',
      [...MOVES, 'Dash'],
    ],
  ])(
    '宣告超過上限: %s is rejected, naming the field',
    (_label, value, code, path) => {
      const result = manifestSchema.safeParse(manifestWith(MOVES, value));
      expect(
        result.error?.issues.map((issue) => [issue.code, issue.path]),
      ).toStrictEqual([[code, path]]);
    },
  );

  it('a __proto__ move is rejected', () => {
    expectRuleIssue(
      manifestSchema,
      manifestWith(MOVES, withProtoKey({ dash: [HOLD] }, [HOLD])),
      'reserved-key',
      [...MOVES],
    );
  });

  it('moveOf gives the segments of one of the character’s own moves, and nothing for any other name', () => {
    const character = { moves: { dash: [HOLD, LINE] } };

    expect(moveOf(character, 'dash')).toStrictEqual([HOLD, LINE]);
    for (const key of ['run', 'constructor', '__proto__', '']) {
      expect(moveOf(character, key), key).toBeUndefined();
    }
    expect(moveOf({}, 'dash')).toBeUndefined();
  });
});

// Story 4.12: the move a character runs over and over in a state.
describe('I/O matrix', () => {
  const STATE_MOVES = [...A, 'stateMoves'] as const;
  const HOLD = { type: 'hold', duration: 0.5 } as const;

  /** SAMPLE_MANIFEST whose first character has `dash` and `spin`, and `stateMoves`. */
  function withStateMoves(stateMoves: unknown): unknown {
    return changed(
      manifestWith([...A, 'moves'], { dash: [HOLD], spin: [HOLD] }),
      STATE_MOVES,
      stateMoves,
    );
  }

  it.each<[string, unknown]>([
    [
      '沒有這個欄位: no stateMoves',
      manifestWith([...A, 'moves'], { dash: [HOLD] }),
    ],
    ['沒有這個欄位: no stateMoves, no moves', SAMPLE_MANIFEST],
    ['狀態循環: no state named', withStateMoves({})],
    [
      '狀態循環: two states, one move each',
      withStateMoves({ thinking: 'dash', working: 'spin' }),
    ],
    [
      '狀態循環: two states, the same move',
      withStateMoves({ thinking: 'dash', waiting: 'dash' }),
    ],
  ])('%s is taken', (_label, manifest) => {
    expectRoundTrip(manifestSchema, manifest);
  });

  it.each<[string, unknown, PackApiIssueRule, string]>([
    [
      'a state not in states (one only sent through fallback)',
      { done: 'dash' },
      'state-move-not-in-states',
      'done',
    ],
    [
      'a move not in moves',
      { thinking: 'run' },
      'missing-state-move',
      'thinking',
    ],
    [
      'a move named by an inherited name',
      { thinking: 'constructor' },
      'missing-state-move',
      'thinking',
    ],
  ])(
    '`stateMoves` 寫錯: %s is rejected, naming the state',
    (_label, stateMoves, rule, state) => {
      const manifest = withStateMoves(stateMoves);
      expectRuleIssue(manifestSchema, manifest, rule, [...STATE_MOVES, state]);
      expect(ruleIssues(manifestSchema, manifest)).toHaveLength(1);
    },
  );

  it('`stateMoves` 寫錯: a move for a character with no moves is rejected', () => {
    const manifest = changed(SAMPLE_MANIFEST, STATE_MOVES, {
      thinking: 'dash',
    });
    expectRuleIssue(manifestSchema, manifest, 'missing-state-move', [
      ...STATE_MOVES,
      'thinking',
    ]);
  });

  it.each<[string, unknown, string, SamplePath]>([
    [
      'an unknown state code',
      { sleeping: 'dash' },
      'unrecognized_keys',
      [...STATE_MOVES],
    ],
    [
      'a value that is no id',
      { thinking: 'Dash' },
      'invalid_format',
      [...STATE_MOVES, 'thinking'],
    ],
  ])(
    '`stateMoves` 寫錯: %s is rejected, naming the field',
    (_label, stateMoves, code, path) => {
      const result = manifestSchema.safeParse(withStateMoves(stateMoves));
      expect(
        result.error?.issues.map((issue) => [issue.code, issue.path]),
      ).toContainEqual([code, path]);
    },
  );

  it('`stateMoves` 寫錯: a __proto__ key is rejected', () => {
    expectRuleIssue(
      manifestSchema,
      withStateMoves(withProtoKey({ thinking: 'dash' }, 'dash')),
      'reserved-key',
      [...STATE_MOVES],
    );
  });
});
