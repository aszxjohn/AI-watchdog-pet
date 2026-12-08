import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerSettingsHandlers } from '../../src/main/settings/ipc';
import {
  loadSettings,
  type SettingsStore,
} from '../../src/main/settings/store';
import {
  createStageView,
  registerStageViewHandlers,
  type StageViewHub,
} from '../../src/main/stage-view/stage-view';
import {
  createWindowsStageSource,
  type WindowsStageSource,
} from '../../src/main/windows/stage-sources';
import type { SessionKey } from '../../src/shared/detection-events';
import { settingsPatch, stageViewSubscribe } from '../../src/shared/ipc';
import { SETTINGS_DEFAULTS } from '../../src/shared/settings';
import {
  stageViewDeltaSchema,
  stageViewSnapshotSchema,
  type StageViewAssignerSections,
  type StageViewCharactersSections,
  type StageViewDemoSections,
  type StageViewPackExportSections,
  type StageViewPackImportSections,
  type StageViewPacksSections,
} from '../../src/shared/stage-view';
import * as fake from '../helpers/fake-electron';

vi.mock('electron', () => import('../helpers/fake-electron'));

let dir: string;
let settings: SettingsStore;
let windows: WindowsStageSource;
let assigner: ReturnType<typeof fakeAssigner>;
let detection: ReturnType<typeof fakeDetection>;
let pool: ReturnType<typeof fakePool>;
let packs: ReturnType<typeof fakePacks>;
let packImport: ReturnType<typeof fakePackImport>;
let packExport: ReturnType<typeof fakePackExport>;
let characters: ReturnType<typeof fakeCharacters>;
let hub: StageViewHub;

/**
 * A stand-in for main/pool's assigner (Story 3.4), StageView's one source of
 * `sessions`, `adapters`, `pool` and `actors`: update() replaces the
 * sections given and tells the listeners, as the assigner does (any value,
 * so a test can hand StageView one that fails the schema).
 */
function fakeAssigner() {
  let sections: StageViewAssignerSections = {
    sessions: [],
    adapters: [],
    pool: poolOf([]),
    actors: [],
  };
  const listeners = new Set<
    (changed: Partial<StageViewAssignerSections>) => void
  >();
  return {
    get: () => sections,
    onChange(listener: (changed: Partial<StageViewAssignerSections>) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(changed: Record<string, unknown>) {
      const typed = changed as Partial<StageViewAssignerSections>;
      sections = { ...sections, ...typed };
      for (const listener of listeners) {
        listener(typed);
      }
    },
  };
}

/**
 * main/detection's sections as they reach StageView: passed on through the
 * assigner, only the sections given.
 */
function fakeDetection(through: ReturnType<typeof fakeAssigner>) {
  return {
    update(changed: Record<string, unknown>) {
      through.update(changed);
    },
  };
}

/** main/pool's `pool` section with `released`, nothing locked. */
function poolOf(released: SessionKey[]) {
  return { released, locked: [], lockOn: false };
}

/**
 * main/pool's store's section as it reaches StageView: through the
 * assigner, the pool section only.
 */
function fakePool(through: ReturnType<typeof fakeAssigner>) {
  return {
    update(released: readonly unknown[]) {
      through.update({ pool: poolOf(released as SessionKey[]) });
    },
  };
}

/**
 * A stand-in for main/packs' section: update() replaces it and tells the
 * listeners, as main/packs does (any value, so a test can hand StageView
 * one that fails the schema).
 */
function fakePacks() {
  let sections: StageViewPacksSections = { packs: { installed: [] } };
  const listeners = new Set<(changed: StageViewPacksSections) => void>();
  return {
    get: () => sections,
    onChange(listener: (changed: StageViewPacksSections) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(installed: readonly unknown[]) {
      sections = {
        packs: {
          installed: installed as StageViewPacksSections['packs']['installed'],
        },
      };
      for (const listener of listeners) {
        listener(sections);
      }
    },
  };
}

/**
 * A stand-in for main/packs' importer: update() replaces its section and
 * tells the listeners, as the importer does (any value, so a test can hand
 * StageView one that fails the schema).
 */
function fakePackImport() {
  let sections: StageViewPackImportSections = {
    packImport: { phase: 'idle' },
  };
  const listeners = new Set<(changed: StageViewPackImportSections) => void>();
  return {
    get: () => sections,
    onChange(listener: (changed: StageViewPackImportSections) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(packImport: unknown) {
      sections = {
        packImport: packImport as StageViewPackImportSections['packImport'],
      };
      for (const listener of listeners) {
        listener(sections);
      }
    },
  };
}

/**
 * A stand-in for main/packs' exporter: update() replaces its section and
 * tells the listeners, as the exporter does (any value, so a test can hand
 * StageView one that fails the schema).
 */
function fakePackExport() {
  let sections: StageViewPackExportSections = {
    packExport: { phase: 'idle' },
  };
  const listeners = new Set<(changed: StageViewPackExportSections) => void>();
  return {
    get: () => sections,
    onChange(listener: (changed: StageViewPackExportSections) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(packExport: unknown) {
      sections = {
        packExport: packExport as StageViewPackExportSections['packExport'],
      };
      for (const listener of listeners) {
        listener(sections);
      }
    },
  };
}

/**
 * A stand-in for main/settings' characters source (Story 3.6): update()
 * replaces its section and tells the listeners, as the source does (any
 * value, so a test can hand StageView one that fails the schema).
 */
function fakeCharacters() {
  let sections: StageViewCharactersSections = { characters: {} };
  const listeners = new Set<(changed: StageViewCharactersSections) => void>();
  return {
    get: () => sections,
    onChange(listener: (changed: StageViewCharactersSections) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(next: unknown) {
      sections = {
        characters: next as StageViewCharactersSections['characters'],
      };
      for (const listener of listeners) {
        listener(sections);
      }
    },
  };
}

/** main/windows' sections before ready. */
const WINDOWS_BEFORE_READY = {
  displays: [],
  canvas: null,
  power: { suspended: false, locked: false },
};
/** main/detection's sections with no session and no adapter. */
const NO_DETECTION = { sessions: [], adapters: [] };
/** main/pool's section with nothing released. */
const NO_POOL = { pool: poolOf([]) };
/** main/pool's assigner's actors section with no actor. */
const NO_ACTORS = { actors: [] };
/** main/packs' section with no pack installed. */
const NO_PACKS = { packs: { installed: [] } };
/** main/packs' importer before any import. */
const NO_PACK_IMPORT = { packImport: { phase: 'idle' } };
/** main/packs' exporter before any export. */
const NO_PACK_EXPORT = { packExport: { phase: 'idle' } };
/** main/settings' characters with no pack installed. */
const NO_CHARACTERS = { characters: {} };
const PACK = {
  id: 'sample-pack',
  name: '範例包',
  version: '1.0.0',
  apiVersion: '1.0',
  compatibility: { compatible: true },
  characters: [{ id: 'probe-a', name: '探針甲', height: 110 }],
};
const DEMO_SESSION = {
  sessionKey: 'demo:1',
  source: 'demo',
  displayName: '示範',
  state: 'approval',
  confidence: 'exact',
};
const DEMO_ADAPTER = { source: 'demo', health: 'ok' };
const DISPLAY = {
  id: 1,
  label: 'Built-in Retina Display',
  bounds: { x: 0, y: 0, width: 1512, height: 982 },
  scaleFactor: 2,
  primary: true,
};
const CANVAS = {
  displayId: 1,
  bounds: { x: 0, y: 0, width: 1512, height: 982 },
  scaleFactor: 2,
  fallback: false,
};

beforeEach(() => {
  fake.resetFakeElectron();
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'awp-stage-view-'));
  settings = loadSettings({ file: path.join(dir, 'settings.json') });
  windows = createWindowsStageSource();
  assigner = fakeAssigner();
  detection = fakeDetection(assigner);
  pool = fakePool(assigner);
  packs = fakePacks();
  packImport = fakePackImport();
  packExport = fakePackExport();
  characters = fakeCharacters();
  hub = createStageView({
    settings,
    windows,
    assigner,
    packs,
    packImport,
    packExport,
    characters,
  });
});

afterEach(() => {
  settings.flushSync();
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

function setDisplay(value: number | null) {
  return settings.patch({
    baseRev: settings.get().rev,
    ops: [{ op: 'set', field: 'canvasDisplayId', value }],
  });
}

function contents(id: number, url = 'app://panels/index.html') {
  return fake.createFakeWebContents(id, url, false);
}

describe('StageView composition', () => {
  it("starts at rev 0 with the settings as loaded and main/windows' sections before ready", () => {
    const snapshot = hub.snapshot();

    expect(snapshot).toStrictEqual({
      rev: 0,
      view: {
        settings: { rev: 0, values: SETTINGS_DEFAULTS },
        ...WINDOWS_BEFORE_READY,
        ...NO_DETECTION,
        ...NO_POOL,
        ...NO_ACTORS,
        ...NO_PACKS,
        ...NO_PACK_IMPORT,
        ...NO_PACK_EXPORT,
        ...NO_CHARACTERS,
      },
    });
    expect(stageViewSnapshotSchema.safeParse(snapshot).success).toBe(true);
  });

  it('pushes one delta per settings change, with its own rev, replacing the section', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    setDisplay(69733632);
    setDisplay(5);

    expect(subscriber.sent).toStrictEqual([
      {
        channel: 'stage-view:delta',
        args: [
          {
            rev: 1,
            sections: {
              settings: {
                rev: 1,
                values: { ...SETTINGS_DEFAULTS, canvasDisplayId: 69733632 },
              },
            },
          },
        ],
      },
      {
        channel: 'stage-view:delta',
        args: [
          {
            rev: 2,
            sections: {
              settings: {
                rev: 2,
                values: { ...SETTINGS_DEFAULTS, canvasDisplayId: 5 },
              },
            },
          },
        ],
      },
    ]);
    for (const { args } of subscriber.sent) {
      expect(stageViewDeltaSchema.safeParse(args[0]).success).toBe(true);
    }
    expect(hub.snapshot()).toStrictEqual({
      rev: 2,
      view: {
        settings: settings.get(),
        ...WINDOWS_BEFORE_READY,
        ...NO_DETECTION,
        ...NO_POOL,
        ...NO_ACTORS,
        ...NO_PACKS,
        ...NO_PACK_IMPORT,
        ...NO_PACK_EXPORT,
        ...NO_CHARACTERS,
      },
    });
  });

  it('keeps its rev separate from the settings rev', () => {
    setDisplay(1);
    setDisplay(2);

    const later = createStageView({
      settings,
      windows,
      assigner,
      packs,
      packImport,
      packExport,
      characters,
    });

    expect(later.snapshot().rev).toBe(0);
    expect(later.snapshot().view.settings.rev).toBe(2);
    setDisplay(3);
    expect(later.snapshot().rev).toBe(1);
    expect(later.snapshot().view.settings.rev).toBe(3);
  });

  it('pushes nothing when a patch changes nothing', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    setDisplay(null);

    expect(subscriber.sent).toStrictEqual([]);
    expect(hub.snapshot().rev).toBe(0);
  });

  it('pushes to every subscriber', () => {
    const first = contents(1);
    const second = contents(2);
    hub.subscribe(first);
    hub.subscribe(second);

    setDisplay(3);

    expect(first.sent).toHaveLength(1);
    expect(second.sent).toHaveLength(1);
  });
});

describe("main/windows' sections", () => {
  it('starts from what the windows source has', () => {
    windows.update({ displays: [DISPLAY], canvas: CANVAS });

    const later = createStageView({
      settings,
      windows,
      assigner,
      packs,
      packImport,
      packExport,
      characters,
    });

    expect(later.snapshot()).toStrictEqual({
      rev: 0,
      view: {
        settings: settings.get(),
        displays: [DISPLAY],
        canvas: CANVAS,
        power: WINDOWS_BEFORE_READY.power,
        ...NO_DETECTION,
        ...NO_POOL,
        ...NO_ACTORS,
        ...NO_PACKS,
        ...NO_PACK_IMPORT,
        ...NO_PACK_EXPORT,
        ...NO_CHARACTERS,
      },
    });
  });

  it('pushes one delta per change, carrying only the sections that changed', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    windows.update({ displays: [DISPLAY], canvas: CANVAS });
    windows.update({
      power: { suspended: true, locked: false },
      displays: [DISPLAY],
    });

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      { rev: 1, sections: { displays: [DISPLAY], canvas: CANVAS } },
      { rev: 2, sections: { power: { suspended: true, locked: false } } },
    ]);
    for (const { args } of subscriber.sent) {
      expect(stageViewDeltaSchema.safeParse(args[0]).success).toBe(true);
    }
    expect(hub.snapshot()).toStrictEqual({
      rev: 2,
      view: {
        settings: settings.get(),
        displays: [DISPLAY],
        canvas: CANVAS,
        power: { suspended: true, locked: false },
        ...NO_DETECTION,
        ...NO_POOL,
        ...NO_ACTORS,
        ...NO_PACKS,
        ...NO_PACK_IMPORT,
        ...NO_PACK_EXPORT,
        ...NO_CHARACTERS,
      },
    });
  });

  it('pushes nothing when an update changes nothing', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    windows.update({ ...WINDOWS_BEFORE_READY });

    expect(subscriber.sent).toStrictEqual([]);
    expect(hub.snapshot().rev).toBe(0);
  });

  it('pushes a canvas that goes back to null', () => {
    windows.update({ canvas: CANVAS });
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    windows.update({ canvas: null });

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      { rev: 2, sections: { canvas: null } },
    ]);
  });

  it('keeps one rev across settings and windows changes', () => {
    setDisplay(5);
    windows.update({ canvas: CANVAS });
    setDisplay(6);

    expect(hub.snapshot().rev).toBe(3);
  });

  it('pushes to the overlay as well as the panels', () => {
    const panels = contents(1);
    const overlay = contents(2, 'app://overlay/index.html');
    hub.subscribe(panels);
    hub.subscribe(overlay);

    windows.update({ canvas: CANVAS });

    expect(panels.sent).toHaveLength(1);
    expect(overlay.sent).toHaveLength(1);
  });
});

describe("main/detection's sections", () => {
  it('starts from what main/detection has', () => {
    detection.update({ sessions: [DEMO_SESSION], adapters: [DEMO_ADAPTER] });

    const later = createStageView({
      settings,
      windows,
      assigner,
      packs,
      packImport,
      packExport,
      characters,
    });

    expect(later.snapshot()).toStrictEqual({
      rev: 0,
      view: {
        settings: settings.get(),
        ...WINDOWS_BEFORE_READY,
        sessions: [DEMO_SESSION],
        adapters: [DEMO_ADAPTER],
        ...NO_POOL,
        ...NO_ACTORS,
        ...NO_PACKS,
        ...NO_PACK_IMPORT,
        ...NO_PACK_EXPORT,
        ...NO_CHARACTERS,
      },
    });
    expect(stageViewSnapshotSchema.safeParse(later.snapshot()).success).toBe(
      true,
    );
  });

  it('pushes one delta per change, carrying only the sections that changed', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    detection.update({ sessions: [DEMO_SESSION], adapters: [DEMO_ADAPTER] });
    detection.update({
      sessions: [{ ...DEMO_SESSION, state: 'done' }],
    });
    detection.update({ sessions: [], adapters: [] });

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      {
        rev: 1,
        sections: { sessions: [DEMO_SESSION], adapters: [DEMO_ADAPTER] },
      },
      { rev: 2, sections: { sessions: [{ ...DEMO_SESSION, state: 'done' }] } },
      { rev: 3, sections: { sessions: [], adapters: [] } },
    ]);
    for (const { args } of subscriber.sent) {
      expect(stageViewDeltaSchema.safeParse(args[0]).success).toBe(true);
    }
    expect(hub.snapshot().view).toMatchObject(NO_DETECTION);
  });

  it('keeps one rev across settings, windows and detection changes', () => {
    setDisplay(5);
    detection.update({ adapters: [DEMO_ADAPTER] });
    windows.update({ canvas: CANVAS });

    expect(hub.snapshot().rev).toBe(3);
  });
});

describe("main/pool's section", () => {
  it('starts from what main/pool has', () => {
    pool.update(['claude-code:a', 'demo:1']);

    const later = createStageView({
      settings,
      windows,
      assigner,
      packs,
      packImport,
      packExport,
      characters,
    });

    expect(later.snapshot()).toStrictEqual({
      rev: 0,
      view: {
        settings: settings.get(),
        ...WINDOWS_BEFORE_READY,
        ...NO_DETECTION,
        pool: poolOf(['claude-code:a', 'demo:1']),
        ...NO_ACTORS,
        ...NO_PACKS,
        ...NO_PACK_IMPORT,
        ...NO_PACK_EXPORT,
        ...NO_CHARACTERS,
      },
    });
    expect(stageViewSnapshotSchema.safeParse(later.snapshot()).success).toBe(
      true,
    );
  });

  it('pushes one delta per change, carrying the pool section only', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    pool.update(['demo:1']);
    pool.update([]);

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      { rev: 1, sections: { pool: poolOf(['demo:1']) } },
      { rev: 2, sections: { pool: poolOf([]) } },
    ]);
    for (const { args } of subscriber.sent) {
      expect(stageViewDeltaSchema.safeParse(args[0]).success).toBe(true);
    }
    expect(hub.snapshot().view.pool).toStrictEqual(poolOf([]));
  });

  it('keeps one rev counter across detection and pool changes: a session and its release may come in different deltas, and the view at the latest rev has both', () => {
    detection.update({ sessions: [DEMO_SESSION] });
    pool.update(['demo:1']);

    expect(hub.snapshot()).toMatchObject({
      rev: 2,
      view: { sessions: [DEMO_SESSION], pool: poolOf(['demo:1']) },
    });
  });

  it('drops a pool section that fails the schema: unsorted keys', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    pool.update(['demo:1', 'codex:a']);

    expect(subscriber.sent).toStrictEqual([]);
    expect(hub.snapshot().rev).toBe(0);
    expect(
      vi
        .mocked(console.error)
        .mock.calls.map((call: unknown[]) => String(call[0])),
    ).toStrictEqual([
      '[stage-view] dropped a delta that fails the schema (sections: pool; fields: pool.released); rev stays 0',
    ]);
  });
});

describe("main/pool's assigner: the actors section (Story 3.4)", () => {
  const CODEX_SESSION = {
    sessionKey: 'codex:a',
    source: 'codex',
    displayName: null,
    state: 'working',
    confidence: 'exact',
  };
  const ACTOR = {
    actorId: 'actor-1',
    sessionKey: 'codex:a',
    characterKey: 'sample-pack/probe-a',
    state: 'working',
    confidence: 'exact',
    displayName: null,
  };

  it('starts from what the assigner has: sessions, adapters, pool and actors', () => {
    assigner.update({
      sessions: [CODEX_SESSION],
      adapters: [{ source: 'codex', health: 'ok' }],
      pool: poolOf([]),
      actors: [ACTOR],
    });

    const later = createStageView({
      settings,
      windows,
      assigner,
      packs,
      packImport,
      packExport,
      characters,
    });

    expect(later.snapshot()).toStrictEqual({
      rev: 0,
      view: {
        settings: settings.get(),
        ...WINDOWS_BEFORE_READY,
        sessions: [CODEX_SESSION],
        adapters: [{ source: 'codex', health: 'ok' }],
        ...NO_POOL,
        actors: [ACTOR],
        ...NO_PACKS,
        ...NO_PACK_IMPORT,
        ...NO_PACK_EXPORT,
        ...NO_CHARACTERS,
      },
    });
    expect(stageViewSnapshotSchema.safeParse(later.snapshot()).success).toBe(
      true,
    );
  });

  it('a new session and its actor, a state change of both, and a release with the actor it takes away: one delta each', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    assigner.update({ sessions: [CODEX_SESSION], actors: [ACTOR] });
    assigner.update({
      sessions: [{ ...CODEX_SESSION, state: 'done' }],
      actors: [{ ...ACTOR, state: 'done' }],
    });
    assigner.update({ pool: poolOf(['codex:a']), actors: [] });

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      { rev: 1, sections: { sessions: [CODEX_SESSION], actors: [ACTOR] } },
      {
        rev: 2,
        sections: {
          sessions: [{ ...CODEX_SESSION, state: 'done' }],
          actors: [{ ...ACTOR, state: 'done' }],
        },
      },
      { rev: 3, sections: { pool: poolOf(['codex:a']), actors: [] } },
    ]);
    for (const { args } of subscriber.sent) {
      expect(stageViewDeltaSchema.safeParse(args[0]).success).toBe(true);
    }
    expect(hub.snapshot().view).toMatchObject({
      sessions: [{ ...CODEX_SESSION, state: 'done' }],
      pool: poolOf(['codex:a']),
      actors: [],
    });
  });

  it.each<[string, unknown, string]>([
    [
      'two actors with one actor id',
      [ACTOR, { ...ACTOR, sessionKey: 'demo:1' }],
      'actors',
    ],
    [
      'the actor id __proto__',
      [{ ...ACTOR, actorId: '__proto__' }],
      'actors.0.actorId',
    ],
    [
      'a bad character key',
      [{ ...ACTOR, characterKey: 'probe-a' }],
      'actors.0.characterKey',
    ],
  ])(
    'drops an actors section that fails the schema before moving rev, with the session change it came with: %s',
    (_label, actors, fields) => {
      const subscriber = contents(1);
      hub.subscribe(subscriber);

      assigner.update({ sessions: [CODEX_SESSION], actors });

      expect(subscriber.sent).toStrictEqual([]);
      expect(hub.snapshot().rev).toBe(0);
      expect(hub.snapshot().view).toMatchObject({ sessions: [], actors: [] });
      expect(
        vi
          .mocked(console.error)
          .mock.calls.map((call: unknown[]) => String(call[0])),
      ).toStrictEqual([
        `[stage-view] dropped a delta that fails the schema (sections: sessions, actors; fields: ${fields}); rev stays 0`,
      ]);
    },
  );
});

describe("main/packs' section", () => {
  it('starts from what main/packs has', () => {
    packs.update([PACK]);

    const later = createStageView({
      settings,
      windows,
      assigner,
      packs,
      packImport,
      packExport,
      characters,
    });

    expect(later.snapshot()).toStrictEqual({
      rev: 0,
      view: {
        settings: settings.get(),
        ...WINDOWS_BEFORE_READY,
        ...NO_DETECTION,
        ...NO_POOL,
        ...NO_ACTORS,
        packs: { installed: [PACK] },
        ...NO_PACK_IMPORT,
        ...NO_PACK_EXPORT,
        ...NO_CHARACTERS,
      },
    });
    expect(stageViewSnapshotSchema.safeParse(later.snapshot()).success).toBe(
      true,
    );
  });

  it('pushes one delta per change, carrying the packs section only, on the shared rev', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    pool.update(['demo:1']);
    packs.update([PACK]);
    packs.update([]);

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      { rev: 1, sections: { pool: poolOf(['demo:1']) } },
      { rev: 2, sections: { packs: { installed: [PACK] } } },
      { rev: 3, sections: { packs: { installed: [] } } },
    ]);
    for (const { args } of subscriber.sent) {
      expect(stageViewDeltaSchema.safeParse(args[0]).success).toBe(true);
    }
    expect(hub.snapshot().view.packs).toStrictEqual({ installed: [] });
  });

  it('drops a packs section that fails the schema before moving rev: packs out of order', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    packs.update([PACK, { ...PACK, id: 'another-pack' }]);

    expect(subscriber.sent).toStrictEqual([]);
    expect(hub.snapshot().rev).toBe(0);
    expect(
      vi
        .mocked(console.error)
        .mock.calls.map((call: unknown[]) => String(call[0])),
    ).toStrictEqual([
      '[stage-view] dropped a delta that fails the schema (sections: packs; fields: packs.installed); rev stays 0',
    ]);
  });
});

describe("main/packs' importer section", () => {
  const CONFIRM = {
    phase: 'confirm',
    packId: 'sample-pack',
    name: '範例包',
    version: '1.1.0',
    previous: { name: '範例包', version: '1.0.0' },
    downgrade: false,
  };

  it('starts from what the importer has', () => {
    packImport.update(CONFIRM);

    const later = createStageView({
      settings,
      windows,
      assigner,
      packs,
      packImport,
      packExport,
      characters,
    });

    expect(later.snapshot()).toStrictEqual({
      rev: 0,
      view: {
        settings: settings.get(),
        ...WINDOWS_BEFORE_READY,
        ...NO_DETECTION,
        ...NO_POOL,
        ...NO_ACTORS,
        ...NO_PACKS,
        packImport: CONFIRM,
        ...NO_PACK_EXPORT,
        ...NO_CHARACTERS,
      },
    });
    expect(stageViewSnapshotSchema.safeParse(later.snapshot()).success).toBe(
      true,
    );
  });

  it('pushes one delta per change, carrying the packImport section only, on the shared rev', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    packImport.update({ phase: 'reading' });
    packs.update([PACK]);
    packImport.update({
      phase: 'result',
      outcome: 'installed',
      packId: PACK.id,
      name: PACK.name,
      version: PACK.version,
    });

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      { rev: 1, sections: { packImport: { phase: 'reading' } } },
      { rev: 2, sections: { packs: { installed: [PACK] } } },
      {
        rev: 3,
        sections: {
          packImport: {
            phase: 'result',
            outcome: 'installed',
            packId: PACK.id,
            name: PACK.name,
            version: PACK.version,
          },
        },
      },
    ]);
    for (const { args } of subscriber.sent) {
      expect(stageViewDeltaSchema.safeParse(args[0]).success).toBe(true);
    }
  });

  it('drops a packImport section that fails the schema before moving rev: an unknown phase', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    packImport.update({ phase: 'installing' });

    expect(subscriber.sent).toStrictEqual([]);
    expect(hub.snapshot().rev).toBe(0);
    expect(hub.snapshot().view.packImport).toStrictEqual({ phase: 'idle' });
    expect(
      vi
        .mocked(console.error)
        .mock.calls.map((call: unknown[]) => String(call[0])),
    ).toStrictEqual([
      '[stage-view] dropped a delta that fails the schema (sections: packImport; fields: packImport.phase); rev stays 0',
    ]);
  });
});

describe("main/packs' exporter section", () => {
  const SAVING = { phase: 'saving', packId: 'sample-pack' };
  const EXPORTED = {
    phase: 'result',
    outcome: 'exported',
    packId: PACK.id,
    name: PACK.name,
    version: PACK.version,
  };

  it('starts from what the exporter has', () => {
    packExport.update(SAVING);

    const later = createStageView({
      settings,
      windows,
      assigner,
      packs,
      packImport,
      packExport,
      characters,
    });

    expect(later.snapshot()).toStrictEqual({
      rev: 0,
      view: {
        settings: settings.get(),
        ...WINDOWS_BEFORE_READY,
        ...NO_DETECTION,
        ...NO_POOL,
        ...NO_ACTORS,
        ...NO_PACKS,
        ...NO_PACK_IMPORT,
        packExport: SAVING,
        ...NO_CHARACTERS,
      },
    });
    expect(stageViewSnapshotSchema.safeParse(later.snapshot()).success).toBe(
      true,
    );
  });

  it('pushes one delta per change, carrying the packExport section only, on the shared rev', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    packExport.update(SAVING);
    packs.update([PACK]);
    packExport.update(EXPORTED);

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      { rev: 1, sections: { packExport: SAVING } },
      { rev: 2, sections: { packs: { installed: [PACK] } } },
      { rev: 3, sections: { packExport: EXPORTED } },
    ]);
    for (const { args } of subscriber.sent) {
      expect(stageViewDeltaSchema.safeParse(args[0]).success).toBe(true);
    }
    expect(hub.snapshot().view.packExport).toStrictEqual(EXPORTED);
  });

  it.each<[string, unknown, string]>([
    ['an unknown phase', { phase: 'writing' }, 'packExport.phase'],
    [
      'a result with a path on the disk',
      { ...EXPORTED, file: '/Users/someone/Desktop/a.awpet' },
      'packExport.file',
    ],
    [
      'a failure with an unknown code',
      {
        phase: 'result',
        outcome: 'failed',
        packId: PACK.id,
        code: 'disk-full',
      },
      'packExport.code',
    ],
  ])(
    'drops a packExport section that fails the schema before moving rev: %s',
    (_label, section, fields) => {
      const subscriber = contents(1);
      hub.subscribe(subscriber);

      packExport.update(section);

      expect(subscriber.sent).toStrictEqual([]);
      expect(hub.snapshot().rev).toBe(0);
      expect(hub.snapshot().view.packExport).toStrictEqual({ phase: 'idle' });
      expect(
        vi
          .mocked(console.error)
          .mock.calls.map((call: unknown[]) => String(call[0])),
      ).toStrictEqual([
        `[stage-view] dropped a delta that fails the schema (sections: packExport; fields: ${fields}); rev stays 0`,
      ]);
    },
  );
});

describe("main/settings' characters section (Story 3.6)", () => {
  const CHARACTERS = {
    'sample-pack/probe-a': {
      params: { glow: true },
      fixed: {
        scale: 1,
        inPool: true,
        badges: true,
        wander: {
          enabled: true,
          areas: [6, 7, 8],
          activity: 'medium',
          speed: 'medium',
        },
      },
    },
  };

  it('starts from what the characters source has', () => {
    characters.update(CHARACTERS);

    const later = createStageView({
      settings,
      windows,
      assigner,
      packs,
      packImport,
      packExport,
      characters,
    });

    expect(later.snapshot().view.characters).toStrictEqual(CHARACTERS);
    expect(stageViewSnapshotSchema.safeParse(later.snapshot()).success).toBe(
      true,
    );
  });

  it('pushes one delta per change, carrying the characters section only, on the shared rev', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    setDisplay(2);
    characters.update(CHARACTERS);

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      expect.objectContaining({ rev: 1 }),
      { rev: 2, sections: { characters: CHARACTERS } },
    ]);
    expect(hub.snapshot().view.characters).toStrictEqual(CHARACTERS);
  });

  it('drops a characters section that fails the schema before moving rev: keys out of order', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);
    const one = CHARACTERS['sample-pack/probe-a'];

    characters.update({
      'sample-pack/probe-b': one,
      'sample-pack/probe-a': one,
    });

    expect(subscriber.sent).toStrictEqual([]);
    expect(hub.snapshot().rev).toBe(0);
    expect(
      vi
        .mocked(console.error)
        .mock.calls.map((call: unknown[]) => String(call[0])),
    ).toStrictEqual([
      '[stage-view] dropped a delta that fails the schema (sections: characters; fields: characters); rev stays 0',
    ]);
  });
});

describe("main/pool's demo section (Story 5.3)", () => {
  const OFF = { on: false, state: null, character: null, preview: null };
  const PREVIEWING = {
    on: true,
    state: 'idle',
    character: 'sample-pack/probe-a',
    preview: {
      characterKey: 'sample-pack/probe-a',
      fixed: {
        scale: 1.2,
        inPool: true,
        badges: true,
        wander: {
          enabled: true,
          areas: [6, 7, 8],
          activity: 'medium',
          speed: 'medium',
        },
      },
      params: { bob: 4 },
    },
  };

  /**
   * A stand-in for main/pool's demo mode's section: update() replaces it
   * and tells the listeners (any value, so a test can hand StageView one
   * that fails the schema).
   */
  function fakeDemo() {
    let sections: StageViewDemoSections = {
      demo: OFF as StageViewDemoSections['demo'],
    };
    const listeners = new Set<(changed: StageViewDemoSections) => void>();
    return {
      get: () => sections,
      onChange(listener: (changed: StageViewDemoSections) => void) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      update(next: unknown) {
        sections = { demo: next as StageViewDemoSections['demo'] };
        for (const listener of listeners) {
          listener(sections);
        }
      },
    };
  }

  function hubWith(demo: ReturnType<typeof fakeDemo>) {
    return createStageView({
      settings,
      windows,
      assigner,
      packs,
      packImport,
      packExport,
      characters,
      demo,
    });
  }

  it('starts from what demo mode has; with no demo source the view has no demo section', () => {
    const demo = fakeDemo();
    demo.update(PREVIEWING);

    const withDemo = hubWith(demo);

    expect(withDemo.snapshot().view.demo).toStrictEqual(PREVIEWING);
    expect(stageViewSnapshotSchema.safeParse(withDemo.snapshot()).success).toBe(
      true,
    );
    expect(Object.hasOwn(hub.snapshot().view, 'demo')).toBe(false);
  });

  it('pushes one delta per change, carrying the demo section only, on the shared rev', () => {
    const demo = fakeDemo();
    const withDemo = hubWith(demo);
    const subscriber = contents(1);
    withDemo.subscribe(subscriber);

    setDisplay(2);
    demo.update(PREVIEWING);
    demo.update(OFF);

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      expect.objectContaining({ rev: 1 }),
      { rev: 2, sections: { demo: PREVIEWING } },
      { rev: 3, sections: { demo: OFF } },
    ]);
    expect(withDemo.snapshot().view.demo).toStrictEqual(OFF);
  });

  it('a switch of demo mode and the actors it changes, reported in one batch, go out as one delta', () => {
    const demo = fakeDemo();
    const withDemo = hubWith(demo);
    const subscriber = contents(1);
    withDemo.subscribe(subscriber);

    withDemo.batch(() => {
      assigner.update({ sessions: [DEMO_SESSION] });
      demo.update({ ...PREVIEWING, preview: null });
    });

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      {
        rev: 1,
        sections: {
          sessions: [DEMO_SESSION],
          demo: { ...PREVIEWING, preview: null },
        },
      },
    ]);
  });

  it('drops a demo section that fails the schema before moving rev: off, naming a character', () => {
    const demo = fakeDemo();
    const withDemo = hubWith(demo);
    const subscriber = contents(1);
    withDemo.subscribe(subscriber);

    demo.update({ ...OFF, character: 'sample-pack/probe-a' });

    expect(subscriber.sent).toStrictEqual([]);
    expect(withDemo.snapshot().rev).toBe(0);
    expect(
      vi
        .mocked(console.error)
        .mock.calls.map((call: unknown[]) => String(call[0])),
    ).toStrictEqual([
      '[stage-view] dropped a delta that fails the schema (sections: demo; fields: demo); rev stays 0',
    ]);
  });
});

describe('batch (Story 3.6, Epic 1 retro R10)', () => {
  it('sends what the sources report during a batch as one delta, rev + 1, when it ends; the snapshot is the old view until then', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    const answer = hub.batch(() => {
      setDisplay(DISPLAY.id);
      windows.update({ displays: [DISPLAY], canvas: CANVAS });
      detection.update({ sessions: [DEMO_SESSION] });
      expect(subscriber.sent).toStrictEqual([]);
      expect(hub.snapshot().rev).toBe(0);
      expect(hub.snapshot().view.canvas).toBeNull();
      return 'done';
    });

    expect(answer).toBe('done');
    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      {
        rev: 1,
        sections: {
          settings: settings.get(),
          displays: [DISPLAY],
          canvas: CANVAS,
          sessions: [DEMO_SESSION],
        },
      },
    ]);
    expect(
      stageViewDeltaSchema.safeParse(subscriber.sent[0]?.args[0]).success,
    ).toBe(true);
    expect(hub.snapshot()).toStrictEqual({
      rev: 1,
      view: {
        settings: settings.get(),
        displays: [DISPLAY],
        canvas: CANVAS,
        power: WINDOWS_BEFORE_READY.power,
        sessions: [DEMO_SESSION],
        adapters: [],
        ...NO_POOL,
        ...NO_ACTORS,
        ...NO_PACKS,
        ...NO_PACK_IMPORT,
        ...NO_PACK_EXPORT,
        ...NO_CHARACTERS,
      },
    });
  });

  it('keeps the latest report of a section reported twice in one batch', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);
    const moved = { ...CANVAS, fallback: true };

    hub.batch(() => {
      windows.update({ canvas: CANVAS });
      windows.update({ canvas: moved });
      setDisplay(1);
      setDisplay(2);
    });

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      {
        rev: 1,
        sections: {
          canvas: moved,
          settings: {
            rev: 2,
            values: { ...SETTINGS_DEFAULTS, canvasDisplayId: 2 },
          },
        },
      },
    ]);
  });

  it('joins a batch inside a batch to the outer one: one delta when the outer one ends', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    hub.batch(() => {
      setDisplay(1);
      hub.batch(() => {
        windows.update({ canvas: CANVAS });
      });
      expect(subscriber.sent).toStrictEqual([]);
      packs.update([PACK]);
    });

    expect(
      subscriber.sent.map(({ args }) =>
        Object.keys((args[0] as { sections: object }).sections).sort(),
      ),
    ).toStrictEqual([['canvas', 'packs', 'settings']]);
    expect(hub.snapshot().rev).toBe(1);
  });

  it('sends nothing for a batch in which nothing changed', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    hub.batch(() => {
      setDisplay(null);
      windows.update({ canvas: null });
    });
    hub.batch(() => undefined);

    expect(subscriber.sent).toStrictEqual([]);
    expect(hub.snapshot().rev).toBe(0);
  });

  it('ends a batch whose run throws: what was reported is published as one delta, the error goes on, and later changes go out on their own', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    expect(() =>
      hub.batch(() => {
        setDisplay(1);
        windows.update({ canvas: CANVAS });
        throw new Error('patch bug');
      }),
    ).toThrow('patch bug');
    setDisplay(2);

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      {
        rev: 1,
        sections: {
          settings: {
            rev: 1,
            values: { ...SETTINGS_DEFAULTS, canvasDisplayId: 1 },
          },
          canvas: CANVAS,
        },
      },
      {
        rev: 2,
        sections: {
          settings: {
            rev: 2,
            values: { ...SETTINGS_DEFAULTS, canvasDisplayId: 2 },
          },
        },
      },
    ]);
  });

  it('ends an inner batch that throws without ending the outer one', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    hub.batch(() => {
      expect(() =>
        hub.batch(() => {
          setDisplay(1);
          throw new Error('inner');
        }),
      ).toThrow('inner');
      expect(subscriber.sent).toStrictEqual([]);
      windows.update({ canvas: CANVAS });
    });

    expect(subscriber.sent).toHaveLength(1);
    expect(hub.snapshot().rev).toBe(1);
  });

  it('checks the whole batch once; when it fails, sends each section on its own: the good ones go out, the bad one is dropped with one error line', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    hub.batch(() => {
      setDisplay(1);
      windows.update({ canvas: CANVAS });
      detection.update({ sessions: [{ ...DEMO_SESSION, state: 'sleeping' }] });
    });

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      {
        rev: 1,
        sections: {
          settings: {
            rev: 1,
            values: { ...SETTINGS_DEFAULTS, canvasDisplayId: 1 },
          },
        },
      },
      { rev: 2, sections: { canvas: CANVAS } },
    ]);
    expect(hub.snapshot().rev).toBe(2);
    expect(hub.snapshot().view.canvas).toStrictEqual(CANVAS);
    expect(hub.snapshot().view.sessions).toStrictEqual([]);
    expect(
      vi
        .mocked(console.error)
        .mock.calls.map((call: unknown[]) => String(call[0])),
    ).toStrictEqual([
      '[stage-view] dropped a delta that fails the schema (sections: sessions; fields: sessions.0.state); rev stays 2',
    ]);
  });

  it('logs and throws when run answers a promise; what it did before answering still goes out as one delta', async () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    expect(() =>
      hub.batch(async () => {
        setDisplay(1);
        await Promise.resolve();
        windows.update({ canvas: CANVAS });
      }),
    ).toThrow(TypeError);
    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      {
        rev: 1,
        sections: {
          settings: {
            rev: 1,
            values: { ...SETTINGS_DEFAULTS, canvasDisplayId: 1 },
          },
        },
      },
    ]);
    expect(
      vi
        .mocked(console.error)
        .mock.calls.map((call: unknown[]) => String(call[0])),
    ).toStrictEqual([
      '[stage-view] a batch was handed a run that answered a promise; only what it did before answering is in the batch',
    ]);

    // The rest of the run, after the batch, goes out on its own.
    await Promise.resolve();
    await Promise.resolve();
    expect(subscriber.sent.map(({ args }) => args[0])).toHaveLength(2);
    expect(hub.snapshot().view.canvas).toStrictEqual(CANVAS);
  });

  it('a settings:patch that throws inside its batch (at the IPC level): the reply is handler-failed, and the sections gathered so far go out as one delta, rev + 1', async () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);
    registerSettingsHandlers(
      {
        get: () => settings.get(),
        patch(patch) {
          settings.patch(patch);
          windows.update({ canvas: CANVAS });
          throw new Error('patch bug');
        },
      },
      hub,
      { isValidParam: () => true },
    );

    const reply = await fake.ipcRenderer.invoke(settingsPatch.channel, {
      baseRev: 0,
      ops: [{ op: 'set', field: 'canvasDisplayId', value: 1 }],
    });

    expect(reply).toMatchObject({
      ok: false,
      error: { code: 'handler-failed' },
    });
    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      {
        rev: 1,
        sections: {
          settings: {
            rev: 1,
            values: { ...SETTINGS_DEFAULTS, canvasDisplayId: 1 },
          },
          canvas: CANVAS,
        },
      },
    ]);
    expect(hub.snapshot().rev).toBe(1);
  });
});

describe('a delta that fails the schema (I/O matrix: 壞增量)', () => {
  /** Every `[stage-view]` console line logged as an error. */
  function errorLines(): string[] {
    return vi
      .mocked(console.error)
      .mock.calls.map((call: unknown[]) => String(call[0]))
      .filter((line) => line.startsWith('[stage-view] '));
  }

  it.each<[string, Record<string, unknown>, string]>([
    [
      'a session in an unknown state',
      { sessions: [{ ...DEMO_SESSION, state: 'sleeping' }] },
      'sessions; fields: sessions.0.state',
    ],
    [
      'two sessions with one key',
      { sessions: [DEMO_SESSION, { ...DEMO_SESSION, state: 'done' }] },
      'sessions; fields: sessions',
    ],
    [
      'a session whose key is not of its source',
      { sessions: [{ ...DEMO_SESSION, source: 'codex' }] },
      'sessions; fields: sessions.0.sessionKey',
    ],
    [
      'an unknown health',
      { adapters: [{ source: 'demo', health: 'broken' }] },
      'adapters; fields: adapters.0.health',
    ],
    [
      'a good section next to a bad one',
      {
        sessions: [DEMO_SESSION],
        adapters: [DEMO_ADAPTER, DEMO_ADAPTER],
      },
      'sessions, adapters; fields: adapters',
    ],
  ])(
    'drops %s: nothing pushed, rev and view unchanged, one error naming sections and fields only',
    (_label, sections, named) => {
      const subscriber = contents(1);
      hub.subscribe(subscriber);
      const before = hub.snapshot();

      detection.update(sections);

      expect(subscriber.sent).toStrictEqual([]);
      expect(hub.snapshot()).toStrictEqual(before);
      expect(errorLines()).toStrictEqual([
        `[stage-view] dropped a delta that fails the schema (sections: ${named}); rev stays 0`,
      ]);
      expect(errorLines().join('\n')).not.toMatch(/sleeping|broken|示範/);
    },
  );

  it('the next valid delta goes out with the next rev', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    detection.update({ sessions: [{ ...DEMO_SESSION, confidence: 'maybe' }] });
    detection.update({ sessions: [DEMO_SESSION] });
    setDisplay(4);

    expect(subscriber.sent.map(({ args }) => args[0])).toStrictEqual([
      { rev: 1, sections: { sessions: [DEMO_SESSION] } },
      {
        rev: 2,
        sections: {
          settings: {
            rev: 1,
            values: { ...SETTINGS_DEFAULTS, canvasDisplayId: 4 },
          },
        },
      },
    ]);
    expect(hub.snapshot().view.sessions).toStrictEqual([DEMO_SESSION]);
  });

  it('checks the windows sections too', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    windows.update({ displays: [DISPLAY, { ...DISPLAY }] });

    expect(subscriber.sent).toStrictEqual([]);
    expect(hub.snapshot().rev).toBe(0);
    expect(errorLines()).toStrictEqual([
      '[stage-view] dropped a delta that fails the schema (sections: displays; fields: displays); rev stays 0',
    ]);
  });
});

describe('subscribers', () => {
  it('answers a fresh snapshot to a second subscribe without registering the webContents again', () => {
    const subscriber = contents(1);

    expect(hub.subscribe(subscriber).rev).toBe(0);
    setDisplay(2);
    const again = hub.subscribe(subscriber);

    expect(again).toStrictEqual({
      rev: 1,
      view: {
        settings: {
          rev: 1,
          values: { ...SETTINGS_DEFAULTS, canvasDisplayId: 2 },
        },
        ...WINDOWS_BEFORE_READY,
        ...NO_DETECTION,
        ...NO_POOL,
        ...NO_ACTORS,
        ...NO_PACKS,
        ...NO_PACK_IMPORT,
        ...NO_PACK_EXPORT,
        ...NO_CHARACTERS,
      },
    });
    expect(hub.subscriberCount()).toBe(1);
    expect(subscriber.destroyedListenerCount()).toBe(1);

    setDisplay(3);
    expect(subscriber.sent).toHaveLength(2);
  });

  it('drops a webContents when it is destroyed', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    subscriber.destroy();
    setDisplay(2);

    expect(hub.subscriberCount()).toBe(0);
    expect(subscriber.sent).toStrictEqual([]);
  });

  it('drops a webContents that a push finds destroyed', () => {
    const gone = contents(1);
    const live = contents(2);
    hub.subscribe(gone);
    hub.subscribe(live);
    gone.destroyed = true;

    setDisplay(2);

    expect(hub.subscriberCount()).toBe(1);
    expect(gone.sent).toStrictEqual([]);
    expect(live.sent).toHaveLength(1);
  });

  it('skips, but keeps, a webContents whose page is no longer allowed', () => {
    const subscriber = contents(1);
    hub.subscribe(subscriber);

    subscriber.mainFrame.url = 'https://example.com/';
    setDisplay(2);

    expect(subscriber.sent).toStrictEqual([]);
    expect(hub.subscriberCount()).toBe(1);

    subscriber.mainFrame.url = 'app://panels/index.html';
    setDisplay(3);

    expect(subscriber.sent).toHaveLength(1);
    expect(
      (subscriber.sent[0]?.args[0] as { rev: number } | undefined)?.rev,
    ).toBe(2);
  });
});

describe('stage-view:subscribe', () => {
  it('subscribes the calling webContents and answers a snapshot', async () => {
    registerStageViewHandlers(hub);

    const reply = await fake.ipcRenderer.invoke(stageViewSubscribe.channel);

    expect(reply).toStrictEqual({ ok: true, data: hub.snapshot() });
    expect(hub.subscriberCount()).toBe(1);
  });

  it('subscribes the same webContents once across reloads', async () => {
    registerStageViewHandlers(hub);

    await fake.ipcRenderer.invoke(stageViewSubscribe.channel);
    await fake.ipcRenderer.invoke(stageViewSubscribe.channel);

    expect(hub.subscriberCount()).toBe(1);
    expect(fake.sender.destroyedListenerCount()).toBe(1);
  });

  it('subscribes the overlay too', async () => {
    registerStageViewHandlers(hub);
    fake.sender.mainFrame.url = 'app://overlay/index.html';

    const reply = await fake.ipcRenderer.invoke(stageViewSubscribe.channel);

    expect(reply).toStrictEqual({ ok: true, data: hub.snapshot() });
    expect(hub.subscriberCount()).toBe(1);
  });

  it('refuses a sender whose page is not allowed', async () => {
    registerStageViewHandlers(hub);
    fake.sender.mainFrame.url = 'https://example.com/';

    const reply = await fake.ipcRenderer.invoke(stageViewSubscribe.channel);

    expect(reply).toMatchObject({
      ok: false,
      error: { code: 'sender-rejected' },
    });
    expect(hub.subscriberCount()).toBe(0);
  });
});
