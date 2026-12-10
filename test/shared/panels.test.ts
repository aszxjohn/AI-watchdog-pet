import { describe, expect, it } from 'vitest';
import type { SessionKey } from '../../src/shared/detection-events';
import type { CharacterKey } from '../../src/shared/packs';
import {
  characterPageHash,
  MAIN_PANEL_PAGE,
  PANEL_PAGE_IDS,
  PANEL_PAGES,
  panelPageFromHash,
  panelPageHash,
  panelPageIdSchema,
  panelTargetFromHash,
  panelTargetHash,
  sessionPageHash,
} from '../../src/shared/panels';
import { expectRejected, expectRoundTrip } from './schema-helpers';

describe('panel pages', () => {
  it('lists sessions, packs, settings and (Story 5.1) character, with their labels, in menu order', () => {
    expect(PANEL_PAGES).toStrictEqual([
      { id: 'sessions', label: '管理 session' },
      { id: 'packs', label: '角色包' },
      { id: 'settings', label: '舞台設定' },
      { id: 'character', label: '角色編輯' },
    ]);
    expect(PANEL_PAGES.map((page) => page.id)).toStrictEqual([
      ...PANEL_PAGE_IDS,
    ]);
  });

  it('cannot be changed', () => {
    expect(Object.isFrozen(PANEL_PAGES)).toBe(true);
    for (const page of PANEL_PAGES) {
      expect(Object.isFrozen(page)).toBe(true);
    }
  });

  it('has 管理 session as the main panel page', () => {
    expect(MAIN_PANEL_PAGE).toBe('sessions');
  });

  it('uses English codes for ids', () => {
    for (const id of PANEL_PAGE_IDS) {
      expect(id).toMatch(/^[a-z0-9][a-z0-9-]{1,63}$/);
    }
  });
});

describe('panelPageIdSchema', () => {
  it.each(PANEL_PAGE_IDS.map((id) => [id]))('round-trips %j', (id) => {
    expectRoundTrip(panelPageIdSchema, id);
  });

  it.each([
    ['Sessions'],
    ['管理 session'],
    ['editor'],
    [''],
    [' sessions'],
    [null],
    [undefined],
    [0],
    [{ id: 'sessions' }],
  ])('rejects %j', (value) => {
    expectRejected(panelPageIdSchema, value);
  });
});

describe('page hash', () => {
  it.each(PANEL_PAGE_IDS.map((id) => [id]))(
    'round-trips %s through the URL fragment',
    (id) => {
      expect(panelPageHash(id)).toBe(`#/${id}`);
      expect(panelPageFromHash(panelPageHash(id))).toBe(id);
    },
  );

  it.each([
    [''],
    ['#'],
    ['#/'],
    ['#sessions'],
    ['/sessions'],
    ['#/Sessions'],
    ['#/editor'],
    ['#/sessions/'],
    ['#/sessions?x=1'],
    ['#//sessions'],
  ])('reads %j as no page', (hash) => {
    expect(panelPageFromHash(hash)).toBeUndefined();
  });
});

describe('the character editing page (Story 5.1)', () => {
  const KEY: CharacterKey = 'sample-pack/unit-a';

  it('names the character in the fragment: #/character/<packId>/<characterId>', () => {
    expect(characterPageHash(KEY)).toBe('#/character/sample-pack/unit-a');
  });

  it('round-trips a character key through the fragment', () => {
    expect(panelTargetFromHash(characterPageHash(KEY))).toStrictEqual({
      page: 'character',
      character: KEY,
    });
  });

  it('reads #/character alone as the page with no character (the first one is shown)', () => {
    expect(panelTargetFromHash(panelPageHash('character'))).toStrictEqual({
      page: 'character',
    });
  });

  it.each(PANEL_PAGE_IDS.map((id) => [id]))(
    'reads #/%s as that page alone, as panelPageFromHash does',
    (id) => {
      expect(panelTargetFromHash(panelPageHash(id))).toStrictEqual({
        page: id,
      });
    },
  );

  it('answers a frozen target', () => {
    expect(Object.isFrozen(panelTargetFromHash(characterPageHash(KEY)))).toBe(
      true,
    );
    expect(Object.isFrozen(panelTargetFromHash('#/packs'))).toBe(true);
  });

  it('leaves panelPageFromHash as it was: a fragment naming a character is not a page there', () => {
    expect(panelPageFromHash(characterPageHash(KEY))).toBeUndefined();
  });

  it.each([
    [''],
    ['#/editor'],
    ['#/character/'],
    ['#/character/sample-pack'],
    ['#/character/sample-pack/'],
    ['#/character//unit-a'],
    ['#/character/sample-pack/unit-a/'],
    ['#/character/sample-pack/unit-a/x'],
    ['#/character/Sample-pack/unit-a'],
    ['#/character/123/unit-a'],
    ['#/character/sample-pack/unit-a?x=1'],
    ['#/character/sample-pack%2Funit-a'],
    ['#/packs/sample-pack/unit-a'],
    ['#character/sample-pack/unit-a'],
  ])('reads %j as no target', (hash) => {
    expect(panelTargetFromHash(hash)).toBeUndefined();
  });
});

// Story 4.3: a character's 管理 session item marks its session's row.
describe('管理 session naming a session (Story 4.3)', () => {
  const KEY: SessionKey = 'codex:s1';
  /** A native id may hold `/`, `#`, `?`, `%` and spaces. */
  const ODD: SessionKey = 'cursor:a/b#c?d%e f:g';

  it('names the session, encoded, in the fragment: #/sessions/<encodeURIComponent(key)>', () => {
    expect(sessionPageHash(KEY)).toBe('#/sessions/codex%3As1');
    expect(sessionPageHash(ODD)).toBe(`#/sessions/${encodeURIComponent(ODD)}`);
  });

  it.each([[KEY], [ODD]])('round-trips %j through the fragment', (key) => {
    expect(panelTargetFromHash(sessionPageHash(key))).toStrictEqual({
      page: 'sessions',
      session: key,
    });
    expect(Object.isFrozen(panelTargetFromHash(sessionPageHash(key)))).toBe(
      true,
    );
  });

  it('leaves panelPageFromHash as it was: a fragment naming a session is not a page there', () => {
    expect(panelPageFromHash(sessionPageHash(KEY))).toBeUndefined();
  });

  describe('I/O matrix', () => {
    it.each([
      ['#/sessions/%E0'],
      ['#/sessions/%'],
      ['#/sessions/'],
      ['#/sessions/not-a-key'],
      ['#/sessions/unknown-source%3As1'],
      ['#/sessions/codex%3A'],
      ['#/sessions/codex%3As%01'],
      [`#/sessions/codex%3A${'x'.repeat(257)}`],
    ])(
      '壞網址: reads %j as 管理 session with no session marked, without throwing',
      (hash) => {
        expect(panelTargetFromHash(hash)).toStrictEqual({ page: 'sessions' });
      },
    );
  });
});

describe('panelTargetHash', () => {
  it.each([
    [{ page: 'packs' }, '#/packs'],
    [{ page: 'sessions' }, '#/sessions'],
    [{ page: 'character' }, '#/character'],
    [
      { page: 'character', character: 'sample-pack/unit-a' },
      '#/character/sample-pack/unit-a',
    ],
    [{ page: 'sessions', session: 'codex:s1' }, '#/sessions/codex%3As1'],
  ] as const)(
    '%j -> %s, which panelTargetFromHash reads back',
    (target, hash) => {
      expect(panelTargetHash(target)).toBe(hash);
      expect(panelTargetFromHash(hash)).toStrictEqual(target);
    },
  );

  it('leaves out a character or a session on a page that does not take it', () => {
    expect(
      panelTargetHash({ page: 'packs', character: 'sample-pack/unit-a' }),
    ).toBe('#/packs');
    expect(panelTargetHash({ page: 'character', session: 'codex:s1' })).toBe(
      '#/character',
    );
    expect(
      panelTargetHash({ page: 'sessions', character: 'sample-pack/unit-a' }),
    ).toBe('#/sessions');
  });
});
